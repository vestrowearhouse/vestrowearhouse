import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import { logActivity, maskName } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const getSupabaseClient = () => {
  return getSupabaseAdmin();
};

const PROCESSING_STATUSES = new Set(['pending', 'confirmed', 'processing', 'shipped']);

export async function POST(req) {
  try {
    // Support both authenticated users and guest checkout
    const tokenData = await verifyUserToken(req);
    const userId = tokenData?.id || null;

    const supabase = getSupabaseClient();
    const body = await req.json();
    const { items, shipping, payment, amounts, couponCode } = body;

    // Generate a unique Order Number (E.g. ORD-489123)
    const orderNumber = 'ORD-' + Math.floor(100000 + Math.random() * 900000);

    let discountAmount = 0;
    let verifiedTotal = (amounts?.subtotal || 0) + (amounts?.shipping || 0) + (amounts?.tax || 0);

    // Secure backend validation of coupon code
    if (couponCode && couponCode.trim()) {
      const cleanCode = couponCode.trim().toUpperCase();
      const { data: coupon, error: couponError } = await supabase
        .from('coupons')
        .select('*')
        .eq('code', cleanCode)
        .single();

      if (couponError || !coupon) {
        return NextResponse.json({ error: 'Invalid coupon code' }, { status: 400 });
      }

      const now = new Date();
      if (coupon.status !== 'active') {
        return NextResponse.json({ error: 'Coupon is not active' }, { status: 400 });
      }
      if (coupon.start_date && new Date(coupon.start_date) > now) {
        return NextResponse.json({ error: 'Coupon activation date has not reached yet' }, { status: 400 });
      }
      if (coupon.end_date && new Date(coupon.end_date) < now) {
        return NextResponse.json({ error: 'Coupon has expired' }, { status: 400 });
      }
      if (coupon.usage_limit !== null && coupon.used_count >= coupon.usage_limit) {
        return NextResponse.json({ error: 'Coupon usage limit has been reached' }, { status: 400 });
      }
      if ((amounts?.subtotal || 0) < (coupon.min_order_amount || 0)) {
        return NextResponse.json({ error: `Minimum order amount not met (min: ৳${coupon.min_order_amount})` }, { status: 400 });
      }

      if (coupon.discount_type === 'percentage') {
        discountAmount = Math.round((amounts?.subtotal || 0) * (coupon.discount_value / 100));
      } else {
        discountAmount = Number(coupon.discount_value);
      }

      if (coupon.max_discount_amount && discountAmount > coupon.max_discount_amount) {
        discountAmount = Number(coupon.max_discount_amount);
      }
      if (discountAmount > (amounts?.subtotal || 0)) {
        discountAmount = amounts?.subtotal || 0;
      }

      verifiedTotal = verifiedTotal - discountAmount;

      const { error: updateCouponError } = await supabase
        .from('coupons')
        .update({ used_count: (coupon.used_count || 0) + 1 })
        .eq('id', coupon.id);

      if (updateCouponError) {
        console.error('[Orders] Failed to update coupon usage count:', updateCouponError.message);
      }
    }

    const { data, error } = await supabase
      .from('orders')
      .insert([
        {
          user_id: userId,
          order_number: orderNumber,
          items: items,
          shipping_address: { ...shipping, transactionId: payment?.transactionId },
          payment_method: payment?.method || 'cod',
          payment_status: payment?.status || 'unpaid',
          subtotal: amounts?.subtotal || 0,
          shipping_cost: amounts?.shipping || 0,
          tax: amounts?.tax || 0,
          total: Math.round(verifiedTotal),
          status: 'pending',
          coupon_code: couponCode?.trim()?.toUpperCase() || null,
          discount: discountAmount,
        },
      ])
      .select()
      .single();

    if (error) throw error;

    // Update real sold_count & inventory for purchased products
    if (Array.isArray(items) && items.length > 0) {
      for (const it of items) {
        const prodId = it.productId || it.product || it.id || it._id;
        const qty = Math.max(1, Number(it.quantity || it.qty || 1));
        try {
          if (prodId) {
            const { data: p } = await supabase
              .from('products')
              .select('id, sold_count, stockQuantity, stock')
              .eq('id', prodId)
              .maybeSingle();

            if (p) {
              const newSold = (Number(p.sold_count) || 0) + qty;
              const updatePayload = { sold_count: newSold };
              if (p.stockQuantity !== null && p.stockQuantity !== undefined) {
                updatePayload.stockQuantity = Math.max(0, Number(p.stockQuantity) - qty);
              }
              if (p.stock !== null && p.stock !== undefined) {
                updatePayload.stock = Math.max(0, Number(p.stock) - qty);
              }
              await supabase.from('products').update(updatePayload).eq('id', p.id);
              continue;
            }
          }
          if (it.name) {
            const { data: pByName } = await supabase
              .from('products')
              .select('id, sold_count, stockQuantity, stock')
              .ilike('name', it.name.trim())
              .limit(1)
              .maybeSingle();

            if (pByName) {
              const newSold = (Number(pByName.sold_count) || 0) + qty;
              const updatePayload = { sold_count: newSold };
              if (pByName.stockQuantity !== null && pByName.stockQuantity !== undefined) {
                updatePayload.stockQuantity = Math.max(0, Number(pByName.stockQuantity) - qty);
              }
              if (pByName.stock !== null && pByName.stock !== undefined) {
                updatePayload.stock = Math.max(0, Number(pByName.stock) - qty);
              }
              await supabase.from('products').update(updatePayload).eq('id', pByName.id);
            }
          }
        } catch (soldErr) {
          console.error('[Orders] Failed to increment sold_count for item:', it.name, soldErr);
        }
      }
    }

    const newOrder = { ...data, _id: data.id, orderNumber: data.order_number };

    await logActivity({
      action: 'ORDER_CREATE',
      category: 'orders',
      targetType: 'order',
      targetId: String(data.id),
      actorId: userId || 'guest',
      actorName: userId
        ? shipping?.fullName
          ? maskName(shipping.fullName)
          : `Customer #${String(userId).slice(0, 8)}`
        : 'Guest Customer',
      actorRole: userId ? 'customer' : 'guest',
      description: `Order ${data.order_number} placed (৳${data.total}, ${(data.payment_method || 'cod').toUpperCase()})`,
      afterData: data,
      details: {
        order_number: data.order_number,
        total: data.total,
        status: data.status,
        payment_method: data.payment_method,
        item_count: Array.isArray(items) ? items.length : 0,
      },
      req,
    }).catch(() => {});

    return NextResponse.json({ success: true, order: newOrder }, { status: 201 });
  } catch (error) {
    console.error('[Orders] Order placement error:', error);
    return NextResponse.json({ error: 'Failed to place order. Please try again.' }, { status: 500 });
  }
}

