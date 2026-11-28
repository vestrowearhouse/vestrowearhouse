import { NextResponse } from 'next/server';
import connectMongo from '@/lib/mongodb';
import { RouteRedirect } from '@/lib/models';
import { getCache, setCache } from '@/lib/api-cache';

export const dynamic = 'force-dynamic';

const REDIRECT_CACHE_KEY = 'telemetry:redirects:v1';

export async function GET() {
  try {
    const cached = getCache(REDIRECT_CACHE_KEY);
    if (cached) {
      return NextResponse.json(cached, {
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    await connectMongo();
    const activeDocs = await RouteRedirect.find({ enabled: true })
      .select('source_path destination_path status_code -_id')
      .lean();

    const payload = {
      success: true,
      redirects: activeDocs || [],
    };
    setCache(REDIRECT_CACHE_KEY, payload, 60);

    return NextResponse.json(payload, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json({ success: true, redirects: [] }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
