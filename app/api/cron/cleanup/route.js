import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

/**
 * Daily housekeeping — keeps the Postgres database deliberately small.
 *
 *   1. chat_sessions  : removed 24h after the last message (cascade removes messages)
 *   2. page_views     : removed after PAGE_VIEW_RETENTION_DAYS (default 60)
 *
 * Every step is isolated: a missing table or a single failure never stops the
 * other cleanups, and never returns a scary 500 to the cron runner.
 */
const PAGE_VIEW_RETENTION_DAYS = Number(process.env.PAGE_VIEW_RETENTION_DAYS || 60);

function daysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

export async function GET(request) {
  const authHeader = request.headers.get('authorization');
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return NextResponse.json({ error: 'Supabase credentials missing' }, { status: 500 });
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const steps = [];

  // 1. Stale chat sessions (chat_messages cascade with them)
  try {
    const { error } = await supabase
      .from('chat_sessions')
      .delete()
      .lt('updated_at', daysAgo(1));

    steps.push(
      error
        ? { name: 'chat_sessions', ok: false, error: error.message }
        : { name: 'chat_sessions', ok: true, olderThanDays: 1 }
    );
  } catch (error) {
    steps.push({ name: 'chat_sessions', ok: false, error: error?.message || 'failed' });
  }

  // 2. Page-view retention — this is the only table that grows with traffic
  try {
    const cutoff = daysAgo(PAGE_VIEW_RETENTION_DAYS);
    const { error } = await supabase
      .from('page_views')
      .delete()
      .lt('created_at', cutoff);

    steps.push(
      error
        ? { name: 'page_views', ok: false, error: error.message }
        : { name: 'page_views', ok: true, olderThanDays: PAGE_VIEW_RETENTION_DAYS }
    );
  } catch (error) {
    steps.push({ name: 'page_views', ok: false, error: error?.message || 'failed' });
  }

  const failed = steps.filter((step) => !step.ok);

  return NextResponse.json(
    {
      success: failed.length === 0,
      message:
        failed.length === 0
          ? 'Housekeeping finished.'
          : `${failed.length} cleanup step(s) reported an error.`,
      steps,
      timestamp: new Date().toISOString(),
    },
    { status: failed.length === 0 ? 200 : 207 }
  );
}