export async function GET(req) {
  try {
    const tokenData = await verifyUserToken(req);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const searchQ = String(searchParams.get('q') || '').trim().toLowerCase();
    const statusFilter = String(searchParams.get('status') || 'all').trim().toLowerCase();
    const pageParam = searchParams.get('page');
    const limitParam = searchParams.get('limit');

    const supabase = getSupabaseClient();
    const userId = tokenData.id;

    // Fetch orders strictly belonging to authenticated user
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    const allOrders = (data || []).map((order) => ({
      ...order,
      _id: order.id,
      orderNumber: order.order_number,
      createdAt: order.created_at,
      amounts: {
        subtotal: order.subtotal,
        shipping: order.shipping_cost,
        tax: order.tax,
        total: order.total,
      },
    }));

    // Compute real stats across all of user's orders
    const stats = allOrders.reduce(
      (acc, order) => {
        const st = String(order.status || 'pending').toLowerCase();
        acc.total += 1;
        if (st === 'delivered') acc.delivered += 1;
        else if (st === 'cancelled') acc.cancelled += 1;
        else if (PROCESSING_STATUSES.has(st)) acc.processing += 1;
        return acc;
      },
      { total: 0, processing: 0, delivered: 0, cancelled: 0 }
    );

    // Filter by status & search query
    let filtered = allOrders;
    if (statusFilter && statusFilter !== 'all') {
      filtered = filtered.filter((order) => {
        const st = String(order.status || 'pending').toLowerCase();
        if (statusFilter === 'processing') return PROCESSING_STATUSES.has(st);
        return st === statusFilter;
      });
    }

    if (searchQ) {
      filtered = filtered.filter((order) => {
        const numMatch = String(order.orderNumber || order.id || '').toLowerCase().includes(searchQ);
        const itemMatch =
          Array.isArray(order.items) &&
          order.items.some((it) => String(it?.name || it?.title || it?.product?.name || '').toLowerCase().includes(searchQ));
        return numMatch || itemMatch;
      });
    }

    // Optional pagination when page param is specified
    if (pageParam !== null) {
      const page = Math.max(1, parseInt(pageParam, 10) || 1);
      const limit = Math.min(25, Math.max(1, parseInt(limitParam || '5', 10) || 5));
      const totalFiltered = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalFiltered / limit));
      const safePage = Math.min(page, totalPages);
      const start = (safePage - 1) * limit;
      const pagedOrders = filtered.slice(start, start + limit);

      return NextResponse.json(
        {
          success: true,
          orders: pagedOrders,
          stats,
          pagination: {
            page: safePage,
            limit,
            total: totalFiltered,
            totalPages,
          },
        },
        { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
      );
    }

    return NextResponse.json(
      {
        success: true,
        orders: filtered,
        stats,
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (error) {
    console.error('[Orders] Fetch orders error:', error);
    return NextResponse.json({ error: 'Failed to fetch orders' }, { status: 500 });
  }
}
