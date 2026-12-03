/**
 * PATCH  /api/admin/reviews/[reviewId] — approve/reject/reply
 * DELETE /api/admin/reviews/[reviewId] — permanently delete from MongoDB & clean Cloudinary media
 */
import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { Review } from '@/lib/models';
import { syncProductRating } from '@/lib/productRating';
import { deleteFromCloudinary } from '@/lib/cloudinary';
import { serializeReview } from '@/lib/reviewHelpers';

export const dynamic = 'force-dynamic';

// ── PATCH ────────────────────────────────────────────────────────────────────
export async function PATCH(request, { params }) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    await connectMongo();
    const { reviewId } = params;
    const body = await request.json().catch(() => ({}));
    const { status, reply, admin_reply } = body;

    const review = await Review.findById(reviewId);
    if (!review) return NextResponse.json({ error: 'Review not found' }, { status: 404 });

    if (status && ['pending', 'approved', 'rejected'].includes(status)) {
      review.status = status;
    }

    const replyBody = typeof reply === 'string'
      ? reply.trim()
      : (reply?.body ? String(reply.body).trim() : (typeof admin_reply === 'string' ? admin_reply.trim() : ''));

    if (replyBody) {
      const existingIdx = review.replies.findIndex((r) => r.role === 'admin');
      if (existingIdx >= 0) {
        review.replies[existingIdx].body = replyBody.slice(0, 2000);
        review.replies[existingIdx].createdAt = new Date();
      } else {
        review.replies.push({
          body: replyBody.slice(0, 2000),
          author: reply?.author || 'Vestro Wear House',
          role: 'admin',
          authorId: reply?.authorId || 'admin',
        });
      }
    }

    await review.save();

    if (status) await syncProductRating(review.productId);

    return NextResponse.json({ success: true, review: serializeReview(review) });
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

    // Clean up attached Cloudinary photos/videos best-effort
    if (Array.isArray(review.media)) {
      await Promise.all(
        review.media
          .filter((m) => m?.publicId)
          .map((m) =>
            deleteFromCloudinary(m.publicId, m.type === 'video' ? 'video' : 'image').catch(() => {})
          )
      );
    }

    await syncProductRating(review.productId);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE admin review error:', error);
    return NextResponse.json({ error: 'Failed to delete review' }, { status: 500 });
  }
}
