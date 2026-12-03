import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import { getCache, setCache } from '@/lib/api-cache';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code')?.trim().toUpperCase();
    const active = searchParams.get('active');

    if (!code) {
      return NextResponse.json({ error: 'Coupon code is required' }, { status: 400 });
    }

    const tokenData = await verifyUserToken(request).catch(() => null);
    const userId = tokenData?.id ? String(tokenData.id) : '';
    const cacheKey = `coupon:${code}:${active || 'all'}:${userId || 'anon'}`;
    const cached = getCache(cacheKey);
    if (cached) {
      return NextResponse.json(cached);
    }

    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('coupons')
      .select('id, code, discount_type, discount_value, min_order_amount, max_discount_amount, status, start_date, end_date, usage_limit, used_count, user_usage_limit')
      .eq('code', code);

    if (active === 'true') {
      query = query.eq('status', 'active');
    }

    const { data, error } = await query;

    if (error) {
      console.error('Database error fetching coupon:', error);
      return NextResponse.json({ error: 'Failed to fetch coupon' }, { status: 500 });
    }

    let validCoupons = data || [];

    if (active === 'true' && validCoupons.length > 0) {
      const now = new Date();
      const filtered = [];

      for (const c of validCoupons) {
        if (c.start_date && new Date(c.start_date) > now) continue;
        if (c.end_date && new Date(c.end_date) < now) continue;
        if (c.usage_limit !== null && c.usage_limit !== undefined && (c.used_count || 0) >= c.usage_limit) {
          continue;
        }
        if (userId && c.user_usage_limit !== null && c.user_usage_limit !== undefined) {
          const { count: usedByUser } = await supabase
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', userId)
            .eq('coupon_code', code)
            .neq('status', 'cancelled');
          if ((usedByUser || 0) >= Number(c.user_usage_limit)) continue;
        }
        filtered.push(c);
      }

      validCoupons = filtered;
    }

    const responseData = { coupons: validCoupons };
    setCache(cacheKey, responseData, 30);

    return NextResponse.json(responseData);
  } catch (error) {
    console.error('Coupon fetch error:', error);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
