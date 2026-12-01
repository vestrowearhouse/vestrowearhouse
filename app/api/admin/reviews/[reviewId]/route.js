/**
 * PATCH  /api/admin/reviews/[reviewId] — approve/reject/reply
 * DELETE /api/admin/reviews/[reviewId] — permanently delete
 */
import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { Review } from '@/lib/models';
import { syncProductRating } from '@/lib/productRating';

export const dynamic = 'force-dynamic';


// ── PATCH ────────────────────────────────────────────────────────────────────
export async function PATCH(request, { params }) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    await connectMongo();
    const { reviewId } = params;
    const body = await request.json();
    const { status, reply } = body;

    const review = await Review.findById(reviewId);
    if (!review) return NextResponse.json({ error: 'Review not found' }, { status: 404 });

    if (status) review.status = status;

    if (reply?.body) {
      // Replace existing admin reply or add new one
      const existingIdx = review.replies.findIndex(r => r.role === 'admin');
      if (existingIdx >= 0) {
        review.replies[existingIdx].body = reply.body;
        review.replies[existingIdx].createdAt = new Date();
      } else {
        review.replies.push({
          body: reply.body,
          author: reply.author || 'StellarMart Admin',
          role: 'admin',
          authorId: reply.authorId || 'admin',
        });
      }
    }

    await review.save();

    // Sync rating to Supabase products table
    if (status) await syncProductRating(review.productId);

    return NextResponse.json({ success: true, review });
  } catch (error) {
    console.error('PATCH admin review error:', error);
    return NextResponse.json({ error: 'Failed to update review' }, { status: 500 });
  }
}

// ── DELETE ───────────────────────────────────────────────────────────────────
export async function DELETE(request, { params }) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    await connectMongo();
    const { reviewId } = params;

    const review = await Review.findByIdAndDelete(reviewId);
    if (!review) return NextResponse.json({ error: 'Review not found' }, { status: 404 });

    // Sync rating after deletion
    await syncProductRating(review.productId);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE admin review error:', error);
    return NextResponse.json({ error: 'Failed to delete review' }, { status: 500 });
  }
}
