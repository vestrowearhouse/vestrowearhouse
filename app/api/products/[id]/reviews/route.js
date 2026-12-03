/**
 * Product-scoped reviews stored in MongoDB (`reviews`) with Cloudinary media (`media[]`).
 *
 * GET  /api/products/[id]/reviews            → approved reviews
 * GET  /api/products/[id]/reviews?status=all → every status (admin only)
 * POST /api/products/[id]/reviews            → submit a review (delivered buyers only)
 */
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken, verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { Review } from '@/lib/models';
import { syncProductRating } from '@/lib/productRating';
import {
  findDeliveredOrderForProduct,
  findExistingUserReview,
  normalizeReviewMedia,
  serializeReview,
} from '@/lib/reviewHelpers';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = ['pending', 'approved', 'rejected'];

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

export async function POST(request, { params }) {
  try {
    const tokenData = await verifyUserToken(request).catch(() => null);
    if (!tokenData?.id) {
      return NextResponse.json(
        { error: 'রিভিউ দিতে অনুগ্রহ করে লগইন করুন।', code: 'UNAUTHENTICATED' },
        { status: 401 }
      );
    }

    const { id } = params;
    const body = await request.json().catch(() => ({}));
    const { customer_name, rating, comment, body: rawBody, media = [], images = [], product_slug, title } = body;

    const cleanName = String(tokenData.name || customer_name || 'Customer').trim().slice(0, 80);
    const cleanComment = String(comment ?? rawBody ?? '').trim().slice(0, 5000);
    const numericRating = Number(rating);

    if (!cleanComment || cleanComment.length < 5) {
      return NextResponse.json({ error: 'কমপক্ষে ৫ অক্ষরের একটি রিভিউ লিখুন।' }, { status: 400 });
    }
    if (!Number.isFinite(numericRating) || numericRating < 1 || numericRating > 5) {
      return NextResponse.json({ error: 'Rating must be between 1 and 5' }, { status: 400 });
    }

    const userId = String(tokenData.id);
    const supabase = getSupabaseAdmin();
    const { purchased, orderId } = await findDeliveredOrderForProduct(
      supabase,
      userId,
      id,
      product_slug
    );

    if (!purchased) {
      return NextResponse.json(
        {
          error: 'শুধুমাত্র যারা এই পণ্যটি কিনেছেন এবং পণ্য ডেলিভারি হয়েছে, তারাই রিভিউ দিতে পারবেন।',
          code: 'NOT_PURCHASED',
        },
        { status: 403 }
      );
    }

    await connectMongo();

    const existing = await findExistingUserReview(userId, id);
    if (existing) {
      return NextResponse.json(
        { error: 'আপনি এই পণ্যে আগেই রিভিউ দিয়েছেন।', code: 'ALREADY_REVIEWED' },
        { status: 409 }
      );
    }

    const normalizedMedia = await normalizeReviewMedia(media, images);

    const created = await Review.create({
      productId: String(id),
      productSlug: String(product_slug || '').trim() || undefined,
      userId,
      userName: cleanName,
      userEmail: tokenData.email || undefined,
      userAvatar: tokenData.avatar || tokenData.photoURL || undefined,
      rating: numericRating,
      title: String(title || '').trim().slice(0, 200) || undefined,
      body: cleanComment,
      media: normalizedMedia,
      verifiedPurchase: true,
      orderId,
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
