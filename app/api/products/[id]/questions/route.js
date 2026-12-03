/**
 * Product Q&A for the product page.
 *
 * Questions live in MongoDB (`questions`) — the same collection the admin
 * moderation screen and /api/questions use. Nothing is written to Postgres,
 * so the Supabase database stays small.
 *
 * GET  /api/products/[id]/questions            → pending + answered
 * GET  /api/products/[id]/questions?status=all → every status (admin)
 * POST /api/products/[id]/questions            → ask a question
 */
import { NextResponse } from 'next/server';
import { verifyUserToken, verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { Question } from '@/lib/models';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = ['pending', 'answered', 'rejected'];

/** Shape the product page expects (snake_case + `id`). */
function serializeQuestion(doc) {
  const replies = Array.isArray(doc.replies) ? doc.replies : [];
  const answerReply =
    replies.find((r) => r.role === 'admin') ||
    replies.find((r) => r.role === 'vendor') ||
    replies[replies.length - 1] ||
    null;

  return {
    id: String(doc._id),
    product_id: doc.productId,
    product_slug: doc.productSlug || '',
    user_id: doc.userId || null,
    question: doc.question || '',
    asker_name: doc.userName || 'Anonymous',
    answer: answerReply ? answerReply.body || answerReply.message || answerReply.text || null : null,
    answerer: answerReply ? answerReply.author || answerReply.role || null : null,
    answered_by: answerReply ? answerReply.authorId || answerReply.role || null : null,
    status: doc.status || 'pending',
    created_at: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    answered_at: answerReply?.createdAt ? new Date(answerReply.createdAt).toISOString() : null,
  };
}

// ── GET /api/products/[id]/questions ────────────────────────────────────────
export async function GET(request, { params }) {
  try {
    const { id } = params;
    if (!id) return NextResponse.json({ questions: [] });

    const { searchParams } = new URL(request.url);
    const status = (searchParams.get('status') || '').toLowerCase();

    await connectMongo();

    const filter = { productId: String(id) };
    if (status === 'all') {
      const admin = await verifyAdminToken(request).catch(() => null);
      if (!admin) {
        filter.status = { $in: ['pending', 'answered'] };
      }
    } else if (VALID_STATUSES.includes(status)) {
      filter.status = status;
    } else {
      filter.status = { $in: ['pending', 'answered'] }; // hide rejected from the storefront
    }

    const docs = await Question.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .select('-userEmail -helpfulVoters')
      .lean();

    return NextResponse.json(
      { questions: docs.map(serializeQuestion) },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('GET questions error:', error);
    return NextResponse.json({ questions: [] });
  }
}

// ── POST /api/products/[id]/questions ───────────────────────────────────────
export async function POST(request, { params }) {
  try {
    const { id } = params;
    const body = await request.json().catch(() => ({}));
    const { question, asker_name, user_id, product_slug } = body;

    const cleanQuestion = String(question || '').trim().slice(0, 2000);
    if (!cleanQuestion) {
      return NextResponse.json({ error: 'Question text is required' }, { status: 400 });
    }

    await connectMongo();

    // Prefer the signed-in identity; fall back to the form-supplied name.
    const tokenData = await verifyUserToken(request).catch(() => null);
    const userId = tokenData?.id ? String(tokenData.id) : user_id ? String(user_id) : '';
    const userName =
      tokenData?.name || String(asker_name || '').trim().slice(0, 80) || 'Anonymous';

    const created = await Question.create({
      productId: String(id),
      productSlug: String(product_slug || '').trim() || undefined,
      userId: userId || undefined,
      userName,
      userEmail: tokenData?.email || undefined,
      question: cleanQuestion,
      status: 'pending',
    });

    return NextResponse.json(
      { success: true, question: serializeQuestion(created) },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST question error:', error);
    return NextResponse.json({ error: 'Failed to save question' }, { status: 500 });
  }
}
