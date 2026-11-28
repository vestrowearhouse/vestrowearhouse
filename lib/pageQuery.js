/**
 * MongoDB Query, Grouping & Health Telemetry Helper for Route & Page Logs
 */
import connectMongo from '@/lib/mongodb';
import { RouteErrorLog } from '@/lib/models';
import { getAdminSupabase } from '@/lib/dbExplorer';

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

export const ROUTE_HEALTH_THRESHOLDS = {
  minTrafficForHealthy: 10,
  critical500Count: 5,
  critical500RatePct: 2.0,
  investigate500Count: 1,
  investigate404Count: 20,
  investigate404RatePct: 10.0,
};

export function getDhakaNowParts(now = new Date()) {
  const shifted = new Date(now.getTime() + DHAKA_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return { year, month, day, dateStr: `${year}-${month}-${day}` };
}

export function resolveDhakaDateRange(range = '7d', fromParam = '', toParam = '') {
  const r = ['today', '7d', '30d', 'all', 'custom'].includes(range) ? range : '7d';
  if (r === 'all') return { range: 'all', startUtc: null, endUtc: null };

  if (r === 'custom') {
    const startUtc = fromParam && /^\d{4}-\d{2}-\d{2}$/.test(fromParam)
      ? new Date(`${fromParam}T00:00:00+06:00`)
      : null;
    const endUtc = toParam && /^\d{4}-\d{2}-\d{2}$/.test(toParam)
      ? new Date(`${toParam}T23:59:59.999+06:00`)
      : null;
    return {
      range: 'custom',
      startUtc: startUtc && !isNaN(startUtc.getTime()) ? startUtc : null,
      endUtc: endUtc && !isNaN(endUtc.getTime()) ? endUtc : null,
    };
  }

  const { dateStr } = getDhakaNowParts();
  const todayStartUtc = new Date(`${dateStr}T00:00:00+06:00`);
  if (r === 'today') {
    return { range: 'today', startUtc: todayStartUtc, endUtc: null };
  }

  const daysBack = r === '30d' ? 29 : 6;
  const startUtc = new Date(todayStartUtc.getTime() - daysBack * 24 * 60 * 60 * 1000);
  return { range: r, startUtc, endUtc: null };
}

export function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildPageLogFilters(params = {}) {
  const {
    range = '7d',
    from = '',
    to = '',
    code = 'all',
    source = 'all',
    device = 'all',
    resolution = 'all',
    botType = 'all',
    q = '',
  } = params;

  const { range: resolvedRange, startUtc, endUtc } = resolveDhakaDateRange(range, from, to);

  const rangeFilter = { archived: { $ne: true } };
  if (startUtc || endUtc) {
    rangeFilter.createdAt = {};
    if (startUtc) rangeFilter.createdAt.$gte = startUtc;
    if (endUtc) rangeFilter.createdAt.$lte = endUtc;
  }

  const tableFilter = { ...rangeFilter };

  if (code === '404') {
    tableFilter.status_code = 404;
  } else if (code === '500') {
    tableFilter.status_code = { $gte: 500 };
  } else if (code !== 'all' && /^\d{3}$/.test(String(code))) {
    tableFilter.status_code = parseInt(code, 10);
  }

  if (['page', 'api', 'client'].includes(source)) {
    tableFilter.source = source;
  }

  if (['desktop', 'mobile', 'tablet', 'bot', 'unknown'].includes(device)) {
    tableFilter.device_type = device;
  }

  if (['open', 'resolved', 'ignored'].includes(resolution)) {
    tableFilter.resolution_status = resolution;
  }

  if (botType === 'bot') {
    tableFilter.is_bot_estimated = true;
  } else if (botType === 'human') {
    tableFilter.is_bot_estimated = false;
  }

  if (q && String(q).trim()) {
    const rx = new RegExp(escapeRegex(String(q).trim()), 'i');
    tableFilter.$or = [
      { path: rx },
      { normalized_path: rx },
      { error_message: rx },
      { error_type: rx },
      { masked_ip: rx },
      { request_id: rx },
      { referrer: rx },
    ];
  }

  return { resolvedRange, startUtc, endUtc, rangeFilter, tableFilter };
}

export function evaluateRouteHealth({ count404 = 0, count500 = 0, traffic = null }) {
  const monitoringAvailable = Boolean(traffic?.available);
  const pageViewsCount = monitoringAvailable ? Number(traffic.pageViewsCount || 0) : 0;

  const rate500 = pageViewsCount > 0 ? (count500 / pageViewsCount) * 100 : null;
  const rate404 = pageViewsCount > 0 ? (count404 / pageViewsCount) * 100 : null;

  if (
    count500 >= ROUTE_HEALTH_THRESHOLDS.critical500Count ||
    (rate500 !== null && pageViewsCount >= ROUTE_HEALTH_THRESHOLDS.minTrafficForHealthy && rate500 >= ROUTE_HEALTH_THRESHOLDS.critical500RatePct)
  ) {
    return {
      status: 'Critical',
      reason: `${count500} server error${count500 === 1 ? '' : 's'} exceeded threshold (>=${ROUTE_HEALTH_THRESHOLDS.critical500Count} or >=${ROUTE_HEALTH_THRESHOLDS.critical500RatePct}%)`,
      thresholds: ROUTE_HEALTH_THRESHOLDS,
    };
  }

  if (
    count500 >= ROUTE_HEALTH_THRESHOLDS.investigate500Count ||
    count404 >= ROUTE_HEALTH_THRESHOLDS.investigate404Count ||
    (rate404 !== null && pageViewsCount >= ROUTE_HEALTH_THRESHOLDS.minTrafficForHealthy && rate404 >= ROUTE_HEALTH_THRESHOLDS.investigate404RatePct)
  ) {
    return {
      status: 'Investigate',
      reason: count500 > 0
        ? `${count500} server exception${count500 === 1 ? '' : 's'} detected in range`
        : `${count404} 404 events exceeded warning threshold (>=${ROUTE_HEALTH_THRESHOLDS.investigate404Count} or >=${ROUTE_HEALTH_THRESHOLDS.investigate404RatePct}%)`,
      thresholds: ROUTE_HEALTH_THRESHOLDS,
    };
  }

  if (!monitoringAvailable || pageViewsCount < ROUTE_HEALTH_THRESHOLDS.minTrafficForHealthy) {
    return {
      status: 'Unknown',
      reason: !monitoringAvailable
        ? 'Traffic monitoring unavailable; zero errors cannot confirm health'
        : `Insufficient traffic (${pageViewsCount}/${ROUTE_HEALTH_THRESHOLDS.minTrafficForHealthy} views); zero logs alone cannot confirm health`,
      thresholds: ROUTE_HEALTH_THRESHOLDS,
    };
  }

  return {
    status: 'Healthy',
    reason: `0 server errors across ${pageViewsCount} tracked views (${count404} 404s)`,
    thresholds: ROUTE_HEALTH_THRESHOLDS,
  };
}

export async function fetchTrafficTelemetry({ startUtc, endUtc }) {
  try {
    const supabase = getAdminSupabase();
    if (!supabase) {
      return { available: false, pageViewsCount: 0, distinctRoutes: 0, error: 'Supabase admin client unavailable' };
    }

    let query = supabase.from('page_views').select('path', { count: 'exact' }).limit(2000);
    if (startUtc) query = query.gte('created_at', startUtc.toISOString());
    if (endUtc) query = query.lte('created_at', endUtc.toISOString());

    const { data, count, error } = await query;
    if (error) {
      return { available: false, pageViewsCount: 0, distinctRoutes: 0, error: error.message };
    }

    const uniquePaths = new Set(
      (data || [])
        .map((row) => String(row.path || '').split('?')[0])
        .filter(Boolean)
    );

    return {
      available: true,
      pageViewsCount: typeof count === 'number' ? count : (data || []).length,
      distinctRoutes: uniquePaths.size,
      sampled: (count || 0) > 2000,
    };
  } catch (err) {
    return { available: false, pageViewsCount: 0, distinctRoutes: 0, error: err?.message || 'Telemetry query failed' };
  }
}

function serializeEventDoc(doc) {
  const id = String(doc._id);
  const createdAt = doc.createdAt ? new Date(doc.createdAt).toISOString() : null;
  return {
    id,
    timestamp: createdAt,
    created_at: createdAt,
    source: doc.source || 'page',
    status_code: doc.status_code,
    error_code: doc.status_code,
    method: doc.method || 'GET',
    path: doc.path,
    route_path: doc.path,
    normalized_path: doc.normalized_path || doc.path,
    error_type: doc.error_type || 'UnknownError',
    error_message: doc.error_message || '',
    details: doc.error_message || '',
    stack_trace: doc.stack_trace || null,
    referrer: doc.referrer || null,
    user_agent: doc.user_agent || '',
    device_type: doc.device_type || 'unknown',
    is_bot_estimated: Boolean(doc.is_bot_estimated),
    masked_ip: doc.masked_ip || 'unknown',
    user_ip: doc.masked_ip || 'unknown',
    request_id: doc.request_id || null,
    deployment_version: doc.deployment_version || 'local',
    group_key: doc.group_key,
    resolution_status: doc.resolution_status || 'open',
    resolved_at: doc.resolved_at ? new Date(doc.resolved_at).toISOString() : null,
    resolved_by: doc.resolved_by || null,
  };
}

export async function queryPageLogsAndSummary(params = {}) {
  await connectMongo();

  const {
    view = 'grouped',
    sortBy = '',
    sortOrder = 'desc',
    page = 1,
    limit = 25,
  } = params;

  const { resolvedRange, startUtc, endUtc, rangeFilter, tableFilter } = buildPageLogFilters(params);

  const safeLimit = [25, 50, 100].includes(Number(limit)) ? Number(limit) : Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100);
  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const skip = (safePage - 1) * safeLimit;
  const sortDir = sortOrder === 'asc' ? 1 : -1;

  const [count404, count500, distinctErrorPaths, traffic, timeSeriesRaw, topBrokenRaw] = await Promise.all([
    RouteErrorLog.countDocuments({ ...rangeFilter, status_code: 404 }),
    RouteErrorLog.countDocuments({ ...rangeFilter, status_code: { $gte: 500 } }),
    RouteErrorLog.distinct('normalized_path', rangeFilter),
    fetchTrafficTelemetry({ startUtc, endUtc }),
    RouteErrorLog.aggregate([
      { $match: tableFilter },
      {
        $group: {
          _id: {
            $dateToString: {
              format: resolvedRange === 'today' ? '%H:00' : '%Y-%m-%d',
              date: '$createdAt',
              timezone: '+06:00',
            },
          },
          count404: { $sum: { $cond: [{ $eq: ['$status_code', 404] }, 1, 0] } },
          count500: { $sum: { $cond: [{ $gte: ['$status_code', 500] }, 1, 0] } },
          total: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 45 },
    ]),
    RouteErrorLog.aggregate([
      { $match: tableFilter },
      {
        $group: {
          _id: '$normalized_path',
          count404: { $sum: { $cond: [{ $eq: ['$status_code', 404] }, 1, 0] } },
          count500: { $sum: { $cond: [{ $gte: ['$status_code', 500] }, 1, 0] } },
          total: { $sum: 1 },
        },
      },
      { $sort: { total: -1 } },
      { $limit: 8 },
    ]),
  ]);

  let items = [];
  let total = 0;

  if (view === 'events') {
    const EVENT_SORT_MAP = {
      created_at: 'createdAt',
      status_code: 'status_code',
      path: 'path',
      source: 'source',
      resolution_status: 'resolution_status',
    };
    const sortField = EVENT_SORT_MAP[sortBy] || 'createdAt';
    const [docs, matchedCount] = await Promise.all([
      RouteErrorLog.find(tableFilter)
        .sort({ [sortField]: sortDir, _id: -1 })
        .skip(skip)
        .limit(safeLimit)
        .lean(),
      RouteErrorLog.countDocuments(tableFilter),
    ]);
    items = (docs || []).map(serializeEventDoc);
    total = matchedCount;
  } else {
    const GROUP_SORT_MAP = {
      last_seen: 'last_seen',
      first_seen: 'first_seen',
      count: 'count',
      status_code: 'status_code',
      normalized_path: 'normalized_path',
    };
    const groupSortField = GROUP_SORT_MAP[sortBy] || 'last_seen';

    const pipeline = [
      { $match: tableFilter },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$group_key',
          status_code: { $first: '$status_code' },
          method: { $first: '$method' },
          normalized_path: { $first: '$normalized_path' },
          sample_path: { $first: '$path' },
          error_type: { $first: '$error_type' },
          error_message: { $first: '$error_message' },
          source: { $first: '$source' },
          sources: { $addToSet: '$source' },
          device_types: { $addToSet: '$device_type' },
          resolution_statuses: { $addToSet: '$resolution_status' },
          latest_resolution: { $first: '$resolution_status' },
          latest_request_id: { $first: '$request_id' },
          latest_referrer: { $first: '$referrer' },
          latest_masked_ip: { $first: '$masked_ip' },
          count: { $sum: 1 },
          estimated_bot_hits: { $sum: { $cond: ['$is_bot_estimated', 1, 0] } },
          first_seen: { $min: '$createdAt' },
          last_seen: { $max: '$createdAt' },
        },
      },
      { $sort: { [groupSortField]: sortDir, last_seen: -1 } },
      {
        $facet: {
          rows: [{ $skip: skip }, { $limit: safeLimit }],
          meta: [{ $count: 'totalGroups' }],
        },
      },
    ];

    const aggRes = await RouteErrorLog.aggregate(pipeline);
    const facet = aggRes?.[0] || { rows: [], meta: [] };
    total = facet.meta?.[0]?.totalGroups || 0;

    items = (facet.rows || []).map((g) => {
      const statuses = Array.isArray(g.resolution_statuses) ? g.resolution_statuses : [];
      const effectiveStatus = statuses.includes('open') ? 'open' : g.latest_resolution || 'open';
      return {
        id: g._id,
        group_key: g._id,
        status_code: g.status_code,
        error_code: g.status_code,
        method: g.method || 'GET',
        normalized_path: g.normalized_path,
        path: g.sample_path || g.normalized_path,
        route_path: g.sample_path || g.normalized_path,
        error_type: g.error_type || 'UnknownError',
        error_message: g.error_message || '',
        source: g.source || 'page',
        sources: g.sources || [],
        device_types: g.device_types || [],
        resolution_status: effectiveStatus,
        request_id: g.latest_request_id || null,
        referrer: g.latest_referrer || null,
        masked_ip: g.latest_masked_ip || 'unknown',
        count: g.count,
        estimated_bot_hits: g.estimated_bot_hits || 0,
        estimated_human_hits: Math.max(0, (g.count || 0) - (g.estimated_bot_hits || 0)),
        first_seen: g.first_seen ? new Date(g.first_seen).toISOString() : null,
        last_seen: g.last_seen ? new Date(g.last_seen).toISOString() : null,
        created_at: g.last_seen ? new Date(g.last_seen).toISOString() : null,
      };
    });
  }

  const routeHealth = evaluateRouteHealth({ count404, count500, traffic });
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));

  return {
    view: view === 'events' ? 'events' : 'grouped',
    logs: items,
    total,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages,
    },
    resolvedRange,
    stats: {
      totalErrors: count404 + count500,
      count404,
      count500,
      systemStatus: routeHealth.status,
      routeHealth,
      activeRoutes: {
        available: traffic.available,
        distinctVisitedRoutes: traffic.available ? traffic.distinctRoutes : null,
        pageViewsCount: traffic.available ? traffic.pageViewsCount : null,
        errorRoutesCount: Array.isArray(distinctErrorPaths) ? distinctErrorPaths.length : 0,
        definition: 'Distinct URLs seen in page_views for selected date range',
      },
      scannedRoutes: traffic.available ? traffic.distinctRoutes : 'N/A',
    },
    charts: {
      errorsOverTime: (timeSeriesRaw || []).map((b) => ({
        label: b._id || '—',
        count404: b.count404 || 0,
        count500: b.count500 || 0,
        total: b.total || 0,
      })),
      mostBrokenUrls: (topBrokenRaw || []).map((u) => ({
        path: u._id || '/',
        count404: u.count404 || 0,
        count500: u.count500 || 0,
        total: u.total || 0,
      })),
    },
  };
}

