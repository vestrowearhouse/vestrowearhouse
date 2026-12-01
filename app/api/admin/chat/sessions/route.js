import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import { getSupabaseAdmin } from '@/lib/supabase';
import connectMongo from '@/lib/mongodb';
import { ChatSession, ChatMessage } from '@/lib/models';
import { serializeSession } from '@/lib/chat';

export const dynamic = 'force-dynamic';

const MAX_SESSIONS = 200;

/**
 * GET /api/admin/chat/sessions
 *
 * Lists recent conversations for the support dashboard. Sessions and messages
 * come from MongoDB; only the customer's display name/email is read from
 * Postgres (users still live there).
 */
export async function GET(request) {
  if (!(await verifyAdminToken(request))) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  try {
    await connectMongo();

    const docs = await ChatSession.find({})
      .sort({ updatedAt: -1 })
      .limit(MAX_SESSIONS)
      .lean();

    if (!docs.length) {
      return NextResponse.json({ sessions: [] });
    }

    const sessionIds = docs.map((d) => String(d._id));
    const userIds = [...new Set(docs.map((d) => d.userId).filter(Boolean))];

    // User names still come from Postgres; a missing key must not break chat.
    const loadUsers = async () => {
      if (!userIds.length) return [];
      try {
        const { data } = await getSupabaseAdmin()
          .from('users')
          .select('id, name, email')
          .in('id', userIds);
        return data || [];
      } catch (error) {
        console.warn('[AdminChat] user lookup skipped:', error?.message || error);
        return [];
      }
    };

    // One query for every "last message" instead of one per session.
    const [lastMessages, users] = await Promise.all([
      ChatMessage.aggregate([
        { $match: { sessionId: { $in: sessionIds } } },
        { $sort: { createdAt: -1 } },
        { $group: { _id: '$sessionId', doc: { $first: '$$ROOT' } } },
      ]),
      loadUsers(),
    ]);

    const userMap = {};
    users.forEach((u) => {
      userMap[String(u.id)] = { id: u.id, name: u.name || '', email: u.email || '' };
    });

    const lastMessageMap = {};
    lastMessages.forEach((row) => {
      lastMessageMap[row._id] = row.doc;
    });

    const sessions = docs.map((doc) => {
      const id = String(doc._id);
      const last = lastMessageMap[id];

      return {
        ...serializeSession(doc),
        user: doc.userId ? userMap[String(doc.userId)] || null : null,
        lastMessage: last
          ? {
              content: last.content || '',
              sender: last.sender || '',
              created_at: last.createdAt
                ? new Date(last.createdAt).toISOString()
                : null,
            }
          : null,
      };
    });

    return NextResponse.json(
      { sessions },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err) {
    console.error('Admin fetch chat sessions error:', err);
    return NextResponse.json({ error: 'Failed to fetch sessions' }, { status: 500 });
  }
}
