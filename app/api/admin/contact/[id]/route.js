import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { ContactMessage } from '@/lib/models';

export const dynamic = 'force-dynamic';

const STATUSES = ['unread', 'read', 'replied', 'archived'];
const OBJECT_ID_RE = /^[0-9a-f]{24}$/i;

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

export async function PATCH(request, { params }) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { id } = params;
    if (!OBJECT_ID_RE.test(String(id || ''))) {
      return NextResponse.json({ error: 'Invalid message ID' }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const status = String(body.status || '').toLowerCase();
    if (!STATUSES.includes(status)) {
      return NextResponse.json(
        { error: `Status must be one of: ${STATUSES.join(', ')}` },
        { status: 400 }
      );
    }

    await connectMongo();

    const patch = { status };
    if (status === 'read') patch.readAt = new Date();
    if (status === 'replied') patch.repliedAt = new Date();

    const updated = await ContactMessage.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean();
    if (!updated) {
      return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: serializeMessage(updated) });
  } catch (error) {
    console.error('Update contact message error:', error);
    return NextResponse.json({ error: 'Failed to update message' }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { id } = params;
    if (!OBJECT_ID_RE.test(String(id || ''))) {
      return NextResponse.json({ error: 'Invalid message ID' }, { status: 400 });
    }

    await connectMongo();

    const deleted = await ContactMessage.findByIdAndDelete(id).lean();
    if (!deleted) {
      return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: 'Message deleted successfully' });
  } catch (error) {
    console.error('Delete contact message error:', error);
    return NextResponse.json({ error: 'Failed to delete message' }, { status: 500 });
  }
}
