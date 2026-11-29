import { NextResponse } from 'next/server';
import { checkAdminAccess, ROLES } from '@/lib/auth';
import { adminSupabase } from '@/lib/dbExplorer';
import connectMongo from '@/lib/mongodb';
import { CacheEvent } from '@/lib/models';
import { getCacheStats } from '@/lib/api-cache';
import {
  COOLDOWN_SECONDS,
  QUICK_SCOPES,
  RATE_LIMIT_MAX_PURGES,
  addScheduledPurge,
  checkPurgeCooldownAndRateLimit,
  deleteScheduledPurge,
  executeCachePurge,
  getCacheSettings,
  getRemainingCooldowns,
  inspectOwnUrlCacheStatus,
  processDueScheduledPurges,
  queryPurgeHistory,
  serializeCacheEvent,
  updateCacheSettings,
  validateAndNormalizeOwnUrls,
  warmUpCache,
} from '@/lib/cacheManager';

export const dynamic = 'force-dynamic';

const PURGE_ALLOWED_ROLES = [ROLES.SUPER_ADMIN, ROLES.EDITOR];
const VIEW_ALLOWED_ROLES = [ROLES.SUPER_ADMIN, ROLES.EDITOR, ROLES.ORDER_MANAGER, ROLES.MODERATOR];

