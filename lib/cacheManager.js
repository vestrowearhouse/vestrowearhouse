import { revalidatePath, revalidateTag } from 'next/cache';
import connectMongo from '@/lib/mongodb';
import { CacheEvent, CacheSettings } from '@/lib/models';
import { adminSupabase } from '@/lib/dbExplorer';
import { logActivity } from '@/lib/logger';
import {
  clearAllCache,
  clearCache,
  clearCacheByPrefix,
  getCache,
  getCacheStats,
} from '@/lib/api-cache';

export const COOLDOWN_SECONDS = {
  clear_all: 30,
  clear_path: 10,
  quick_purge: 5,
  purge_product: 5,
  purge_urls: 5,
  warm_up: 10,
};

export const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
export const RATE_LIMIT_MAX_PURGES = 25;

export const DEFAULT_TTL_SETTINGS = {
  homeSeconds: 300,
  productsSeconds: 300,
  bannersSeconds: 300,
  flashSaleSeconds: 60,
  settingsSeconds: 86400,
};

const STATIC_ALLOWED_HOSTS = new Set([
  'vestrowearhouse.com',
  'www.vestrowearhouse.com',
  'stellarmartbd.com',
  'www.stellarmartbd.com',
  'localhost',
  '127.0.0.1',
]);

export const QUICK_SCOPES = {
  homepage: {
    label: 'Homepage',
    paths: ['/'],
    tags: ['homepage-data'],
    memKeys: ['home:v2', 'home:v1'],
    memPrefixes: ['home:', 'banners:'],
  },
  products: {
    label: 'Products',
    paths: ['/shop', '/new', '/flash-sale', '/'],
    tags: ['homepage-data'],
    memKeys: ['home:v2', 'home:v1'],
    memPrefixes: ['products:', 'flash-sale:'],
  },
  categories: {
    label: 'Categories',
    paths: ['/categories', '/shop', '/'],
    layoutReval: true,
    tags: ['homepage-data'],
    memKeys: ['home:v2', 'home:v1'],
    memPrefixes: ['categories:', 'home:'],
  },
  banners: {
    label: 'Banners',
    paths: ['/'],
    tags: ['homepage-data'],
    memKeys: ['home:v2', 'home:v1'],
    memPrefixes: ['banners:', 'home:'],
  },
  pages: {
    label: 'Pages',
    paths: ['/about', '/contact', '/delivery-policy', '/return-policy', '/privacy', '/terms', '/sitemap.xml'],
    tags: [],
    memKeys: [],
    memPrefixes: [],
  },
  seo: {
    label: 'SEO',
    paths: ['/sitemap.xml', '/robots.txt', '/'],
    tags: [],
    memKeys: ['telemetry:redirects:v1'],
    memPrefixes: ['telemetry:redirects'],
  },
  settings: {
    label: 'Settings',
    paths: ['/'],
    layoutReval: true,
    tags: ['homepage-data'],
    memKeys: ['site:public-settings', 'home:v2', 'home:v1'],
    memPrefixes: ['settings'],
  },
};

const memoryPurgeTimestamps = {
  lastByAction: new Map(),
  recentWindow: [],
};

