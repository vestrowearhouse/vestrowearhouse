import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import { queryGroupEvents } from '@/lib/pageQuery';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const groupKey = searchParams.get('groupKey');
    if (!groupKey) {
      return NextResponse.json({ success: false, error: 'Missing groupKey parameter' }, { status: 400 });
    }

    const range = searchParams.get('range') || 'all';
    const from = searchParams.get('from') || '';
    const to = searchParams.get('to') || '';

    const data = await queryGroupEvents(groupKey, { range, from, to });

    return NextResponse.json({
      success: true,
      ...data,
    });
  } catch (error) {
    console.error('Group details API error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to load error group details' },
      { status: 500 }
    );
  }
}
