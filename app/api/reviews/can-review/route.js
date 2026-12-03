/**
 * GET /api/reviews/can-review?productId=xxx&productSlug=yyy
 *
 * Strictly verifies:
 * 1. User is authenticated
 * 2. User has not already reviewed this product in MongoDB
 * 3. User has at least one DELIVERED order in Supabase containing this product
 */
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import {
  findDeliveredOrderForProduct,
  findExistingUserReview,
} from '@/lib/reviewHelpers';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get('productId');
    const productSlug = searchParams.get('productSlug') || '';

    if (!productId) {
      return NextResponse.json(
        { canReview: false, reason: 'MISSING_PRODUCT_ID' },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const tokenData = await verifyUserToken(request);
    if (!tokenData?.id) {
      return NextResponse.json(
        { canReview: false, reason: 'NOT_LOGGED_IN' },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const userId = String(tokenData.id);
    await connectMongo();

    const existing = await findExistingUserReview(userId, productId);
    if (existing) {
      return NextResponse.json(
        {
          canReview: false,
          reason: 'ALREADY_REVIEWED',
          existingReview: {
            id: String(existing._id),
            rating: existing.rating,
            status: existing.status,
          },
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const supabase = getSupabaseAdmin();
    const { purchased, orderId } = await findDeliveredOrderForProduct(
      supabase,
      userId,
      productId,
      productSlug
    );

    if (!purchased) {
      return NextResponse.json(
        { canReview: false, reason: 'NOT_PURCHASED' },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      { canReview: true, orderId },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('can-review check error:', error);
    return NextResponse.json(
      { canReview: false, reason: 'ERROR' },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