export async function GET(request) {
  try {
    const auth = await checkAdminAccess(VIEW_ALLOWED_ROLES);
    if (!auth.authorized) {
      return NextResponse.json(
        { error: auth.error || 'Unauthorized' },
        { status: auth.error === 'No token found' ? 401 : 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const searchProduct = searchParams.get('searchProduct');
    if (searchProduct !== null) {
      const q = searchProduct.trim();
      if (!q) {
        return NextResponse.json({ success: true, products: [] });
      }
      const safe = q.replace(/[%_,"']/g, '');
      const { data, error } = await adminSupabase
        .from('products')
        .select('id, name, sku, slug, category_slug, featuredImage')
        .or(`name.ilike.%${safe}%,sku.ilike.%${safe}%`)
        .order('created_at', { ascending: false })
        .limit(10);

      if (error) {
        return NextResponse.json({ success: false, error: 'Failed to search products' }, { status: 500 });
      }
      return NextResponse.json({ success: true, products: data || [] });
    }

    const inspectUrl = searchParams.get('inspectUrl');
    if (inspectUrl !== null) {
      try {
        const probe = await inspectOwnUrlCacheStatus(inspectUrl, request);
        return NextResponse.json({ success: true, probe });
      } catch (err) {
        return NextResponse.json({ success: false, error: err?.message || 'URL inspection failed' }, { status: 400 });
      }
    }

    // Run any due pending scheduled purges quietly on poll
    const dueRun = await processDueScheduledPurges({ request, trigger: 'admin_poll' });

    let lastCleared = null;
    let lastAttempt = null;
    let stats24h = { total: 0, success: 0, failed: 0 };
    let totalEventsAllTime = 0;
    let history = { items: [], pagination: { page: 1, limit: 12, total: 0, totalPages: 1 } };
    let mongoAvailable = true;

    try {
      await connectMongo();
      const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

      const [latestSuccess, latestAny, agg24h, allTimeCount, queriedHistory] = await Promise.all([
        CacheEvent.findOne({ status: 'success' }).sort({ timestamp: -1 }).lean(),
        CacheEvent.findOne({}).sort({ timestamp: -1 }).lean(),
        CacheEvent.aggregate([
          { $match: { timestamp: { $gte: since24h } } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        CacheEvent.countDocuments({}),
        queryPurgeHistory({
          q: searchParams.get('historyQ') || '',
          status: searchParams.get('historyStatus') || 'all',
          from: searchParams.get('historyFrom') || '',
          to: searchParams.get('historyTo') || '',
          page: searchParams.get('historyPage') || '1',
          limit: searchParams.get('historyLimit') || '12',
        }),
      ]);

      lastCleared = serializeCacheEvent(latestSuccess);
      lastAttempt = serializeCacheEvent(latestAny);
      totalEventsAllTime = Number(allTimeCount || 0);
      history = queriedHistory;

      for (const row of agg24h || []) {
        if (row._id === 'success') stats24h.success = row.count;
        if (row._id === 'failed') stats24h.failed = row.count;
        stats24h.total += row.count;
      }
    } catch (dbErr) {
      mongoAvailable = false;
      console.warn('[Admin Cache GET] MongoDB unavailable:', dbErr?.message || dbErr);
    }

    const [cooldown, settings] = await Promise.all([getRemainingCooldowns(), getCacheSettings()]);
    const effectiveRole = auth.user?.adminRole || auth.user?.role || 'unknown';
    const canPurge =
      effectiveRole === 'admin' ||
      effectiveRole === ROLES.SUPER_ADMIN ||
      effectiveRole === ROLES.EDITOR;

    return NextResponse.json({
      success: true,
      lastCleared,
      lastAttempt,
      stats24h: {
        ...stats24h,
        totalAllTime: totalEventsAllTime,
      },
      memoryCache: getCacheStats(),
      cooldown,
      settings,
      scheduledExecutedNow: dueRun?.executedCount || 0,
      history,
      quickScopes: Object.entries(QUICK_SCOPES).map(([id, cfg]) => ({
        id,
        label: cfg.label,
      })),
      limits: {
        cooldownSeconds: COOLDOWN_SECONDS,
        rateLimitMaxPer5Min: RATE_LIMIT_MAX_PURGES,
      },
      permissions: {
        canPurge,
        role: effectiveRole,
      },
      mongoAvailable,
    });
  } catch (error) {
    console.error('[Admin Cache GET] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch cache status' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const auth = await checkAdminAccess(PURGE_ALLOWED_ROLES);
    if (!auth.authorized) {
      return NextResponse.json(
        { error: auth.error || 'Unauthorized' },
        { status: auth.error === 'No token found' ? 401 : 403 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON request body' }, { status: 400 });
    }

    const { action } = body;

    // Non-purge management actions (schedule CRUD & read-only URL probe)
    if (action === 'check_url_status') {
      try {
        const probe = await inspectOwnUrlCacheStatus(body.url, request);
        return NextResponse.json({ success: true, probe });
      } catch (err) {
        return NextResponse.json({ success: false, error: err?.message || 'URL check failed' }, { status: 400 });
      }
    }

    if (action === 'add_schedule') {
      try {
        const schedule = await addScheduledPurge(
          { label: body.label, scope: body.scope, runAtDhaka: body.runAtDhaka },
          auth.user,
          request
        );
        const settings = await getCacheSettings();
        return NextResponse.json({
          success: true,
          message: `Scheduled purge "${schedule?.label}" saved (Asia/Dhaka).`,
          schedule,
          settings,
        }, { status: 201 });
      } catch (err) {
        return NextResponse.json({ success: false, error: err?.message || 'Invalid schedule' }, { status: 400 });
      }
    }

    if (action === 'delete_schedule') {
      try {
        const settings = await deleteScheduledPurge(body.scheduleId, auth.user, request);
        return NextResponse.json({
          success: true,
          message: 'Scheduled purge removed.',
          settings,
        });
      } catch (err) {
        return NextResponse.json({ success: false, error: err?.message || 'Delete failed' }, { status: 400 });
      }
    }

    if (action === 'warm_up') {
      const gate = await checkPurgeCooldownAndRateLimit('warm_up');
      if (!gate.allowed) {
        return NextResponse.json(
          { success: false, error: gate.reason, retryAfter: gate.retryAfter, code: 'COOLDOWN_ACTIVE' },
          { status: 429, headers: { 'Retry-After': String(gate.retryAfter || 10) } }
        );
      }
      const warmUpResult = await warmUpCache({ request, authUser: auth.user, reason: 'manual' });
      const cooldown = await getRemainingCooldowns();
      return NextResponse.json({
        success: warmUpResult.success,
        message: `Cache warm-up completed (${warmUpResult.succeeded}/${warmUpResult.total} routes in ${warmUpResult.totalDurationMs}ms).`,
        warmUpResult,
        cooldown,
      });
    }

    const validActions = new Set(['clear_all', 'clear_path', 'quick_purge', 'purge_product', 'purge_urls']);
    if (!validActions.has(action)) {
      return NextResponse.json({ success: false, error: 'Invalid cache action' }, { status: 400 });
    }

    let purgeParams = null;

    if (action === 'clear_all') {
      purgeParams = { action: 'clear_all', scope: 'all', target: '/*', paths: ['/*'] };
    } else if (action === 'clear_path') {
      const targetPath = String(body.path || '/').trim() || '/';
      if (!targetPath.startsWith('/') || targetPath.startsWith('//')) {
        return NextResponse.json(
          { success: false, error: 'Path must be a valid relative route starting with /' },
          { status: 400 }
        );
      }
      purgeParams = {
        action: 'clear_path',
        scope: targetPath === '/' ? 'homepage' : 'path',
        target: targetPath,
        paths: [targetPath],
      };
    } else if (action === 'quick_purge') {
      const scopeKey = String(body.scope || '').trim();
      const cfg = QUICK_SCOPES[scopeKey];
      if (!cfg) {
        return NextResponse.json({ success: false, error: `Unknown quick purge scope "${scopeKey}"` }, { status: 400 });
      }
      purgeParams = {
        action: 'quick_purge',
        scope: scopeKey,
        target: `${cfg.label} (${cfg.paths.join(', ')})`,
        paths: cfg.paths,
        tags: cfg.tags,
        memKeys: cfg.memKeys,
        memPrefixes: cfg.memPrefixes,
        layoutReval: Boolean(cfg.layoutReval),
      };
    } else if (action === 'purge_product') {
      const { productId, slug } = body;
      if (!productId && !slug) {
        return NextResponse.json({ success: false, error: 'productId or slug is required' }, { status: 400 });
      }
      let query = adminSupabase.from('products').select('id, name, sku, slug, category_slug');
      if (productId) query = query.eq('id', productId);
      else query = query.eq('slug', String(slug).trim());
      const { data: prod, error: prodErr } = await query.maybeSingle();

      if (prodErr || !prod) {
        return NextResponse.json({ success: false, error: 'Product not found' }, { status: 404 });
      }

      const paths = [`/product/${prod.slug}`, '/shop', '/'];
      if (prod.category_slug) paths.push(`/category/${prod.category_slug}`);

      purgeParams = {
        action: 'purge_product',
        scope: 'single_product',
        target: `${prod.name}${prod.sku ? ` (${prod.sku})` : ''} → /product/${prod.slug}`,
        paths,
        tags: ['homepage-data'],
        memKeys: ['home:v2', 'home:v1'],
        memPrefixes: ['products:'],
      };
    } else if (action === 'purge_urls') {
      const { validPaths, invalidEntries } = validateAndNormalizeOwnUrls(body.urls, request);
      if (invalidEntries.length > 0) {
        return NextResponse.json(
          {
            success: false,
            error: `Only relative paths or URLs from your own domain are allowed. Rejected: ${invalidEntries.slice(0, 3).join(', ')}`,
            invalidEntries,
          },
          { status: 400 }
        );
      }
      if (validPaths.length === 0) {
        return NextResponse.json({ success: false, error: 'Provide at least one valid URL or path' }, { status: 400 });
      }
      purgeParams = {
        action: 'purge_urls',
        scope: 'custom_urls',
        target:
          validPaths.length === 1
            ? validPaths[0]
            : `${validPaths.length} URLs (${validPaths.slice(0, 2).join(', ')}${validPaths.length > 2 ? '...' : ''})`,
        paths: validPaths,
      };
    }

    const gate = await checkPurgeCooldownAndRateLimit(action);
    if (!gate.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: gate.reason,
          retryAfter: gate.retryAfter,
          code: 'COOLDOWN_ACTIVE',
        },
        {
          status: 429,
          headers: { 'Retry-After': String(gate.retryAfter || 10) },
        }
      );
    }

    const result = await executeCachePurge({
      ...purgeParams,
      authUser: auth.user,
      request,
    });

    const cooldown = await getRemainingCooldowns();

    return NextResponse.json({
      success: true,
      message:
        action === 'clear_all'
          ? 'Global site cache purged successfully.'
          : action === 'quick_purge'
          ? `${QUICK_SCOPES[body.scope].label} cache refreshed.`
          : action === 'purge_product'
          ? `Refreshed cache for ${purgeParams.target}.`
          : action === 'purge_urls'
          ? `Purged ${purgeParams.paths.length} URL${purgeParams.paths.length > 1 ? 's' : ''} successfully.`
          : purgeParams.target === '/'
          ? 'Homepage cache refreshed successfully.'
          : `Cache refreshed for ${purgeParams.target}.`,
      event: result.event,
      clearedMemoryEntries: result.clearedMemoryEntries,
      warmUpResult: result.warmUpResult,
      memoryCache: result.memoryCache,
      cooldown,
    });
  } catch (error) {
    console.error('[Admin Cache POST] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to perform cache operation' },
      { status: 500 }
    );
  }
}

export async function PATCH(request) {
  try {
    const auth = await checkAdminAccess(PURGE_ALLOWED_ROLES);
    if (!auth.authorized) {
      return NextResponse.json(
        { error: auth.error || 'Unauthorized' },
        { status: auth.error === 'No token found' ? 401 : 403 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON request body' }, { status: 400 });
    }

    const patch = {};
    if (typeof body.autoPurgeEnabled === 'boolean') patch.autoPurgeEnabled = body.autoPurgeEnabled;
    if (typeof body.warmUpAfterPurge === 'boolean') patch.warmUpAfterPurge = body.warmUpAfterPurge;
    if (body.ttlSettings && typeof body.ttlSettings === 'object') patch.ttlSettings = body.ttlSettings;

    if (Object.keys(patch).length === 0) {
      return NextResponse.json(
        { success: false, error: 'Provide at least one setting field to update' },
        { status: 400 }
      );
    }

    const settings = await updateCacheSettings(patch, auth.user, request);

    return NextResponse.json({
      success: true,
      settings,
      message: 'Cache configuration updated.',
    });
  } catch (error) {
    console.error('[Admin Cache PATCH] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update cache settings' }, { status: 500 });
  }
}
