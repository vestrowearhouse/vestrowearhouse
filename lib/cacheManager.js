import { revalidatePath, revalidateTag } from 'next/cache';
import connectMongo from '@/lib/mongodb';
import { CacheEvent, CacheSettings } from '@/lib/models';
import { logActivity } from '@/lib/logger';
import {
  clearAllCache,
  clearCache,
  clearCacheByPrefix,
  getCacheStats,
} from '@/lib/api-cache';

export const COOLDOWN_SECONDS = {
  clear_all: 30,
  clear_path: 10,
  quick_purge: 5,
  purge_product: 5,
  purge_urls: 5,
};

export const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
export const RATE_LIMIT_MAX_PURGES = 20;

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

  const defaults = { autoPurgeEnabled: true, updatedBy: '' };
  try {
    await connectMongo();
    const doc = await CacheSettings.findOne({ key: 'default' }).lean();
    const resolved = doc
      ? {
          autoPurgeEnabled: doc.autoPurgeEnabled !== false,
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

export async function updateCacheSettings({ autoPurgeEnabled }, authUser, request) {
  await connectMongo();
  const actor = resolveActorInfo(authUser);
  const updated = await CacheSettings.findOneAndUpdate(
    { key: 'default' },
    {
      $set: {
        autoPurgeEnabled: Boolean(autoPurgeEnabled),
        updatedBy: actor.actorName,
      },
    },
    { upsert: true, new: true }
  ).lean();

  const resolved = {
    autoPurgeEnabled: updated?.autoPurgeEnabled !== false,
    updatedBy: updated?.updatedBy || actor.actorName,
    updatedAt: updated?.updatedAt ? new Date(updated.updatedAt).toISOString() : new Date().toISOString(),
  };
  settingsCache = { value: resolved, expiresAt: Date.now() + 15000 };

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
    description: `Set automatic affected-page purge to ${resolved.autoPurgeEnabled ? 'enabled' : 'disabled'}`,
    afterData: resolved,
    req: request,
  }).catch(() => {});

  return resolved;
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
      CacheEvent.find({ action: { $ne: 'auto_purge' }, status: 'success', timestamp: { $gte: windowStart } })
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
    if (action === 'clear_all') {
      revalidatePath('/', 'layout');
      try { revalidateTag('homepage-data'); } catch {}
      try { revalidateTag('flash-sale-data'); } catch {}
      clearedMemoryEntries = clearAllCache();
    } else {
      revalidateTargets({ paths: resolvedPaths, tags, layoutReval });
      clearedMemoryEntries = invalidateMemoryTargets({ memKeys, memPrefixes, paths: resolvedPaths });
    }
    recordMemoryStamp(action);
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
    const err = new Error(errorMessage || 'Failed to purge cache');
    err.event = savedEvent;
    throw err;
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
    memoryCache: getCacheStats(),
  };
}

/**
 * Targeted automatic invalidation invoked when catalog/content mutates.
 * Respects cache_settings.autoPurgeEnabled and touches ONLY affected paths/keys.
 */
export async function autoPurgeAffected({
  entityType,
  productSlug = '',
  categorySlug = '',
  pageSlug = '',
  reason = '',
  request = null,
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
