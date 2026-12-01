import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { Review } from '@/lib/models';
import { resolveOrderItemMeta } from '@/lib/bangladeshLocations';

export const dynamic = 'force-dynamic';

// GET /api/user/reviews — Eligible delivered purchased items to review + user's submitted reviews
export async function GET(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const userId = String(tokenData.id);
    const supabase = getSupabaseAdmin();
    await connectMongo();

    const [{ data: orders, error: ordersErr }, existingReviews] = await Promise.all([
      supabase
        .from('orders')
        .select('id, order_number, items, status, created_at, updated_at')
        .eq('user_id', userId)
        .eq('status', 'delivered')
        .order('created_at', { ascending: false }),
      Review.find({ userId }).sort({ createdAt: -1 }).lean(),
    ]);

    if (ordersErr) throw ordersErr;

    const reviewedProductIds = new Set(existingReviews.map((r) => String(r.productId)));
    const pendingItems = [];
    const seenPendingProductIds = new Set();

    // Collect eligible product IDs from delivered orders that are not reviewed yet
    for (const order of orders || []) {
      const items = Array.isArray(order.items) ? order.items : [];
      for (const item of items) {
        const prodId = String(item.productId || item.product_id || item.id || item._id || '').trim();
        if (!prodId || reviewedProductIds.has(prodId) || seenPendingProductIds.has(prodId)) continue;
        seenPendingProductIds.add(prodId);

        const meta = resolveOrderItemMeta(item);
        pendingItems.push({
          orderId: String(order.id),
          orderNumber: order.order_number || String(order.id).slice(0, 8).toUpperCase(),
          deliveredAt: order.updated_at || order.created_at,
          productId: prodId,
          productSlug: item.slug || item.product?.slug || '',
          name: meta.name,
          image: meta.image,
          size: meta.size,
          color: meta.color,
        });
      }
    }

    // Enrich product slugs & images for submitted reviews + pending items
    const allProductIds = Array.from(
      new Set([
        ...pendingItems.map((i) => i.productId),
        ...existingReviews.map((r) => String(r.productId)),
      ].filter(Boolean))
    );

    const productMap = new Map();
    if (allProductIds.length > 0) {
      const { data: prodRows } = await supabase
        .from('products')
        .select('id, name, slug, featuredImage, images')
        .in('id', allProductIds);
      for (const p of prodRows || []) {
        productMap.set(String(p.id), p);
      }
    }

    const enrichedPending = pendingItems.map((item) => {
      const p = productMap.get(item.productId);
      const pImg = p?.featuredImage || (Array.isArray(p?.images) ? p.images[0] : null);
      return {
        ...item,
        productSlug: item.productSlug || p?.slug || '',
        image: item.image && item.image !== '/placeholder.png' ? item.image : pImg || '/placeholder.png',
      };
    });

    const submittedReviews = existingReviews.map((r) => {
      const p = productMap.get(String(r.productId));
      const pImg = p?.featuredImage || (Array.isArray(p?.images) ? p.images[0] : null);
      return {
        id: String(r._id),
        productId: String(r.productId),
        productSlug: r.productSlug || p?.slug || '',
        productName: p?.name || 'Product',
        productImage: pImg || '/placeholder.png',
        rating: r.rating,
        title: r.title || '',
        body: r.body || '',
        status: r.status || 'pending',
        verifiedPurchase: Boolean(r.verifiedPurchase),
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : null,
      };
    });

    return NextResponse.json(
      {
        success: true,
        pendingItems: enrichedPending,
        submittedReviews,
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (error) {
    console.error('[UserReviews] GET error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load reviews' }, { status: 500 });
  }
}
