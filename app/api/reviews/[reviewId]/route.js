/**
 * PATCH /api/reviews/[reviewId]  — vote helpful, vendor/user reply
 * DELETE /api/reviews/[reviewId] — user delete own review
 */
import { NextResponse } from 'next/server';
import { verifyUserToken, verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { Review } from '@/lib/models';
import { deleteFromCloudinary } from '@/lib/cloudinary';
import { syncProductRating } from '@/lib/productRating';

export const dynamic = 'force-dynamic';

// ── PATCH — vote helpful (signed-in users) or add reply (admin only) ────────
export async function PATCH(request, { params }) {
  try {
    await connectMongo();
    const { reviewId } = params;
    const body = await request.json().catch(() => ({}));
    const { action, reply } = body;

    const review = await Review.findById(reviewId);
    if (!review) {
      return NextResponse.json({ error: 'Review not found' }, { status: 404 });
    }

    // ── action: helpful ──────────────────────────────────────────────────────
    if (action === 'helpful') {
      const tokenData = await verifyUserToken(request).catch(() => null);
      if (!tokenData?.id) {
        return NextResponse.json({ error: 'Please sign in to vote' }, { status: 401 });
      }
      const userId = String(tokenData.id);
      const alreadyVoted = review.helpfulVoters.includes(userId);
      if (alreadyVoted) {
        review.helpfulVoters.pull(userId);
        review.helpfulCount = Math.max(0, review.helpfulCount - 1);
      } else {
        review.helpfulVoters.push(userId);
        review.helpfulCount += 1;
      }
      await review.save();
      return NextResponse.json({ success: true, helpfulCount: review.helpfulCount, voted: !alreadyVoted });
    }

    // ── action: reply (admin only) ───────────────────────────────────────────
    if (action === 'reply') {
      const adminData = await verifyAdminToken(request).catch(() => null);
      if (!adminData) {
        return NextResponse.json({ error: 'Unauthorized. Admin access required.' }, { status: 401 });
      }
      if (!reply?.body || !String(reply.body).trim()) {
        return NextResponse.json({ error: 'reply.body required' }, { status: 400 });
      }
      review.replies.push({
        body: String(reply.body).trim().slice(0, 2000),
        author: reply.author || adminData.name || 'Vestro Wear House',
        role: 'admin',
        authorId: String(adminData.id || ''),
      });
      await review.save();
      return NextResponse.json({ success: true, replies: review.replies });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    console.error('PATCH review error:', error);
    return NextResponse.json({ error: 'Failed to update review' }, { status: 500 });
  }
}

// ── DELETE — owner or admin only ────────────────────────────────────────────
export async function DELETE(request, { params }) {
  try {
    const [tokenData, adminData] = await Promise.all([
      verifyUserToken(request).catch(() => null),
      verifyAdminToken(request).catch(() => null),
    ]);
    if (!tokenData?.id && !adminData) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await connectMongo();
    const { reviewId } = params;

    const review = await Review.findById(reviewId);
    if (!review) return NextResponse.json({ error: 'Review not found' }, { status: 404 });

    if (!adminData && String(review.userId || '') !== String(tokenData.id)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await review.deleteOne();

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
    console.error('DELETE review error:', error);
    return NextResponse.json({ error: 'Failed to delete review' }, { status: 500 });
  }
}