export async function queryPageLogsForExport(params = {}) {
  await connectMongo();
  const { tableFilter } = buildPageLogFilters(params);
  const docs = await RouteErrorLog.find(tableFilter)
    .sort({ createdAt: -1 })
    .limit(5000)
    .lean();
  return (docs || []).map(serializeEventDoc);
}

export async function queryGroupEvents(groupKey, params = {}) {
  await connectMongo();

  const { rangeFilter } = buildPageLogFilters({ ...params, range: params.range || 'all' });
  const filter = { ...rangeFilter, group_key: groupKey };

  const [events, totalEvents, firstAgg, lastAgg] = await Promise.all([
    RouteErrorLog.find(filter).sort({ createdAt: -1 }).limit(50).lean(),
    RouteErrorLog.countDocuments(filter),
    RouteErrorLog.findOne(filter).sort({ createdAt: 1 }).select('createdAt').lean(),
    RouteErrorLog.findOne(filter).sort({ createdAt: -1 }).select('createdAt resolution_status').lean(),
  ]);

  const serialized = (events || []).map(serializeEventDoc);
  const hasOpen = serialized.some((e) => e.resolution_status === 'open');
  const effectiveStatus = hasOpen ? 'open' : (lastAgg?.resolution_status || 'open');

  return {
    groupKey,
    totalEvents,
    firstSeen: firstAgg?.createdAt ? new Date(firstAgg.createdAt).toISOString() : null,
    lastSeen: lastAgg?.createdAt ? new Date(lastAgg.createdAt).toISOString() : null,
    resolutionStatus: effectiveStatus,
    events: serialized,
  };
}
