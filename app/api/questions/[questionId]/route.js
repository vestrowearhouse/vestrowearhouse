/**
 * PATCH /api/questions/[questionId]  — add reply, vote helpful
 * DELETE /api/questions/[questionId] — user delete own question
 */
import { NextResponse } from 'next/server';
import { verifyUserToken, verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { Question } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function PATCH(request, { params }) {
  try {
    await connectMongo();
    const { questionId } = params;
    const body = await request.json().catch(() => ({}));
    const { action, reply } = body;

    const question = await Question.findById(questionId);
    if (!question) return NextResponse.json({ error: 'Question not found' }, { status: 404 });

    // ── action: helpful (signed-in users) ────────────────────────────────────
    if (action === 'helpful') {
      const tokenData = await verifyUserToken(request).catch(() => null);
      if (!tokenData?.id) {
        return NextResponse.json({ error: 'Please sign in to vote' }, { status: 401 });
      }
      const userId = String(tokenData.id);
      const alreadyVoted = question.helpfulVoters.includes(userId);
      if (alreadyVoted) {
        question.helpfulVoters.pull(userId);
        question.helpfulCount = Math.max(0, question.helpfulCount - 1);
      } else {
        question.helpfulVoters.push(userId);
        question.helpfulCount += 1;
      }
      await question.save();
      return NextResponse.json({ success: true, helpfulCount: question.helpfulCount, voted: !alreadyVoted });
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
      question.replies.push({
        body: String(reply.body).trim().slice(0, 2000),
        author: reply.author || adminData.name || 'Vestro Wear House',
        role: 'admin',
        authorId: String(adminData.id || ''),
      });
      question.status = 'answered';
      await question.save();
      return NextResponse.json({ success: true, question });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    console.error('PATCH question error:', error);
    return NextResponse.json({ error: 'Failed to update question' }, { status: 500 });
  }
}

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
    const { questionId } = params;

    const question = await Question.findById(questionId);
    if (!question) return NextResponse.json({ error: 'Question not found' }, { status: 404 });

    if (!adminData && String(question.userId || '') !== String(tokenData.id)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await question.deleteOne();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE question error:', error);
    return NextResponse.json({ error: 'Failed to delete question' }, { status: 500 });
  }
}
