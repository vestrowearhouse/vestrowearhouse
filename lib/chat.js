/**
 * Shared helpers for the live-chat feature.
 *
 * Chat lives in MongoDB (`chat_sessions` / `chat_messages`) because it is
 * high-churn, unbounded text that would bloat Postgres. Sessions expire 24
 * hours after the last message via a TTL index, so nothing accumulates.
 *
 * Two identifiers are in play, and mixing them up is the easiest way to break
 * this feature:
 *   - `session_token` — a stable, client-generated string (e.g. `sess_ab12_...`)
 *     stored in the visitor's sessionStorage. Used by the storefront.
 *   - `id` — the Mongo document id. Used by the admin dashboard.
 */
import { ChatSession, ChatMessage, chatExpiryDate } from '@/lib/models';

const MAX_MESSAGES_PER_SESSION = 50;

/** Shape the storefront and the admin UI both expect (snake_case + `id`). */
export function serializeSession(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    session_token: doc.sessionToken || '',
    session_type: doc.sessionType || 'customer',
    status: doc.status || 'ai',
    user_id: doc.userId || null,
    created_at: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    updated_at: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

/** Map a stored sender to the role names the chat UI understands. */
export function toUiRole(sender) {
  if (sender === 'user') return 'user';
  if (sender === 'admin') return 'admin';
  return 'model';
}

export function serializeMessage(doc) {
  return {
    id: String(doc._id),
    role: toUiRole(doc.sender),
    sender: doc.sender,
    content: doc.content || '',
    created_at: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
  };
}

/** Read-only lookup — opening the widget must not create a session. */
export async function findSessionByToken(token) {
  const sessionToken = String(token || '').trim();
  if (!sessionToken) return null;
  return ChatSession.findOne({ sessionToken }).lean();
}

/**
 * Find a session by its client token, creating it when missing.
 * Safe against two concurrent first messages: a duplicate-key insert simply
 * re-reads the row the other request created.
 */
export async function ensureSessionByToken(token, { sessionType = 'customer', userId = null } = {}) {
  const sessionToken = String(token || '').trim();
  if (!sessionToken) return null;

  const existing = await ChatSession.findOne({ sessionToken });
  if (existing) {
    // A guest who logged in mid-conversation should be linked to their account.
    if (userId && !existing.userId) {
      existing.userId = String(userId);
      existing.expiresAt = chatExpiryDate();
      await existing.save();
    }
    return existing;
  }

  try {
    return await ChatSession.create({
      sessionToken,
      status: 'ai',
      sessionType,
      userId: userId ? String(userId) : null,
      expiresAt: chatExpiryDate(),
    });
  } catch (error) {
    if (error?.code === 11000) {
      return ChatSession.findOne({ sessionToken });
    }
    throw error;
  }
}

/**
 * Bump the session so the 24-hour TTL restarts, optionally changing status.
 * Returns the updated document (or null when the session vanished).
 */
export async function touchSession(session, patch = {}) {
  if (!session?._id) return null;

  const expiresAt = chatExpiryDate();
  let updated;

  if (typeof session.save === 'function') {
    Object.assign(session, patch, { expiresAt });
    updated = await session.save();
  } else {
    // Lean document — update by id and re-read it.
    await ChatSession.updateOne({ _id: session._id }, { $set: { ...patch, expiresAt } });
    updated = await ChatSession.findById(session._id).lean();
  }

  // Keep already-stored messages alive for as long as the session is active.
  await ChatMessage.updateMany({ sessionId: String(session._id) }, { $set: { expiresAt } });

  return updated;
}

/** Append a message, inheriting the session's expiry. */
export async function appendMessage(session, sender, content) {
  const text = String(content || '').trim().slice(0, 8000);
  if (!text) return null;

  return ChatMessage.create({
    sessionId: String(session._id),
    sender,
    content: text,
    expiresAt: session.expiresAt || chatExpiryDate(),
  });
}

/** Newest `limit` messages, returned oldest-first for display. */
export async function loadRecentMessages(sessionId, limit = MAX_MESSAGES_PER_SESSION) {
  const docs = await ChatMessage.find({ sessionId: String(sessionId) })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  return docs.reverse();
}

/** Keep the conversation bounded — a chat is not an archive. */
export async function trimSessionMessages(sessionId) {
  const docs = await ChatMessage.find({ sessionId: String(sessionId) })
    .sort({ createdAt: -1 })
    .skip(MAX_MESSAGES_PER_SESSION)
    .select('_id')
    .lean();

  if (!docs.length) return 0;

  const result = await ChatMessage.deleteMany({
    _id: { $in: docs.map((d) => d._id) },
  });

  return result.deletedCount || 0;
}

export { MAX_MESSAGES_PER_SESSION };