let settingsCache = { value: null, expiresAt: 0 };

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sanitizeTtlSettings(input = {}) {
  const clamp = (val, fallback, max = 86400) => {
    if (val === undefined || val === null || val === '') return fallback;
    const n = parseInt(val, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.min(Math.max(n, 0), max);
  };
  return {
    homeSeconds: clamp(input.homeSeconds, DEFAULT_TTL_SETTINGS.homeSeconds),
    productsSeconds: clamp(input.productsSeconds, DEFAULT_TTL_SETTINGS.productsSeconds),
    bannersSeconds: clamp(input.bannersSeconds, DEFAULT_TTL_SETTINGS.bannersSeconds),
    flashSaleSeconds: clamp(input.flashSaleSeconds, DEFAULT_TTL_SETTINGS.flashSaleSeconds),
    settingsSeconds: clamp(input.settingsSeconds, DEFAULT_TTL_SETTINGS.settingsSeconds, 604800),
  };
}

function serializeScheduledPurge(s) {
  return {
    id: String(s._id),
    label: s.label || '',
    scope: s.scope || 'all',
    runAt: s.runAt ? new Date(s.runAt).toISOString() : null,
    status: s.status || 'pending',
    executedAt: s.executedAt ? new Date(s.executedAt).toISOString() : null,
    error: s.error || null,
    createdBy: s.createdBy || '',
  };
}

export function resolveActorInfo(authUser) {
  if (!authUser) {
    return { actorId: null, actorName: 'Admin', actorRole: 'admin' };
  }
  return {
    actorId: authUser.id ? String(authUser.id) : null,
    actorName: authUser.username || authUser.name || authUser.email || 'Admin',
    actorRole: authUser.adminRole || authUser.role || 'admin',
  };
}

function getRequestOrigin(request) {
  const host = request?.headers?.get?.('x-forwarded-host') || request?.headers?.get?.('host');
  if (host) {
    const proto = request?.headers?.get?.('x-forwarded-proto') || (host.includes('localhost') || host.startsWith('127.') ? 'http' : 'https');
    return `${proto}://${host}`;
  }
  for (const envUrl of [process.env.NEXT_PUBLIC_SITE_URL, process.env.NEXT_PUBLIC_APP_URL, process.env.VERCEL_URL]) {
    if (envUrl) return envUrl.startsWith('http') ? envUrl.replace(/\/+$/, '') : `https://${envUrl}`;
  }
  return 'http://localhost:3000';
}

function getAllowedHosts(request) {
  const hosts = new Set(STATIC_ALLOWED_HOSTS);
  const reqHost = request?.headers?.get?.('host')?.split(':')[0]?.trim()?.toLowerCase();
  if (reqHost) hosts.add(reqHost);

  for (const envUrl of [process.env.NEXT_PUBLIC_SITE_URL, process.env.NEXT_PUBLIC_APP_URL, process.env.VERCEL_URL]) {
    if (!envUrl) continue;
    try {
      const normalized = envUrl.startsWith('http') ? envUrl : `https://${envUrl}`;
      hosts.add(new URL(normalized).hostname.toLowerCase());
    } catch {}
  }
  return hosts;
}

/**
 * Validates and normalizes relative paths or own-domain URLs into deduplicated paths.
 */
export function validateAndNormalizeOwnUrls(rawInput, request) {
  const tokens = (Array.isArray(rawInput) ? rawInput : String(rawInput || '').split(/[\n,]+/))
    .map((item) => String(item || '').trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return { validPaths: [], invalidEntries: ['No URLs or paths provided'] };
  }

  const allowedHosts = getAllowedHosts(request);
  const validSet = new Set();
  const invalidEntries = [];

  for (const token of tokens) {
    if (token.startsWith('//') || /^(javascript|data|vbscript|file):/i.test(token)) {
      invalidEntries.push(token);
      continue;
    }

    if (token.startsWith('/')) {
      const cleanPath = token.split('#')[0].split('?')[0] || '/';
      validSet.add(cleanPath);
      continue;
    }

    if (/^https?:\/\//i.test(token)) {
      try {
        const parsed = new URL(token);
        if (!allowedHosts.has(parsed.hostname.toLowerCase())) {
          invalidEntries.push(token);
          continue;
        }
        validSet.add(parsed.pathname || '/');
      } catch {
        invalidEntries.push(token);
      }
      continue;
    }

    invalidEntries.push(token);
  }

  const validPaths = Array.from(validSet).slice(0, 25);
  return { validPaths, invalidEntries };
}

export async function getCacheSettings() {
  const now = Date.now();
  if (settingsCache.value && settingsCache.expiresAt > now) {
    return settingsCache.value;
  }

  const defaults = {
    autoPurgeEnabled: true,
    warmUpAfterPurge: false,
    ttlSettings: { ...DEFAULT_TTL_SETTINGS },
    scheduledPurges: [],
    updatedBy: '',
    updatedAt: null,
  };

  try {
    await connectMongo();
    const doc = await CacheSettings.findOne({ key: 'default' }).lean();
    const resolved = doc
      ? {
          autoPurgeEnabled: doc.autoPurgeEnabled !== false,
          warmUpAfterPurge: Boolean(doc.warmUpAfterPurge),
          ttlSettings: sanitizeTtlSettings(doc.ttlSettings || {}),
          scheduledPurges: Array.isArray(doc.scheduledPurges)
            ? doc.scheduledPurges
                .slice()
                .sort((a, b) => new Date(b.runAt || 0) - new Date(a.runAt || 0))
                .map(serializeScheduledPurge)
            : [],
          updatedBy: doc.updatedBy || '',
          updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
        }
      : defaults;
    settingsCache = { value: resolved, expiresAt: now + 15000 };
    return resolved;
  } catch {
    return defaults;
  }
}

export async function getRuntimeCacheTtl(fieldKey, fallbackSeconds) {
  const settings = await getCacheSettings();
  const val = settings?.ttlSettings?.[fieldKey];
  return typeof val === 'number' && val >= 0 ? val : fallbackSeconds;
}

export async function updateCacheSettings(patch = {}, authUser, request) {
  await connectMongo();
  const actor = resolveActorInfo(authUser);
  const current = await getCacheSettings();

  const updateSet = {
    updatedBy: actor.actorName,
  };
  if (typeof patch.autoPurgeEnabled === 'boolean') {
    updateSet.autoPurgeEnabled = patch.autoPurgeEnabled;
  }
  if (typeof patch.warmUpAfterPurge === 'boolean') {
    updateSet.warmUpAfterPurge = patch.warmUpAfterPurge;
  }
  if (patch.ttlSettings && typeof patch.ttlSettings === 'object') {
    updateSet.ttlSettings = sanitizeTtlSettings({
      ...current.ttlSettings,
      ...patch.ttlSettings,
    });
  }

  const updated = await CacheSettings.findOneAndUpdate(
    { key: 'default' },
    { $set: updateSet },
    { upsert: true, new: true }
  ).lean();

  settingsCache = { value: null, expiresAt: 0 };
  const resolved = await getCacheSettings();

  await logActivity({
    action: 'CACHE_SETTINGS_UPDATE',
    category: 'cache',
    severity: 'info',
    status: 'success',
    actorId: actor.actorId,
    actorName: actor.actorName,
    actorRole: actor.actorRole,
    targetType: 'cache_settings',
    targetId: 'default',
    description: `Updated cache settings (${Object.keys(patch).join(', ')})`,
    afterData: {
      autoPurgeEnabled: updated?.autoPurgeEnabled !== false,
      warmUpAfterPurge: Boolean(updated?.warmUpAfterPurge),
      ttlSettings: resolved.ttlSettings,
    },
    req: request,
  }).catch(() => {});

  return resolved;
}

export async function addScheduledPurge({ label, scope, runAtDhaka }, authUser, request) {
  const cleanLabel = String(label || '').trim().slice(0, 120);
  if (!cleanLabel) throw new Error('Schedule label is required');

  const validScopes = new Set(['homepage', 'products', 'banners', 'all']);
  const safeScope = validScopes.has(scope) ? scope : 'all';

  // Expect YYYY-MM-DDTHH:mm (interpreted in Asia/Dhaka UTC+6) or ISO string with offset
  const raw = String(runAtDhaka || '').trim();
  const parsed = /[zZ]|[+-]\d{2}:\d{2}$/.test(raw) ? new Date(raw) : new Date(`${raw}:00+06:00`);
  if (!raw || Number.isNaN(parsed.getTime())) {
    throw new Error('Valid Asia/Dhaka date & time is required');
  }

  await connectMongo();
  const actor = resolveActorInfo(authUser);

  const doc = await CacheSettings.findOneAndUpdate(
    { key: 'default' },
    {
      $push: {
        scheduledPurges: {
          $each: [
            {
              label: cleanLabel,
              scope: safeScope,
              runAt: parsed,
              status: 'pending',
              createdBy: actor.actorName,
            },
          ],
          $slice: -30,
        },
      },
      $set: { updatedBy: actor.actorName },
    },
    { upsert: true, new: true }
  ).lean();

  settingsCache = { value: null, expiresAt: 0 };
  const created = doc?.scheduledPurges?.[doc.scheduledPurges.length - 1];

  await logActivity({
    action: 'CACHE_SCHEDULE_CREATE',
    category: 'cache',
    severity: 'info',
    status: 'success',
    actorId: actor.actorId,
    actorName: actor.actorName,
    actorRole: actor.actorRole,
    targetType: 'cache_schedule',
    targetId: created ? String(created._id) : null,
    description: `Scheduled ${safeScope} cache purge "${cleanLabel}" for ${parsed.toISOString()}`,
    req: request,
  }).catch(() => {});

  return created ? serializeScheduledPurge(created) : null;
}

export async function deleteScheduledPurge(scheduleId, authUser, request) {
  if (!scheduleId || !/^[0-9a-f]{24}$/i.test(String(scheduleId))) {
    throw new Error('Valid schedule id is required');
  }
  await connectMongo();
  const actor = resolveActorInfo(authUser);
  await CacheSettings.updateOne(
    { key: 'default' },
    { $pull: { scheduledPurges: { _id: scheduleId } }, $set: { updatedBy: actor.actorName } }
  );
  settingsCache = { value: null, expiresAt: 0 };

  await logActivity({
    action: 'CACHE_SCHEDULE_DELETE',
    category: 'cache',
    severity: 'info',
    status: 'success',
    actorId: actor.actorId,
    actorName: actor.actorName,
    actorRole: actor.actorRole,
    targetType: 'cache_schedule',
    targetId: String(scheduleId),
    description: `Deleted scheduled cache purge ${scheduleId}`,
    req: request,
  }).catch(() => {});

  return getCacheSettings();
}

export async function processDueScheduledPurges({ request = null, trigger = 'poll' } = {}) {
  try {
    await connectMongo();
    const doc = await CacheSettings.findOne({ key: 'default' });
    if (!doc || !Array.isArray(doc.scheduledPurges) || doc.scheduledPurges.length === 0) {
      return { executedCount: 0, results: [] };
    }

    const now = new Date();
    const due = doc.scheduledPurges.filter((s) => s.status === 'pending' && s.runAt && new Date(s.runAt) <= now);
    if (due.length === 0) {
      return { executedCount: 0, results: [] };
    }

    const results = [];
    for (const sched of due) {
      try {
        if (sched.scope === 'all') {
          await executeCachePurge({
            action: 'scheduled_purge',
            scope: 'all',
            target: `Scheduled: ${sched.label} (/*)`,
            paths: ['/*'],
            authUser: { username: `scheduler (${trigger})`, role: 'system' },
            request,
          });
        } else {
          const cfg = QUICK_SCOPES[sched.scope] || QUICK_SCOPES.homepage;
          await executeCachePurge({
            action: 'scheduled_purge',
            scope: sched.scope,
            target: `Scheduled: ${sched.label} (${cfg.paths.join(', ')})`,
            paths: cfg.paths,
            tags: cfg.tags,
            memKeys: cfg.memKeys,
            memPrefixes: cfg.memPrefixes,
            layoutReval: Boolean(cfg.layoutReval),
            authUser: { username: `scheduler (${trigger})`, role: 'system' },
            request,
          });
        }
        sched.status = 'executed';
        sched.executedAt = new Date();
        sched.error = null;
        results.push({ id: String(sched._id), status: 'executed' });
      } catch (err) {
        sched.status = 'failed';
        sched.executedAt = new Date();
        sched.error = err?.message || 'Scheduled purge failed';
        results.push({ id: String(sched._id), status: 'failed', error: sched.error });
      }
    }

    await doc.save();
    settingsCache = { value: null, expiresAt: 0 };
    return { executedCount: results.length, results };
  } catch (err) {
    console.warn('[Cache Scheduler] Processing due purges failed:', err?.message || err);
    return { executedCount: 0, results: [], error: err?.message };
  }
}

export async function notifyAdminOnPurgeFailure({ action, scope, target, actorName, errorMessage }) {
  try {
    await adminSupabase.from('notifications').insert([
      {
        sender_id: null,
        recipient_id: null,
        recipient_type: 'all',
        type: 'system_alert',
        title: `Cache Purge Failed (${scope})`,
        message: `Admin ${actorName} failed to run "${action}" on "${target}": ${errorMessage}`,
        created_at: new Date().toISOString(),
      },
    ]);
  } catch (err) {
    console.warn('[Cache Alert Notification] Failed to insert admin notification:', err?.message || err);
  }
}

export async function checkPurgeCooldownAndRateLimit(action = 'clear_path') {
  const now = Date.now();
  const cooldownSec = COOLDOWN_SECONDS[action] ?? COOLDOWN_SECONDS.clear_path;

  const memLast = memoryPurgeTimestamps.lastByAction.get(action) || 0;
  const memDiffSec = Math.floor((now - memLast) / 1000);
  if (memLast > 0 && memDiffSec < cooldownSec) {
    const retryAfter = cooldownSec - memDiffSec;
    return {
      allowed: false,
      retryAfter,
      reason: `Cooldown active for ${action === 'clear_all' ? 'Purge All' : 'this action'}. Please wait ${retryAfter}s before retrying.`,
    };
  }

  memoryPurgeTimestamps.recentWindow = memoryPurgeTimestamps.recentWindow.filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  if (memoryPurgeTimestamps.recentWindow.length >= RATE_LIMIT_MAX_PURGES) {
    const oldest = memoryPurgeTimestamps.recentWindow[0];
    const retryAfter = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000));
    return {
      allowed: false,
      retryAfter,
      reason: `Rate limit reached (${RATE_LIMIT_MAX_PURGES} purges per 5 minutes). Try again in ${retryAfter}s.`,
    };
  }

  try {
    await connectMongo();
    const windowStart = new Date(now - RATE_LIMIT_WINDOW_MS);
    const [latestForAction, recentEvents] = await Promise.all([
      CacheEvent.findOne({ action, status: 'success' }).sort({ timestamp: -1 }).select('timestamp').lean(),
      CacheEvent.find({
        action: { $nin: ['auto_purge', 'warm_up', 'scheduled_purge'] },
        status: 'success',
        timestamp: { $gte: windowStart },
      })
        .sort({ timestamp: 1 })
        .select('timestamp')
        .limit(RATE_LIMIT_MAX_PURGES + 1)
        .lean(),
    ]);

    if (latestForAction?.timestamp) {
      const elapsedSec = Math.floor((now - new Date(latestForAction.timestamp).getTime()) / 1000);
      if (elapsedSec < cooldownSec) {
        const retryAfter = cooldownSec - elapsedSec;
        return {
          allowed: false,
          retryAfter,
          reason: `Cooldown active (${retryAfter}s remaining) before running this action again.`,
        };
      }
    }

    if ((recentEvents?.length || 0) >= RATE_LIMIT_MAX_PURGES) {
      const oldestTs = new Date(recentEvents[0].timestamp).getTime();
      const retryAfter = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldestTs)) / 1000));
      return {
        allowed: false,
        retryAfter,
        reason: `Rate limit reached (${RATE_LIMIT_MAX_PURGES} purges per 5 minutes). Try again in ${retryAfter}s.`,
      };
    }
  } catch (err) {
    console.warn('[Cache Cooldown] MongoDB check skipped:', err?.message || err);
  }

  return { allowed: true, retryAfter: 0 };
}

