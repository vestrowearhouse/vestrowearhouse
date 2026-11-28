import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { ActivityLog } from '@/lib/models';
import {
  getDhakaTodayStr,
  parseActivityFilters,
  queryActivityLogs,
} from '@/lib/activityQuery';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ success: false, error: 'Unauthorized: admin access required' }, { status: 401 });
    }

    await connectMongo();

    const { searchParams } = new URL(request.url);
    const filters = parseActivityFilters(searchParams);

    const result = await queryActivityLogs(filters);

    // Compute real summary counts for today in Asia/Dhaka (UTC+6) from MongoDB
    const dhakaDateStr = getDhakaTodayStr();
    const dhakaStartDate = new Date(`${dhakaDateStr}T00:00:00+06:00`);

    let summary = {
      available: false,
      timezone: 'Asia/Dhaka',
      date: dhakaDateStr,
      reason: 'Summary query did not complete',
      eventsToday: null,
      failedLoginsToday: null,
      criticalEventsToday: null,
      activeAdminsToday: null,
    };

    try {
      const [eventsToday, failedLoginsToday, criticalEventsToday, activeAdminDocs] = await Promise.all([
        ActivityLog.countDocuments({ createdAt: { $gte: dhakaStartDate } }),
        ActivityLog.countDocuments({
          createdAt: { $gte: dhakaStartDate },
          status: 'failed',
          $or: [{ category: 'auth' }, { action: /LOGIN/i }],
        }),
        ActivityLog.countDocuments({
          createdAt: { $gte: dhakaStartDate },
          severity: 'critical',
        }),
        ActivityLog.aggregate([
          {
            $match: {
              createdAt: { $gte: dhakaStartDate },
              actor_role: 'admin',
              status: 'success',
            },
          },
          {
            $project: {
              actorKey: { $ifNull: ['$actor_id', '$actor_name'] },
            },
          },
          { $match: { actorKey: { $nin: [null, 'System'] } } },
          { $group: { _id: '$actorKey' } },
          { $count: 'count' },
        ]),
      ]);

      summary = {
        available: true,
        timezone: 'Asia/Dhaka',
        date: dhakaDateStr,
        eventsToday,
        failedLoginsToday,
        criticalEventsToday,
        activeAdminsToday: activeAdminDocs?.[0]?.count || 0,
      };
    } catch (sumErr) {
      summary.reason = sumErr?.message || 'MongoDB summary query failed';
    }

    return NextResponse.json({
      success: true,
      logs: result.logs,
      total: result.total,
      pagination: result.pagination,
      categoryCounts: result.categoryCounts,
      facets: result.facets,
      schemaMode: result.schemaMode,
      summary,
      stats: {
        totalActions: result.total,
        systemProtected: true,
        lastAudited: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error('[Admin ActivityLogs] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to fetch activity logs from MongoDB' },
      { status: 500 }
    );
  }
}

const appendOnlyResponse = () =>
  NextResponse.json(
    {
      success: false,
      error: 'Activity logs are strictly append-only and cannot be manually created, edited, or deleted from the admin API.',
    },
    { status: 405 }
  );

export async function POST() {
  return appendOnlyResponse();
}

export async function PUT() {
  return appendOnlyResponse();
}

export async function PATCH() {
  return appendOnlyResponse();
}

export async function DELETE() {
  return appendOnlyResponse();
}
