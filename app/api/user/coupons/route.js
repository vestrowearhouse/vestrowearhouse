import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';

export const dynamic = 'force-dynamic';

// GET /api/user/coupons — Real active coupons eligible for the customer
export async function GET(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = getSupabaseAdmin();
    const userId = String(tokenData.id);

    const [{ data: coupons, error: couponErr }, { data: userOrders }] = await Promise.all([
      supabase
        .from('coupons')
        .select('id, code, discount_type, discount_value, min_order_amount, max_discount_amount, usage_limit, used_count, user_usage_limit, start_date, end_date, status')
        .eq('status', 'active')
        .order('created_at', { ascending: false }),
      supabase
        .from('orders')
        .select('coupon_code, status')
        .eq('user_id', userId)
        .not('coupon_code', 'is', null),
    ]);

    if (couponErr) throw couponErr;

    const userUsageMap = new Map();
    for (const o of userOrders || []) {
      if (!o.coupon_code || String(o.status || '').toLowerCase() === 'cancelled') continue;
      const code = String(o.coupon_code).trim().toUpperCase();
      userUsageMap.set(code, (userUsageMap.get(code) || 0) + 1);
    }

    const now = new Date();
    const activeCoupons = (coupons || [])
      .filter((c) => {
        if (c.start_date && new Date(c.start_date) > now) return false;
        if (c.end_date && new Date(c.end_date) < now) return false;
        if (c.usage_limit !== null && c.used_count >= c.usage_limit) return false;
        return true;
      })
      .map((c) => {
        const cleanCode = String(c.code || '').trim().toUpperCase();
        const usedByUser = userUsageMap.get(cleanCode) || 0;
        const limitPerUser = c.user_usage_limit !== null && c.user_usage_limit !== undefined ? Number(c.user_usage_limit) : null;
        return {
          id: String(c.id),
          code: cleanCode,
          discount_type: c.discount_type || 'percentage',
          discount_value: Number(c.discount_value || 0),
          min_order_amount: Number(c.min_order_amount || 0),
          max_discount_amount: c.max_discount_amount ? Number(c.max_discount_amount) : null,
          end_date: c.end_date || null,
          usedByUser,
          userUsageLimit: limitPerUser,
          isEligible: limitPerUser === null ? true : usedByUser < limitPerUser,
        };
      });

    return NextResponse.json(
      { success: true, coupons: activeCoupons },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (error) {
    console.error('[UserCoupons] GET error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch coupons' }, { status: 500 });
  }
}
