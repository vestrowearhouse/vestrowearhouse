import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import { queryPageLogsForExport } from '@/lib/pageQuery';
import { logActivity } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let str = typeof value === 'object' ? JSON.stringify(value) : String(value);
  // Prevent CSV / Excel formula injection even with leading whitespace
  if (FORMULA_PREFIX_RE.test(str.trimStart())) {
    str = `'${str}`;
  }
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDhakaCsvTime(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(d);
}

export async function GET(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const params = {
      range: searchParams.get('range') || '7d',
      from: searchParams.get('from') || '',
      to: searchParams.get('to') || '',
      code: searchParams.get('code') || 'all',
      source: searchParams.get('source') || 'all',
      device: searchParams.get('device') || 'all',
      resolution: searchParams.get('resolution') || 'all',
      botType: searchParams.get('botType') || 'all',
      q: searchParams.get('q') || '',
    };

    const rows = await queryPageLogsForExport(params);

    const headers = [
      'id',
      'timestamp_dhaka',
      'timestamp_utc',
      'source',
      'status_code',
      'method',
      'path',
      'normalized_path',
      'error_type',
      'error_message',
      'resolution_status',
      'device_type',
      'is_bot_estimated',
      'masked_ip',
      'referrer',
      'request_id',
      'deployment_version',
    ];

    const lines = [headers.join(',')];
    for (const r of rows) {
      const cells = [
        r.id,
        formatDhakaCsvTime(r.created_at),
        r.created_at || '',
        r.source,
        r.status_code,
        r.method,
        r.path,
        r.normalized_path,
        r.error_type,
        r.error_message,
        r.resolution_status,
        r.device_type,
        r.is_bot_estimated ? 'true' : 'false',
        r.masked_ip,
        r.referrer || '',
        r.request_id || '',
        r.deployment_version || '',
      ];
      lines.push(cells.map(escapeCsvCell).join(','));
    }

    const csvContent = lines.join('\r\n');
    const dateStamp = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
    const fileName = `vestro-page-logs-${dateStamp}.csv`;

    await logActivity({
      action: 'PAGE_LOGS_EXPORT',
      category: 'system',
      severity: 'info',
      targetType: 'route_error_logs',
      targetId: fileName,
      description: `Admin exported ${rows.length} filtered page/route error log(s) to CSV (${fileName})`,
      afterData: {
        exportedRows: rows.length,
        range: params.range,
        code: params.code,
        source: params.source,
        device: params.device,
        resolution: params.resolution,
        botType: params.botType,
        hasSearchQuery: Boolean(params.q),
      },
      req: request,
    }).catch(() => {});

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('Page logs export error:', error);
    return NextResponse.json({ success: false, error: 'Failed to export CSV' }, { status: 500 });
  }
}

function methodNotAllowed() {
  return NextResponse.json({ error: 'Method not allowed' }, { status: 405 });
}

export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
