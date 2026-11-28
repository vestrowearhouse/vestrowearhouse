import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { RouteErrorLog } from '@/lib/models';
import { buildPageLogFilters } from '@/lib/pageQuery';
import { logActivity } from '@/lib/logger';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON payload' }, { status: 400 });
    }

    const dryRun = Boolean(body.dryRun);
    const selectedGroupKeys = Array.isArray(body.groupKeys)
      ? body.groupKeys.filter((k) => typeof k === 'string' && k.trim())
      : [];
    const selectedIds = Array.isArray(body.ids)
      ? body.ids.filter((id) => typeof id === 'string' && /^[0-9a-f]{24}$/i.test(id))
      : [];
    const filters = body.filters && typeof body.filters === 'object' ? body.filters : {};

    await connectMongo();

    let matchFilter;
    let scopeDescription;

    if (selectedGroupKeys.length > 0) {
      const { tableFilter } = buildPageLogFilters(filters);
      matchFilter = { ...tableFilter, group_key: { $in: selectedGroupKeys } };
      scopeDescription = `${selectedGroupKeys.length} selected error group(s)`;
    } else if (selectedIds.length > 0) {
      matchFilter = { archived: { $ne: true }, _id: { $in: selectedIds } };
      scopeDescription = `${selectedIds.length} selected log event(s)`;
    } else {
      const { tableFilter } = buildPageLogFilters(filters);
      matchFilter = tableFilter;
      scopeDescription = `filtered logs (range=${filters.range || '7d'}, code=${filters.code || 'all'}, source=${filters.source || 'all'})`;
    }

    const matchedCount = await RouteErrorLog.countDocuments(matchFilter);

    if (dryRun) {
      return NextResponse.json({
        success: true,
        dryRun: true,
        matchedCount,
        scopeDescription,
      });
    }

    if (matchedCount === 0) {
      return NextResponse.json({
        success: true,
        archivedCount: 0,
        message: 'No matching active logs found to archive.',
      });
    }

    const adminActor = admin.email || admin.name || String(admin.id || 'admin');
    const res = await RouteErrorLog.updateMany(matchFilter, {
      $set: {
        archived: true,
        archived_at: new Date(),
        archived_by: adminActor,
      },
    });

    const archivedCount = res.modifiedCount || 0;

    await logActivity({
      action: 'PAGE_LOGS_ARCHIVE',
      category: 'system',
      severity: 'warning',
      targetType: 'route_error_logs',
      targetId: scopeDescription.slice(0, 120),
      description: `Admin (${adminActor}) archived ${archivedCount} page/route log event(s) for ${scopeDescription}`,
      afterData: {
        archivedCount,
        scopeDescription,
        selectedGroupKeysCount: selectedGroupKeys.length,
        selectedIdsCount: selectedIds.length,
        filters,
      },
      req: request,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      archivedCount,
      scopeDescription,
      message: `Archived ${archivedCount} log event(s) (${scopeDescription}).`,
    });
  } catch (error) {
    console.error('Archive page logs error:', error);
    return NextResponse.json({ success: false, error: 'Failed to archive logs' }, { status: 500 });
  }
}
