/**
 * MongoDB Activity Logs Query, Normalization, Filtering, Sorting & Pagination Engine
 */
import connectMongo from '@/lib/mongodb';
import { ActivityLog } from '@/lib/models';
import { sanitizeDetails } from '@/lib/logger';

const ALLOWED_CATEGORIES = new Set(['all', 'products', 'orders', 'settings', 'database', 'auth', 'users', 'system']);
const ALLOWED_RANGES = new Set(['all', 'today', '7d', '30d', 'custom']);
const ALLOWED_SEVERITIES = new Set(['all', 'info', 'warning', 'critical']);
const ALLOWED_STATUSES = new Set(['all', 'success', 'failed']);
const ALLOWED_LIMITS = new Set([25, 50, 100]);

const SORT_FIELD_MAP = {
  created_at: 'createdAt',
  action: 'action',
  category: 'category',
  severity: 'severity',
  status: 'status',
  actor_name: 'actor_name',
  ip_address: 'ip_address',
};

export function normalizeMongoLog(doc) {
  const createdIso = doc.createdAt instanceof Date
    ? doc.createdAt.toISOString()
    : (doc.created_at || new Date().toISOString());

  return {
    id: String(doc._id || doc.id),
    timestamp: createdIso,
    created_at: createdIso,
    actor_id: doc.actor_id || doc.actorId || null,
    actor_name: doc.actor_name || doc.actorEmail || 'System',
    actor: doc.actor_name || doc.actorEmail || 'System',
    actor_role: doc.actor_role || doc.actorRole || 'system',
    action: (doc.action || 'SYSTEM_ACTION').toUpperCase(),
    category: (doc.category || doc.resource || 'system').toLowerCase(),
    severity: (doc.severity || 'info').toLowerCase(),
    status: (doc.status || 'success').toLowerCase(),
    description: doc.description || doc.details?.description || `${doc.action || 'SYSTEM_ACTION'}`,
    target_type: doc.target_type || doc.resource || doc.category || 'system',
    target_id: doc.target_id || doc.resourceId || null,
    record_id: doc.target_id || doc.resourceId || null,
    before_data: doc.before_data ? sanitizeDetails(doc.before_data) : null,
    after_data: doc.after_data ? sanitizeDetails(doc.after_data) : null,
    ip_address: doc.ip_address || doc.ip || 'unknown',
    user_agent: doc.user_agent || doc.userAgent || 'unknown',
    request_id: doc.request_id || null,
    details: sanitizeDetails(doc.details || {}),
  };
}

export function getDhakaTodayStr(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function addDaysToYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function resolveDhakaDateWindow(range, from, to) {
  const today = getDhakaTodayStr();
  let startDate = null;
  let endDate = null;

  if (range === 'today') {
    startDate = new Date(`${today}T00:00:00+06:00`);
  } else if (range === '7d') {
    startDate = new Date(`${addDaysToYmd(today, -6)}T00:00:00+06:00`);
  } else if (range === '30d') {
    startDate = new Date(`${addDaysToYmd(today, -29)}T00:00:00+06:00`);
  } else if (range === 'custom') {
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
      startDate = new Date(`${from}T00:00:00+06:00`);
    }
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
      endDate = new Date(`${to}T23:59:59.999+06:00`);
    }
  }

  return { today, startDate, endDate };
}

