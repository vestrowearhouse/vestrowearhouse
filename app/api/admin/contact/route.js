import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { ContactMessage } from '@/lib/models';

export const dynamic = 'force-dynamic';

const STATUSES = ['unread', 'read', 'replied', 'archived'];

/**
 * The admin Contact page reads snake_case fields (created_at) and a plain
 * `id`, so Mongo documents are normalised here rather than in the UI.
 */
function serializeMessage(doc) {
  return {
    id: String(doc._id),
    name: doc.name || 'Anonymous',
    email: doc.email || '',
    phone: doc.phone || '',
    subject: doc.subject || '(No Subject)',
    message: doc.message || '',
    status: doc.status || 'unread',
    source: doc.source || 'inbound_email',
    created_at: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    updated_at: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

export async function GET(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit')) || 250, 1), 500);
    const offset = Math.max(parseInt(searchParams.get('offset')) || 0, 0);
    const statusParam = (searchParams.get('status') || '').toLowerCase();

    await connectMongo();

    const filter = STATUSES.includes(statusParam) ? { status: statusParam } : {};

    const [docs, total] = await Promise.all([
      ContactMessage.find(filter)
        .sort({ createdAt: -1 })
        .skip(offset)
        .limit(limit)
        .lean(),
      ContactMessage.countDocuments(filter),
    ]);

    return NextResponse.json(
      {
        messages: docs.map(serializeMessage),
        total,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('Contact messages error:', error);
    return NextResponse.json({ error: 'Failed to fetch messages' }, { status: 500 });
  }
}