export async function getRemainingCooldowns() {
  const now = Date.now();
  const actions = Object.keys(COOLDOWN_SECONDS);
  const result = {};
  for (const act of actions) {
    const memLast = memoryPurgeTimestamps.lastByAction.get(act) || 0;
    const elapsed = Math.floor((now - memLast) / 1000);
    result[act] = memLast > 0 && elapsed < COOLDOWN_SECONDS[act] ? COOLDOWN_SECONDS[act] - elapsed : 0;
  }

  try {
    await connectMongo();
    const docs = await Promise.all(
      actions.map((act) =>
        CacheEvent.findOne({ action: act, status: 'success' }).sort({ timestamp: -1 }).select('timestamp').lean()
      )
    );
    actions.forEach((act, idx) => {
      const ts = docs[idx]?.timestamp;
      if (!ts) return;
      const rem = COOLDOWN_SECONDS[act] - Math.floor((now - new Date(ts).getTime()) / 1000);
      if (rem > result[act]) result[act] = rem;
    });
  } catch {}

  return result;
}

function invalidateMemoryTargets({ memKeys = [], memPrefixes = [], paths = [] }) {
  let cleared = 0;
  for (const key of memKeys) {
    if (clearCache(key)) cleared += 1;
  }
  for (const prefix of memPrefixes) {
    cleared += clearCacheByPrefix(prefix);
  }
  for (const p of paths) {
    if (p === '/') {
      if (clearCache('home:v2')) cleared += 1;
      if (clearCache('home:v1')) cleared += 1;
      cleared += clearCacheByPrefix('home:');
      cleared += clearCacheByPrefix('banners:');
      cleared += clearCacheByPrefix('categories:');
    } else if (p.startsWith('/product/') || p.startsWith('/shop') || p.startsWith('/new')) {
      cleared += clearCacheByPrefix('products:');
    } else if (p.startsWith('/category/') || p.startsWith('/categories')) {
      cleared += clearCacheByPrefix('categories:');
      cleared += clearCacheByPrefix('products:');
    } else if (p.startsWith('/flash-sale')) {
      cleared += clearCacheByPrefix('flash-sale:');
    } else if (p.startsWith('/api/')) {
      if (p.startsWith('/api/home')) {
        if (clearCache('home:v2')) cleared += 1;
        if (clearCache('home:v1')) cleared += 1;
      } else if (p.startsWith('/api/products')) {
        cleared += clearCacheByPrefix('products:');
      } else if (p.startsWith('/api/categories')) {
        cleared += clearCacheByPrefix('categories:');
      } else if (p.startsWith('/api/banners')) {
        cleared += clearCacheByPrefix('banners:');
      } else if (p.startsWith('/api/settings')) {
        if (clearCache('site:public-settings')) cleared += 1;
      }
    }
  }
  return cleared;
}

