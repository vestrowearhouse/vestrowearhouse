import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { ChatSession } from '@/lib/models';
import { appendMessage, touchSession, serializeMessage } from '@/lib/chat';

export const dynamic = 'force-dynamic';

const OBJECT_ID_RE = /^[0-9a-f]{24}$/i;

/**
 * POST /api/admin/chat/messages
 *   { sessionId: <mongo session id>, content }
 *
 * Support agents reply here. Messages and sessions live in MongoDB, so no
 * Postgres rows are created per reply.
 */
export async function POST(request) {
  if (!(await verifyAdminToken(request))) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  try {
    const { sessionId, content } = await request.json().catch(() => ({}));

    if (!OBJECT_ID_RE.test(String(sessionId || ''))) {
      return NextResponse.json({ error: 'Invalid session ID' }, { status: 400 });
    }

    const text = String(content || '').trim();
    if (!text) {
      return NextResponse.json({ error: 'Message content is required' }, { status: 400 });
    }

    await connectMongo();

    const session = await ChatSession.findById(sessionId);
    if (!session) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    const created = await appendMessage(session, 'admin', text);
    // An agent reply keeps the conversation (and its 24h TTL) alive.
    await touchSession(session);

    return NextResponse.json({
      success: true,
      message: created ? serializeMessage(created) : null,
    });
  } catch (err) {
    console.error('Admin reply send error:', err);
    return NextResponse.json({ error: 'Failed to send message' }, { status: 500 });
  }
}
