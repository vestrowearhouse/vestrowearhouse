import { NextResponse } from 'next/server';
import connectMongo from '@/lib/mongodb';
import {
  findSessionByToken,
  ensureSessionByToken,
  loadRecentMessages,
  appendMessage,
  serializeMessage,
  touchSession,
} from '@/lib/chat';

export const dynamic = 'force-dynamic';

/**
 * GET /api/chat/session?sessionId=<session token>
 *   → { messages: [{ role, content, created_at }], status }
 *
 * Used by the storefront widget on load and while polling in human mode, and
 * by the admin dashboard to read a conversation.
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionToken = searchParams.get('sessionId');

    if (!sessionToken) {
      return NextResponse.json({ error: 'Session ID is required' }, { status: 400 });
    }

    await connectMongo();

    const session = await findSessionByToken(sessionToken);
    if (!session) {
      return NextResponse.json({ messages: [], status: 'ai' });
    }

    const messages = await loadRecentMessages(session._id);

    return NextResponse.json(
      {
        messages: messages.map(serializeMessage),
        status: session.status || 'ai',
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('Error fetching chat history:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * POST /api/chat/session
 *   { sessionId: <token>, action: 'talk_to_human' | 'resolve' }
 */
export async function POST(request) {
  try {
    const { sessionId, action } = await request.json().catch(() => ({}));

    if (!sessionId) {
      return NextResponse.json({ error: 'Session ID is required' }, { status: 400 });
    }

    await connectMongo();

    if (action === 'talk_to_human') {
      // Create the session if the visitor asks for an agent before typing
      // anything — previously that request simply failed.
      const session = await ensureSessionByToken(sessionId);
      if (!session) {
        return NextResponse.json({ error: 'Failed to update session' }, { status: 500 });
      }

      const updated = await touchSession(session, { status: 'human' });
      await appendMessage(
        updated || session,
        'admin',
        '[System] Customer requested live agent support.'
      );

      return NextResponse.json({
        success: true,
        status: 'human',
        message: 'Successfully requested live support.',
      });
    }

    if (action === 'resolve') {
      const session = await ensureSessionByToken(sessionId);
      if (!session) {
        // Nothing to resolve — treat as success so the admin UI stays in sync.
        return NextResponse.json({
          success: true,
          status: 'closed',
          message: 'Conversation resolved.',
        });
      }

      const updated = await touchSession(session, { status: 'closed' });
      await appendMessage(
        updated || session,
        'admin',
        '[System] Conversation resolved by support agent.'
      );

      return NextResponse.json({
        success: true,
        status: 'closed',
        message: 'Successfully resolved and closed support session.',
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('Error updating chat session:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
