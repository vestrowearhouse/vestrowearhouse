import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import { logActivity } from '@/lib/logger';
import { adminSupabase } from '@/lib/dbExplorer';
import { clearCacheByPrefix } from '@/lib/api-cache';

export const dynamic = 'force-dynamic';

const supabase = adminSupabase;



export async function GET(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json(
        { error: 'Not authenticated' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const limit = parseInt(searchParams.get('limit')) || 100;
    const offset = parseInt(searchParams.get('offset')) || 0;

    const { data, error, count } = await supabase
      .from('coupons')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      return NextResponse.json({
        coupons: [],
        total: 0
      });
    }

    return NextResponse.json({
      coupons: data || [],
      total: count || 0
    });
  } catch (error) {
    console.error('Coupons error:', error);
    return NextResponse.json(
      { error: 'Fetch error' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json(
        { error: 'Not authenticated' },
        { status: 401 }
      );
    }

    const body = await request.json();

    const { data, error } = await supabase
      .from('coupons')
      .insert([body])
      .select()
      .single();

    if (error) throw error;

    clearCacheByPrefix('coupon:');

    await logActivity({
      action: 'COUPON_CREATE',
      resource: 'coupons',
      resourceId: String(data?.id || body.code),
      description: `Created coupon code "${body.code}"`,
      details: {
        code: body.code,
        discount_type: body.discount_type,
        discount_value: body.discount_value,
      },
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, data: data || body });
  } catch (error) {
    console.error('Coupon creation error:', error);
    return NextResponse.json(
      { error: 'Failed to create coupon' },
      { status: 500 }
    );
  }
}