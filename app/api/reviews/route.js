/**
 * GET  /api/reviews?productId=xxx&slug=xxx&page=1&limit=10
 * POST /api/reviews — submit a new review in MongoDB (strictly delivered buyers only; photos/videos on Cloudinary)
 */
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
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

// ── GET — public: fetch approved reviews for a product ──────────────────────
export async function GET(request) {
  try {
    await connectMongo();
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get('productId');
    const slug = searchParams.get('slug');
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(50, parseInt(searchParams.get('limit') || '10', 10));
    const sort = searchParams.get('sort') || 'newest';

    if (!productId && !slug) {
      return NextResponse.json({ error: 'productId or slug required' }, { status: 400 });
    }

    const filter = { status: 'approved' };
    if (productId) filter.productId = String(productId);
    if (slug) filter.productSlug = slug;

    const sortMap = {
      newest: { createdAt: -1 },
      oldest: { createdAt: 1 },
      highest: { rating: -1, createdAt: -1 },
      lowest: { rating: 1, createdAt: -1 },
      helpful: { helpfulCount: -1, createdAt: -1 },
    };

    const skip = (page - 1) * limit;
    const [reviews, total] = await Promise.all([
      Review.find(filter)
        .sort(sortMap[sort] || sortMap.newest)
        .skip(skip)
        .limit(limit)
        .select('-userEmail -helpfulVoters')
        .lean(),
      Review.countDocuments(filter),
    ]);

    const stats = await Review.aggregate([
      { $match: { ...filter } },
      {
        $group: {
          _id: null,
          avgRating: { $avg: '$rating' },
          total: { $sum: 1 },
          5: { $sum: { $cond: [{ $eq: ['$rating', 5] }, 1, 0] } },
          4: { $sum: { $cond: [{ $eq: ['$rating', 4] }, 1, 0] } },
          3: { $sum: { $cond: [{ $eq: ['$rating', 3] }, 1, 0] } },
          2: { $sum: { $cond: [{ $eq: ['$rating', 2] }, 1, 0] } },
          1: { $sum: { $cond: [{ $eq: ['$rating', 1] }, 1, 0] } },
        },
      },
    ]);

    return NextResponse.json(
      {
        reviews: reviews.map(serializeReview),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
        stats: stats[0] || { avgRating: 0, total: 0, 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
      },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' } }
    );
  } catch (error) {
    console.error('GET reviews error:', error);
    return NextResponse.json({ error: 'Failed to fetch reviews' }, { status: 500 });
  }
}

// ── POST — submit a new review (delivered purchasers ONLY) ───────────────────
export async function POST(request) {
  try {
    await connectMongo();

    const tokenData = await verifyUserToken(request);
    if (!tokenData?.id) {
      return NextResponse.json(
        { error: 'রিভিউ দিতে অনুগ্রহ করে লগইন করুন।', code: 'UNAUTHENTICATED' },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const {
      productId,
      productSlug,
      shopId,
      rating,
      title,
      body: reviewBody,
      comment,
      media = [],
      images = [],
    } = body;

    const cleanBody = String(reviewBody ?? comment ?? '').trim().slice(0, 5000);
    const numericRating = Number(rating);

    if (!productId || !Number.isFinite(numericRating)) {
      return NextResponse.json({ error: 'productId এবং rating আবশ্যক।' }, { status: 400 });
    }
    if (numericRating < 1 || numericRating > 5) {
      return NextResponse.json({ error: 'Rating অবশ্যই ১–৫ এর মধ্যে হতে হবে।' }, { status: 400 });
    }
    if (!cleanBody || cleanBody.length < 5) {
      return NextResponse.json(
        { error: 'অনুগ্রহ করে কমপক্ষে ৫ অক্ষরের একটি রিভিউ লিখুন।' },
        { status: 400 }
      );
    }

    const userId = String(tokenData.id);
    const userName = String(tokenData.name || tokenData.email?.split('@')[0] || 'Customer').trim().slice(0, 80);
    const userEmail = tokenData.email || null;
    const userAvatar = tokenData.avatar || tokenData.photoURL || null;

    // Strictly verify delivered purchase in Supabase orders
    const supabase = getSupabaseAdmin();
    const { purchased, orderId } = await findDeliveredOrderForProduct(
      supabase,
      userId,
      productId,
      productSlug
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

    // Strictly one review per customer per product
    const existing = await findExistingUserReview(userId, productId);
    if (existing) {
      return NextResponse.json(
        { error: 'আপনি এই পণ্যে আগেই রিভিউ দিয়েছেন।', code: 'ALREADY_REVIEWED' },
        { status: 409 }
      );
    }

    // Ensure all photos/videos reside on Cloudinary
    const normalizedMedia = await normalizeReviewMedia(media, images);

    const review = await Review.create({
      productId: String(productId),
      productSlug: productSlug ? String(productSlug).trim() : undefined,
      shopId: shopId ? String(shopId).trim() : undefined,
      userId,
      userName,
      userEmail,
      userAvatar,
      rating: numericRating,
      title: title ? String(title).trim().slice(0, 200) : undefined,
      body: cleanBody,
      media: normalizedMedia,
      verifiedPurchase: true,
      orderId,
      status: 'pending',
    });

    await syncProductRating(productId);

    return NextResponse.json(
      { success: true, review: serializeReview(review) },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST review error:', error);
    return NextResponse.json({ error: 'রিভিউ জমা দেওয়া সম্ভব হয়নি।' }, { status: 500 });
  }
}
