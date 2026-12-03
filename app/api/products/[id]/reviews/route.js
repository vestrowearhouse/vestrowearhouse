/**
 * Reviews for a product page.
 *
 * Reviews are stored in MongoDB (`reviews`) — the same collection the profile
 * page, the admin moderation screen and /api/reviews use. Postgres only keeps
 * the derived `products.rating` / `products.review_count` numbers.
 *
 * GET  /api/products/[id]/reviews            → approved reviews
 * GET  /api/products/[id]/reviews?status=all → every status (admin)
 * POST /api/products/[id]/reviews            → submit a review
 */
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { verifyUserToken, verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { Review } from '@/lib/models';
import { syncProductRating } from '@/lib/productRating';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = ['pending', 'approved', 'rejected'];

const getSupabase = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Missing Supabase env vars');
  return createClient(url, key);
};

/** Shape the product page expects (snake_case + `id`). */
function serializeReview(doc) {
  const replies = Array.isArray(doc.replies) ? doc.replies : [];
  const lastReply = replies.length ? replies[replies.length - 1] : null;

  const media = Array.isArray(doc.media) ? doc.media : [];
  const images = media
    .map((item) => (typeof item === 'string' ? item : item?.url))
    .filter(Boolean);

  return {
    id: String(doc._id),
    product_id: doc.productId,
    product_slug: doc.productSlug || '',
    user_id: doc.userId || null,
    customer_name: doc.userName || 'Customer',
    rating: Number(doc.rating || 0),
    title: doc.title || '',
    comment: doc.body || '',
    images,
    verified_purchase: Boolean(doc.verifiedPurchase),
    admin_reply: lastReply ? lastReply.body || lastReply.message || lastReply.text || null : null,
    status: doc.status || 'pending',
    helpful_count: Number(doc.helpfulCount || 0),
    created_at: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
  };
}

async function hasPurchasedProduct(userId, productId) {
  if (!userId || !productId) return false;
  try {
    const supabase = getSupabase();
    const { data: orders, error } = await supabase
      .from('orders')
      .select('id, items')
      .eq('user_id', String(userId))
      .eq('status', 'delivered');

    if (error || !orders?.length) return false;

    return orders.some((order) => {
      const items = Array.isArray(order.items) ? order.items : [];
      return items.some((item) => {
        const itemId = item.productId || item.product_id || item.id || item._id;
        return String(itemId) === String(productId);
      });
    });
  } catch {
    return false;
  }
}

// ── GET /api/products/[id]/reviews ──────────────────────────────────────────
export async function GET(request, { params }) {
  try {
    const { id } = params;
    const { searchParams } = new URL(request.url);
    const status = (searchParams.get('status') || 'approved').toLowerCase();

    if (!id) return NextResponse.json({ reviews: [] });

    await connectMongo();

    const filter = { productId: String(id) };
    if (status === 'all') {
      const admin = await verifyAdminToken(request).catch(() => null);
      filter.status = admin ? { $in: ['pending', 'approved', 'rejected'] } : 'approved';
    } else {
      filter.status = VALID_STATUSES.includes(status) ? status : 'approved';
    }

    const docs = await Review.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .select('-userEmail -helpfulVoters')
      .lean();

    return NextResponse.json(
      { reviews: docs.map(serializeReview) },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('GET reviews error:', error);
    return NextResponse.json({ reviews: [] });
  }
}

// ── POST /api/products/[id]/reviews (Delivered buyers only) ─────────────────
export async function POST(request, { params }) {
  try {
    const tokenData = await verifyUserToken(request).catch(() => null);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json(
        { error: 'Please sign in to submit a product review.' },
        { status: 401 }
      );
    }

    const { id } = params;
    const body = await request.json().catch(() => ({}));
    const { customer_name, rating, comment, images, product_slug, title } = body;

    const cleanName = String(tokenData.name || customer_name || 'Customer').trim().slice(0, 80);
    const cleanComment = String(comment || '').trim().slice(0, 5000);
    const numericRating = Number(rating);

    if (!cleanComment || cleanComment.length < 5) {
      return NextResponse.json({ error: 'Please share at least a brief review comment.' }, { status: 400 });
    }
    if (!Number.isFinite(numericRating) || numericRating < 1 || numericRating > 5) {
      return NextResponse.json({ error: 'Rating must be between 1 and 5' }, { status: 400 });
    }

    const userId = String(tokenData.id);
    const verifiedPurchase = await hasPurchasedProduct(userId, id);
    if (!verifiedPurchase) {
      return NextResponse.json(
        { error: 'Only customers who received a delivered order containing this item can write a review.' },
        { status: 403 }
      );
    }

    await connectMongo();

    // Strictly one review per customer per product
    const existing = await Review.findOne({ productId: String(id), userId }).lean();
    if (existing) {
      return NextResponse.json(
        { error: 'You have already reviewed this product.' },
        { status: 409 }
      );
    }

    const created = await Review.create({
      productId: String(id),
      productSlug: String(product_slug || '').trim() || undefined,
      userId,
      userName: cleanName,
      userEmail: tokenData.email || undefined,
      rating: numericRating,
      title: String(title || '').trim().slice(0, 200) || undefined,
      body: cleanComment,
      media: Array.isArray(images)
        ? images.map((url) => ({ url: String(url), type: 'image' })).filter((m) => m.url)
        : [],
      verifiedPurchase: true,
      status: 'pending',
    });

    await syncProductRating(id);

    return NextResponse.json(
      { success: true, review: serializeReview(created) },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST review error:', error);
    return NextResponse.json({ error: 'Failed to save review' }, { status: 500 });
  }
}
