import { NextResponse } from 'next/server';
import { processDueScheduledPurges } from '@/lib/cacheManager';

export const dynamic = 'force-dynamic';

async function handleCron(request) {
  const authHeader = request.headers.get('authorization');
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const outcome = await processDueScheduledPurges({ request, trigger: 'cron' });
  return NextResponse.json({
    success: true,
    ...outcome,
    timestamp: new Date().toISOString(),
  });
}

export async function GET(request) {
  return handleCron(request);
}

export async function POST(request) {
  return handleCron(request);
}
