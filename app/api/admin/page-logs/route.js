import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { RouteErrorLog } from '@/lib/models';
import { queryPageLogsAndSummary } from '@/lib/pageQuery';
import { logActivity } from '@/lib/logger';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const params = {
      view: searchParams.get('view') || 'grouped',
      range: searchParams.get('range') || '7d',
      from: searchParams.get('from') || '',
      to: searchParams.get('to') || '',
      code: searchParams.get('code') || 'all',
      source: searchParams.get('source') || 'all',
      device: searchParams.get('device') || 'all',
      resolution: searchParams.get('resolution') || 'all',
      botType: searchParams.get('botType') || 'all',
      q: searchParams.get('q') || '',
      sortBy: searchParams.get('sortBy') || '',
      sortOrder: searchParams.get('sortOrder') || 'desc',
      page: searchParams.get('page') || '1',
      limit: searchParams.get('limit') || '25',
    };

    let result;
    try {
      result = await queryPageLogsAndSummary(params);
    } catch (firstErr) {
      if (/ECONNRESET|MongoNetworkError|ServerSelection/i.test(`${firstErr?.name || ''} ${firstErr?.message || ''}`)) {
        await new Promise((r) => setTimeout(r, 400));
        result = await queryPageLogsAndSummary(params);
      } else {
        throw firstErr;
      }
    }

    return NextResponse.json({
      success: true,
      schemaMode: 'mongodb',
      view: result.view,
      range: result.resolvedRange,
      total: result.total,
      pagination: result.pagination,
      logs: result.logs,
      stats: result.stats,
      charts: result.charts,
    });
  } catch (error) {
    console.error('Page logs API error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch page logs' },
      { status: 500 }
    );
  }
}

export async function PATCH(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON payload' }, { status: 400 });
    }

    const nextStatus = body.status;
    if (!['open', 'resolved', 'ignored'].includes(nextStatus)) {
      return NextResponse.json({ success: false, error: 'Status must be open, resolved, or ignored' }, { status: 400 });
    }

    const groupKey = typeof body.groupKey === 'string' && body.groupKey.trim() ? body.groupKey.trim() : null;
    const ids = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === 'string' && /^[0-9a-f]{24}$/i.test(id)) : [];

    if (!groupKey && ids.length === 0) {
      return NextResponse.json({ success: false, error: 'Provide groupKey or valid event ids' }, { status: 400 });
    }

    await connectMongo();

    const filter = { archived: { $ne: true } };
    if (groupKey) filter.group_key = groupKey;
    else filter._id = { $in: ids };

    const adminActor = admin.email || admin.name || String(admin.id || 'admin');
    const updatePayload =
      nextStatus === 'open'
        ? { resolution_status: 'open', resolved_at: null, resolved_by: null }
        : { resolution_status: nextStatus, resolved_at: new Date(), resolved_by: adminActor };

    const updateRes = await RouteErrorLog.updateMany(filter, { $set: updatePayload });

    await logActivity({
      action: 'PAGE_LOG_STATUS_UPDATE',
      category: 'system',
      severity: 'info',
      targetType: 'route_error_logs',
      targetId: groupKey || ids.join(',').slice(0, 120),
      description: `Admin marked ${updateRes.modifiedCount || 0} route error event(s) as "${nextStatus}"`,
      afterData: { status: nextStatus, groupKey, modifiedCount: updateRes.modifiedCount || 0 },
      req: request,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      status: nextStatus,
      modifiedCount: updateRes.modifiedCount || 0,
    });
  } catch (error) {
    console.error('Page logs status update error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update status' }, { status: 500 });
  }
}

export async function DELETE() {
  return NextResponse.json(
    {
      success: false,
      error: 'Unscoped DELETE is disabled. Use POST /api/admin/page-logs/archive with explicit filter/selection scope.',
    },
    { status: 405 }
  );
}
