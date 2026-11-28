import { NextResponse } from 'next/server';
import { logActivity } from '@/lib/logger';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  await logActivity({
    action: 'DB_QUERY_BLOCKED',
    category: 'database',
    severity: 'warning',
    status: 'failed',
    targetType: 'sql_console',
    description: 'Blocked GET request to permanently disabled SQL console',
    req: request,
  }).catch(() => {});

  return NextResponse.json(
    { 
      success: false, 
      error: 'SQL Console and raw SQL query execution have been permanently disabled for security reasons.' 
    },
    { status: 410 }
  );
}

export async function POST(request) {
  await logActivity({
    action: 'DB_QUERY_BLOCKED',
    category: 'database',
    severity: 'warning',
    status: 'failed',
    targetType: 'sql_console',
    description: 'Blocked POST attempt to execute raw SQL query',
    req: request,
  }).catch(() => {});

  return NextResponse.json(
    { 
      success: false, 
      error: 'SQL Console and raw SQL query execution have been permanently disabled for security reasons.' 
    },
    { status: 410 }
  );
}