export function parseActivityFilters(searchParams, options = {}) {
  const rawCategory = (searchParams.get('category') || 'all').toLowerCase().trim();
  const category = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : 'all';

  const rawRange = (searchParams.get('range') || 'all').toLowerCase().trim();
  const range = ALLOWED_RANGES.has(rawRange) ? rawRange : 'all';

  const from = (searchParams.get('from') || '').trim();
  const to = (searchParams.get('to') || '').trim();

  const actor = (searchParams.get('actor') || 'all').trim();
  const action = (searchParams.get('action') || 'all').trim();

  const rawSeverity = (searchParams.get('severity') || 'all').toLowerCase().trim();
  const severity = ALLOWED_SEVERITIES.has(rawSeverity) ? rawSeverity : 'all';

  const rawStatus = (searchParams.get('status') || 'all').toLowerCase().trim();
  const status = ALLOWED_STATUSES.has(rawStatus) ? rawStatus : 'all';

  const q = (searchParams.get('q') || searchParams.get('search') || '').trim().slice(0, 120);

  const rawSortBy = (searchParams.get('sortBy') || 'created_at').trim();
  const sortBy = SORT_FIELD_MAP[rawSortBy] ? rawSortBy : 'created_at';

  const rawSortOrder = (searchParams.get('sortOrder') || 'desc').toLowerCase().trim();
  const sortOrder = rawSortOrder === 'asc' ? 'asc' : 'desc';

  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
  const requestedLimit = parseInt(searchParams.get('limit') || '25', 10);
  const limit = options.forExport
    ? Math.min(5000, Math.max(1, requestedLimit || 5000))
    : (ALLOWED_LIMITS.has(requestedLimit) ? requestedLimit : 25);

  return {
    category,
    range,
    from: /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : '',
    to: /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : '',
    actor: actor || 'all',
    action: action || 'all',
    severity,
    status,
    q,
    sortBy,
    sortOrder,
    page,
    limit,
  };
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildMongoMatch(filters, includeCategory = true) {
  const { startDate, endDate } = resolveDhakaDateWindow(filters.range, filters.from, filters.to);
  const andConditions = [];

  if (startDate || endDate) {
    const createdFilter = {};
    if (startDate) createdFilter.$gte = startDate;
    if (endDate) createdFilter.$lte = endDate;
    andConditions.push({ createdAt: createdFilter });
  }

  if (includeCategory && filters.category !== 'all') {
    andConditions.push({ category: filters.category });
  }

  if (filters.actor && filters.actor !== 'all') {
    andConditions.push({
      $or: [
        { actor_id: filters.actor },
        { actor_name: filters.actor },
      ],
    });
  }

  if (filters.action && filters.action !== 'all') {
    andConditions.push({ action: filters.action.toUpperCase() });
  }

  if (filters.severity && filters.severity !== 'all') {
    andConditions.push({ severity: filters.severity });
  }

  if (filters.status && filters.status !== 'all') {
    andConditions.push({ status: filters.status });
  }

  if (filters.q) {
    const regex = new RegExp(escapeRegex(filters.q), 'i');
    andConditions.push({
      $or: [
        { action: regex },
        { description: regex },
        { actor_name: regex },
        { actor_id: regex },
        { ip_address: regex },
        { target_id: regex },
        { request_id: regex },
      ],
    });
  }

  if (andConditions.length === 0) return {};
  if (andConditions.length === 1) return andConditions[0];
  return { $and: andConditions };
}

export async function queryActivityLogs(filters, options = {}) {
  await connectMongo();

  const categoryKeys = ['products', 'orders', 'settings', 'database', 'auth', 'users', 'system'];
  const fullMatch = buildMongoMatch(filters, true);
  const nonCatMatch = buildMongoMatch(filters, false);
  const dateOnlyMatch = buildMongoMatch({ ...filters, category: 'all', actor: 'all', action: 'all', severity: 'all', status: 'all', q: '' }, false);

  const mongoSortField = SORT_FIELD_MAP[filters.sortBy] || 'createdAt';
  const sortDir = filters.sortOrder === 'asc' ? 1 : -1;

  const total = await ActivityLog.countDocuments(fullMatch);
  const totalPages = Math.max(1, Math.ceil(total / filters.limit));
  const safePage = options.forExport ? 1 : Math.min(filters.page, totalPages);
  const offset = options.forExport ? 0 : (safePage - 1) * filters.limit;

  const [docs, catAgg, facetActors, facetActions] = await Promise.all([
    ActivityLog.find(fullMatch)
      .sort({ [mongoSortField]: sortDir, _id: sortDir })
      .skip(offset)
      .limit(filters.limit)
      .lean(),
    ActivityLog.aggregate([
      { $match: nonCatMatch },
      { $group: { _id: '$category', count: { $sum: 1 } } },
    ]),
    ActivityLog.aggregate([
      { $match: dateOnlyMatch },
      { $group: { _id: { id: '$actor_id', name: '$actor_name' } } },
      { $limit: 200 },
    ]),
    ActivityLog.distinct('action', dateOnlyMatch),
  ]);

  const categoryCounts = { all: 0 };
  for (const cat of categoryKeys) categoryCounts[cat] = 0;
  for (const row of catAgg || []) {
    const key = categoryKeys.includes(row._id) ? row._id : 'system';
    categoryCounts[key] = (categoryCounts[key] || 0) + row.count;
    categoryCounts.all += row.count;
  }

  const actorMap = new Map();
  for (const item of facetActors || []) {
    const name = item._id?.name || 'System';
    const val = item._id?.id || name;
    if (!actorMap.has(val)) actorMap.set(val, name);
  }

  const logs = (docs || []).map(normalizeMongoLog);

  return {
    logs,
    total,
    pagination: {
      page: safePage,
      limit: filters.limit,
      total,
      totalPages,
    },
    categoryCounts,
    facets: {
      actors: Array.from(actorMap.entries()).map(([value, label]) => ({ value, label })),
      actions: (facetActions || []).filter(Boolean).sort(),
    },
    schemaMode: 'mongodb',
  };
}
