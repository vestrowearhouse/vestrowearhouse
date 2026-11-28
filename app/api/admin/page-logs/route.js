import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { RouteErrorLog } from '@/lib/models';

export const dynamic = 'force-dynamic';

function serializeAdminLog(doc) {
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
  };
}

export async function GET(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    await connectMongo();

    const { searchParams } = new URL(request.url);
    const filterCode = searchParams.get('code') || 'all';
    const filterSource = searchParams.get('source') || 'all';
    const rawLimit = parseInt(searchParams.get('limit') || '100', 10);
    const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 100, 1), 200);

    const baseQuery = { archived: { $ne: true } };
    const query = { ...baseQuery };

    if (filterCode === '404') {
      query.status_code = 404;
    } else if (filterCode === '500') {
      query.status_code = { $gte: 500 };
    } else if (filterCode !== 'all' && /^\d{3}$/.test(filterCode)) {
      query.status_code = parseInt(filterCode, 10);
    }

    if (['page', 'api', 'client'].includes(filterSource)) {
      query.source = filterSource;
    }

    const [docs, count404, count500] = await Promise.all([
      RouteErrorLog.find(query).sort({ createdAt: -1 }).limit(limit).lean(),
      RouteErrorLog.countDocuments({ ...baseQuery, status_code: 404 }),
      RouteErrorLog.countDocuments({ ...baseQuery, status_code: { $gte: 500 } }),
    ]);

    const logs = (docs || []).map(serializeAdminLog);

    return NextResponse.json({
      success: true,
      schemaMode: 'mongodb',
      logs,
      stats: {
        totalErrors: count404 + count500,
        count404,
        count500,
        scannedRoutes: 'N/A',
        systemStatus: count500 === 0 && count404 === 0 ? 'Unknown' : count500 > 0 ? 'Investigate' : 'Normal',
      },
    });
  } catch (error) {
    console.error('Page logs API error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch page logs' },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    await connectMongo();
    const res = await RouteErrorLog.updateMany(
      { archived: { $ne: true } },
      {
        $set: {
          archived: true,
          archived_at: new Date(),
          archived_by: admin.email || admin.name || String(admin.id || 'admin'),
        },
      }
    );

    return NextResponse.json({
      success: true,
      message: `${res.modifiedCount || 0} log entries archived.`,
      archivedCount: res.modifiedCount || 0,
    });
  } catch (error) {
    return NextResponse.json({ success: false, error: 'Failed to clear logs' }, { status: 500 });
  }
}
