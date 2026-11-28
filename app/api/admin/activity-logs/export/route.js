import { NextResponse } from 'next/server';
import { verifyAdminToken, verifyUserToken } from '@/lib/secureJwt';
import { logActivity } from '@/lib/logger';
import { getDhakaTodayStr, parseActivityFilters, queryActivityLogs } from '@/lib/activityQuery';

export const dynamic = 'force-dynamic';

/**
 * Neutralize CSV spreadsheet formula injection (Excel / Google Sheets / LibreOffice)
 * and apply standard RFC 4180 CSV escaping.
 */
export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let str = typeof value === 'object' ? JSON.stringify(value) : String(value);

  // Check both raw and trimmed start for formula trigger prefixes
  if (/^[\s]*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  // Normalize internal newlines to keep one record per line
  str = str.replace(/\r\n|\r|\n/g, ' ');

  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDhakaExact(dateString) {
  if (!dateString) return '';
  const dt = new Date(dateString);
  if (isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(dt);
}

export async function GET(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      // Distinguish between non-admin logged-in user (403) and unauthenticated (401)
      const user = await verifyUserToken(request);
      if (user) {
        return NextResponse.json(
          { success: false, error: 'Forbidden: admin permission required to export audit logs' },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { success: false, error: 'Unauthorized: admin authentication required' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const filters = parseActivityFilters(searchParams, { forExport: true });
    const result = await queryActivityLogs(filters, { forExport: true });

    const columns = [
      'id',
      'timestamp_utc',
      'timestamp_dhaka',
      'actor_id',
      'actor_name',
      'actor_role',
      'action',
      'category',
      'severity',
      'status',
      'description',
      'target_type',
      'target_id',
      'ip_address',
      'user_agent',
      'request_id',
      'before_data',
      'after_data',
    ];

    const headerLine = columns.map(escapeCsvCell).join(',');
    const dataLines = (result.logs || []).map((log) =>
      [
        log.id,
        log.timestamp || log.created_at || '',
        formatDhakaExact(log.timestamp || log.created_at),
        log.actor_id || '',
        log.actor_name || '',
        log.actor_role || '',
        log.action || '',
        log.category || '',
        log.severity || '',
        log.status || '',
        log.description || '',
        log.target_type || '',
        log.target_id || '',
        log.ip_address || '',
        log.user_agent || '',
        log.request_id || '',
        log.before_data ? JSON.stringify(log.before_data) : '',
        log.after_data ? JSON.stringify(log.after_data) : '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    const csvContent = `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
    const filename = `vestro-activity-logs-${getDhakaTodayStr()}.csv`;

    // Audit every export on the server
    await logActivity({
      action: 'ACTIVITY_LOGS_EXPORT',
      category: 'database',
      severity: 'info',
      status: 'success',
      actorId: admin.id ? String(admin.id) : null,
      actorName: admin.username || admin.email || 'Admin',
      actorRole: admin.role || 'admin',
      targetType: 'activity_logs',
      targetId: filename,
      description: `Admin exported ${result.logs.length} filtered activity logs to CSV (${filename})`,
      afterData: {
        exportedRows: result.logs.length,
        category: filters.category,
        range: filters.range,
        severity: filters.severity,
        status: filters.status,
        hasSearchQuery: Boolean(filters.q),
      },
      req: request,
    }).catch(() => {});

    return new Response(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
        'X-Exported-Count': String(result.logs.length),
      },
    });
  } catch (error) {
    console.error('[ActivityLogs Export] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to export activity logs' },
      { status: 500 }
    );
  }
}

const methodBlocked = () =>
  NextResponse.json({ success: false, error: 'Method not allowed' }, { status: 405 });

export async function POST() {
  return methodBlocked();
}
export async function PUT() {
  return methodBlocked();
}
export async function PATCH() {
  return methodBlocked();
}
export async function DELETE() {
  return methodBlocked();
}
