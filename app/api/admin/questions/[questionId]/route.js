/**
 * PATCH  /api/admin/questions/[questionId] — answer/reject/reply
 * DELETE /api/admin/questions/[questionId] — permanently delete
 */
import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { Question } from '@/lib/models';
import { serializeQuestion } from '@/lib/reviewHelpers';

export const dynamic = 'force-dynamic';

// ── PATCH ────────────────────────────────────────────────────────────────────
export async function PATCH(request, { params }) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    await connectMongo();
    const { questionId } = params;
    if (!questionId || questionId === 'undefined') {
      return NextResponse.json({ error: 'Invalid question ID' }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const { status, reply, answer, answerer, answered_by } = body;

    const question = await Question.findById(questionId);
    if (!question) {
      return NextResponse.json({ error: 'Question not found' }, { status: 404 });
    }

    if (status) question.status = status;

    const answerBody = String(answer ?? reply?.body ?? '').trim();
    if (answerBody) {
      const answerAuthor = String(answerer || reply?.author || 'Vestro Wear House').trim();
      const authorId = String(answered_by || reply?.authorId || admin.username || 'admin').trim();

      if (!Array.isArray(question.replies)) {
        question.replies = [];
      }

      const existingIdx = question.replies.findIndex((r) => r.role === 'admin');
      if (existingIdx >= 0) {
        question.replies[existingIdx].body = answerBody;
        question.replies[existingIdx].author = answerAuthor;
        question.replies[existingIdx].authorId = authorId;
        question.replies[existingIdx].createdAt = new Date();
      } else {
        question.replies.push({
          body: answerBody,
          author: answerAuthor,
          role: 'admin',
          authorId,
          createdAt: new Date(),
        });
      }

      if (!status) {
        question.status = 'answered';
      }
    }

    await question.save();
    return NextResponse.json({ success: true, question: serializeQuestion(question) });
  } catch (error) {
    console.error('PATCH admin question error:', error);
    return NextResponse.json({ error: 'Failed to update question' }, { status: 500 });
  }
}

// ── DELETE ───────────────────────────────────────────────────────────────────
export async function DELETE(request, { params }) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    await connectMongo();
    const { questionId } = params;
    if (!questionId || questionId === 'undefined') {
      return NextResponse.json({ error: 'Invalid question ID' }, { status: 400 });
    }

    const deleted = await Question.findByIdAndDelete(questionId);
    if (!deleted) {
      return NextResponse.json({ error: 'Question not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE admin question error:', error);
    return NextResponse.json({ error: 'Failed to delete question' }, { status: 500 });
  }
}