function revalidateTargets({ paths = [], tags = [], layoutReval = false }) {
  if (layoutReval) {
    revalidatePath('/', 'layout');
  }
  for (const p of paths) {
    revalidatePath(p);
    if (p === '/') {
      revalidatePath('/', 'page');
    }
  }
  for (const tag of tags) {
    try { revalidateTag(tag); } catch {}
  }
}

function recordMemoryStamp(action) {
  const now = Date.now();
  memoryPurgeTimestamps.lastByAction.set(action, now);
  memoryPurgeTimestamps.recentWindow.push(now);
}

/**
 * Warms homepage, core catalog APIs, and popular featured products.
 */
export async function warmUpCache({ request, authUser, reason = 'manual' }) {
  const startedAt = Date.now();
  const actor = resolveActorInfo(authUser);
  const origin = getRequestOrigin(request);

  const targets = ['/', '/api/home', '/shop', '/api/products?page=1&limit=20'];
  try {
    const { data: popular } = await adminSupabase
      .from('products')
      .select('slug')
      .eq('isActive', true)
      .order('isFeatured', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(4);
    for (const p of popular || []) {
      if (p?.slug) targets.push(`/product/${p.slug}`);
    }
  } catch {}

  const results = [];
  for (const routePath of targets) {
    const t0 = Date.now();
    try {
      const res = await fetch(`${origin}${routePath}`, {
        headers: { 'x-cache-warmup': '1' },
        signal: AbortSignal.timeout(8000),
      });
      await res.arrayBuffer().catch(() => {});
      results.push({
        path: routePath,
        status: res.status,
        ok: res.ok,
        durationMs: Math.max(1, Date.now() - t0),
      });
    } catch (err) {
      results.push({
        path: routePath,
        status: 0,
        ok: false,
        durationMs: Math.max(1, Date.now() - t0),
        error: err?.message || 'Warm-up fetch error',
      });
    }
  }

  const totalDurationMs = Math.max(1, Date.now() - startedAt);
  const succeeded = results.filter((r) => r.ok).length;
  const status = succeeded > 0 ? 'success' : 'failed';

  recordMemoryStamp('warm_up');

  let savedEvent = null;
  try {
    await connectMongo();
    const doc = await CacheEvent.create({
      action: 'warm_up',
      scope: 'homepage_popular',
      target: `Warmed ${succeeded}/${results.length} routes (${reason})`,
      urls: targets,
      actor_id: actor.actorId,
      actor_name: actor.actorName,
      actor_role: actor.actorRole,
      status,
      error: status === 'failed' ? 'All warm-up requests failed' : null,
      duration_ms: totalDurationMs,
      timestamp: new Date(),
    });
    savedEvent = serializeCacheEvent(doc);
  } catch {}

  await logActivity({
    action: status === 'success' ? 'CACHE_WARMUP' : 'CACHE_PURGE_FAILED',
    category: 'cache',
    severity: status === 'success' ? 'info' : 'warning',
    status,
    actorId: actor.actorId,
    actorName: actor.actorName,
    actorRole: actor.actorRole,
    targetType: 'cache_warmup',
    targetId: 'homepage_popular',
    description: `Cache warm-up (${reason}): ${succeeded}/${results.length} routes warmed in ${totalDurationMs}ms`,
    details: { results, totalDurationMs },
    req: request,
  }).catch(() => {});

  return {
    success: status === 'success',
    results,
    succeeded,
    total: results.length,
    totalDurationMs,
    event: savedEvent,
    memoryCache: getCacheStats(),
  };
}

/**
 * Inspects real HTTP cache headers, latency, and local instance cache match for an own-domain URL/path.
 */
export async function inspectOwnUrlCacheStatus(rawUrl, request) {
  const { validPaths, invalidEntries } = validateAndNormalizeOwnUrls([rawUrl], request);
  if (invalidEntries.length > 0 || validPaths.length === 0) {
    throw new Error(`Invalid or external URL rejected: ${invalidEntries[0] || rawUrl}`);
  }

  const cleanPath = validPaths[0];
  const origin = getRequestOrigin(request);
  const fullUrl = `${origin}${cleanPath}`;
  const t0 = Date.now();

  const res = await fetch(fullUrl, {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
  });
  await res.arrayBuffer().catch(() => {});
  const responseTimeMs = Math.max(1, Date.now() - t0);

  const cacheControl = res.headers.get('cache-control') || 'Not set';
  const xVercelCache = res.headers.get('x-vercel-cache') || null;
  const cfCacheStatus = res.headers.get('cf-cache-status') || null;
  const rawAge = res.headers.get('age');
  const ageSeconds = rawAge !== null && /^\d+$/.test(rawAge) ? parseInt(rawAge, 10) : null;

  let memoryKeyMatch = null;
  if (cleanPath === '/api/home') memoryKeyMatch = Boolean(getCache('home:v2'));
  else if (cleanPath === '/api/flash-sale') memoryKeyMatch = Boolean(getCache('flash-sale:public-data'));
  else if (cleanPath === '/api/settings') memoryKeyMatch = Boolean(getCache('site:public-settings'));

  const edgeStatus = xVercelCache || cfCacheStatus || null;
  const isCached = Boolean(
    (edgeStatus && /hit|prerender|stale/i.test(edgeStatus)) ||
      (ageSeconds !== null && ageSeconds > 0) ||
      memoryKeyMatch === true
  );

  return {
    path: cleanPath,
    url: fullUrl,
    httpStatus: res.status,
    responseTimeMs,
    cacheControl,
    edgeCacheHeader: edgeStatus,
    ageSeconds,
    memoryKeyMatch,
    isCached,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Executes manual or selective cache purge and logs cleanly to cache_events and activity_logs.
 */
export async function executeCachePurge({
  action,
  scope,
  target,
  paths = [],
  tags = [],
  memKeys = [],
  memPrefixes = [],
  layoutReval = false,
  authUser,
  request,
}) {
  const startedAt = Date.now();
  const actor = resolveActorInfo(authUser);
  let status = 'success';
  let errorMessage = null;
  let clearedMemoryEntries = 0;
  const resolvedPaths = paths.length > 0 ? paths : target && target.startsWith('/') ? [target] : [];

  try {
    if (action === 'clear_all' || (action === 'scheduled_purge' && scope === 'all')) {
      revalidatePath('/', 'layout');
      try { revalidateTag('homepage-data'); } catch {}
      try { revalidateTag('flash-sale-data'); } catch {}
      clearedMemoryEntries = clearAllCache();
    } else {
      revalidateTargets({ paths: resolvedPaths, tags, layoutReval });
      clearedMemoryEntries = invalidateMemoryTargets({ memKeys, memPrefixes, paths: resolvedPaths });
    }
    if (action !== 'scheduled_purge') {
      recordMemoryStamp(action);
    }
  } catch (err) {
    status = 'failed';
    errorMessage = err?.message || 'Cache invalidation failed';
  }

  const durationMs = Math.max(1, Date.now() - startedAt);
  let savedEvent = null;

  try {
    await connectMongo();
    const doc = await CacheEvent.create({
      action,
      scope,
      target,
      urls: resolvedPaths,
      actor_id: actor.actorId,
      actor_name: actor.actorName,
      actor_role: actor.actorRole,
      status,
      error: errorMessage,
      duration_ms: durationMs,
      timestamp: new Date(),
    });
    savedEvent = serializeCacheEvent(doc);
  } catch (mongoErr) {
    console.warn('[CacheEvent] Failed to persist cache_events record:', mongoErr?.message || mongoErr);
  }

  await logActivity({
    action: status === 'success' ? 'CACHE_PURGE' : 'CACHE_PURGE_FAILED',
    category: 'cache',
    severity: status === 'failed' ? 'critical' : action === 'clear_all' ? 'warning' : 'info',
    status,
    actorId: actor.actorId,
    actorName: actor.actorName,
    actorRole: actor.actorRole,
    targetType: 'cache',
    targetId: target,
    description:
      status === 'success'
        ? `Cache purge (${action}: ${scope}) succeeded for "${target}" (${durationMs}ms)`
        : `Cache purge (${action}: ${scope}) failed for "${target}": ${errorMessage}`,
    details: {
      action,
      scope,
      target,
      urls: resolvedPaths,
      clearedMemoryEntries,
      duration_ms: durationMs,
      error: errorMessage,
    },
    req: request,
  }).catch(() => {});

  if (status === 'failed') {
    await notifyAdminOnPurgeFailure({
      action,
      scope,
      target,
      actorName: actor.actorName,
      errorMessage,
    });
    const err = new Error(errorMessage || 'Failed to purge cache');
    err.event = savedEvent;
    throw err;
  }

  // Optional auto warm-up after major purge
  let warmUpResult = null;
  if (
    request &&
    (action === 'clear_all' || (action === 'quick_purge' && (scope === 'homepage' || scope === 'products')))
  ) {
    const settings = await getCacheSettings();
    if (settings.warmUpAfterPurge) {
      warmUpResult = await warmUpCache({ request, authUser, reason: `after_${action}` }).catch(() => null);
    }
  }

  return {
    event: savedEvent || {
      action,
      scope,
      target,
      urls: resolvedPaths,
      actor_name: actor.actorName,
      actor_role: actor.actorRole,
      status: 'success',
      error: null,
      duration_ms: durationMs,
      timestamp: new Date().toISOString(),
    },
    clearedMemoryEntries,
    warmUpResult,
    memoryCache: getCacheStats(),
  };
}

export async function autoPurgeAffected({
  entityType,
  productSlug = '',
  categorySlug = '',
  pageSlug = '',
  reason = '',
}) {
  const settings = await getCacheSettings();
  if (!settings.autoPurgeEnabled) {
    return { skipped: true, reason: 'autoPurgeEnabled is disabled' };
  }

  const startedAt = Date.now();
  const pathSet = new Set();
  const tags = [];
  const memKeys = [];
  const memPrefixes = [];
  let layoutReval = false;

  if (entityType === 'product' || entityType === 'price' || entityType === 'stock') {
    if (productSlug) pathSet.add(`/product/${productSlug}`);
    if (categorySlug) pathSet.add(`/category/${categorySlug}`);
    pathSet.add('/shop');
    pathSet.add('/');
    tags.push('homepage-data');
    memKeys.push('home:v2', 'home:v1');
    memPrefixes.push('products:');
  } else if (entityType === 'category') {
    if (categorySlug) pathSet.add(`/category/${categorySlug}`);
    pathSet.add('/categories');
    pathSet.add('/shop');
    pathSet.add('/');
    layoutReval = true;
    tags.push('homepage-data');
    memKeys.push('home:v2', 'home:v1');
    memPrefixes.push('categories:');
  } else if (entityType === 'banner') {
    pathSet.add('/');
    tags.push('homepage-data');
    memKeys.push('home:v2', 'home:v1');
    memPrefixes.push('banners:', 'home:');
  } else if (entityType === 'page') {
    if (pageSlug) pathSet.add(`/p/${pageSlug}`);
    pathSet.add('/sitemap.xml');
  } else if (entityType === 'seo') {
    pathSet.add('/sitemap.xml');
    pathSet.add('/robots.txt');
    pathSet.add('/');
    memKeys.push('telemetry:redirects:v1');
  }

  const paths = Array.from(pathSet);
  try {
    revalidateTargets({ paths, tags, layoutReval });
    invalidateMemoryTargets({ memKeys, memPrefixes, paths });

    await connectMongo();
    await CacheEvent.create({
      action: 'auto_purge',
      scope: entityType,
      target: paths.join(', '),
      urls: paths,
      actor_name: reason ? `auto (${reason})` : 'auto-system',
      actor_role: 'system',
      status: 'success',
      duration_ms: Math.max(1, Date.now() - startedAt),
      timestamp: new Date(),
    });
  } catch (err) {
    console.warn(`[AutoPurge:${entityType}] Warning:`, err?.message || err);
  }

  return { skipped: false, paths };
}

export function serializeCacheEvent(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    action: doc.action,
    scope: doc.scope,
    target: doc.target,
    urls: Array.isArray(doc.urls) ? doc.urls : [],
    actor_name: doc.actor_name || 'Admin',
    actor_role: doc.actor_role || 'admin',
    status: doc.status || 'success',
    error: doc.error || null,
    duration_ms: Number(doc.duration_ms || 0),
    timestamp: doc.timestamp ? new Date(doc.timestamp).toISOString() : null,
  };
}

export async function queryPurgeHistory({ q = '', status = 'all', from = '', to = '', page = 1, limit = 15 }) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 15, 1), 100);
  const skip = (safePage - 1) * safeLimit;

  const filter = {};
  if (status === 'success' || status === 'failed') {
    filter.status = status;
  }

  if (from || to) {
    filter.timestamp = {};
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
      filter.timestamp.$gte = new Date(`${from}T00:00:00+06:00`);
    }
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
      filter.timestamp.$lte = new Date(`${to}T23:59:59.999+06:00`);
    }
    if (Object.keys(filter.timestamp).length === 0) delete filter.timestamp;
  }

  if (q && q.trim()) {
    const rx = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$or = [
      { target: rx },
      { urls: rx },
      { actor_name: rx },
      { scope: rx },
      { action: rx },
      { error: rx },
    ];
  }

  const [docs, total] = await Promise.all([
    CacheEvent.find(filter).sort({ timestamp: -1 }).skip(skip).limit(safeLimit).lean(),
    CacheEvent.countDocuments(filter),
  ]);

  return {
    items: (docs || []).map(serializeCacheEvent),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}
