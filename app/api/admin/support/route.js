/**
 * GET    /api/admin/support — List customer support tickets from MongoDB with status counts & search
 * PATCH  /api/admin/support — Admin reply and/or status update on a support ticket (MongoDB)
 * DELETE /api/admin/support — Delete a support ticket from MongoDB
 */
import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { SupportTicket } from '@/lib/models';
import { serializeSupportTicket } from '@/lib/supportHelpers';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = new Set(['open', 'in_progress', 'resolved', 'closed']);

export async function GET(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await connectMongo();
    const { searchParams } = new URL(request.url);
    const status = (searchParams.get('status') || '').trim().toLowerCase();
    const q = (searchParams.get('q') || '').trim();

    const filter = {};
    if (status && status !== 'all' && VALID_STATUSES.has(status)) {
      filter.status = status;
    }
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [
        { ticketNumber: regex },
        { subject: regex },
        { message: regex },
        { userName: regex },
        { userEmail: regex },
        { orderNumber: regex },
      ];
    }

    const [docs, statusAgg] = await Promise.all([
      SupportTicket.find(filter).sort({ createdAt: -1 }).limit(200).lean(),
      SupportTicket.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    const counts = { total: 0, open: 0, in_progress: 0, resolved: 0, closed: 0 };
    for (const row of statusAgg) {
      const key = String(row._id || 'open');
      if (key in counts) counts[key] = row.count;
      counts.total += row.count;
    }

    return NextResponse.json(
      {
        success: true,
        tickets: docs.map(serializeSupportTicket),
        counts,
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (error) {
    console.error('[AdminSupport] GET error:', error);
    return NextResponse.json({ error: 'Failed to load support tickets' }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const ticketId = body?.ticketId || body?.id;
    const nextStatus = typeof body?.status === 'string' ? body.status.trim().toLowerCase() : '';
    const replyText = typeof body?.reply === 'string' ? body.reply.trim() : '';

    if (!ticketId) {
      return NextResponse.json({ error: 'Ticket ID is required' }, { status: 400 });
    }
    if (nextStatus && !VALID_STATUSES.has(nextStatus)) {
      return NextResponse.json({ error: 'Invalid ticket status' }, { status: 400 });
    }
    if (!nextStatus && !replyText) {
      return NextResponse.json({ error: 'Provide a status update or reply message' }, { status: 400 });
    }

    await connectMongo();
    const ticket = await SupportTicket.findById(ticketId);
    if (!ticket) {
      return NextResponse.json({ error: 'Support ticket not found' }, { status: 404 });
    }

    if (replyText) {
      if (replyText.length > 2000) {
        return NextResponse.json({ error: 'Reply must be 2000 characters or less' }, { status: 400 });
      }

      if (ticket.replies.length === 0 && ticket.adminReply) {
        ticket.replies.push({
          senderRole: 'admin',
          senderName: 'Vestro Support',
          message: ticket.adminReply,
          createdAt: ticket.repliedAt || ticket.updatedAt || new Date(),
        });
      }

      const now = new Date();
      ticket.replies.push({
        senderRole: 'admin',
        senderName: admin.name || 'Vestro Support',
        message: replyText,
        createdAt: now,
      });
      ticket.adminReply = replyText;
      ticket.repliedAt = now;

      if (!nextStatus && ticket.status === 'open') {
        ticket.status = 'in_progress';
      }
    }

    if (nextStatus) {
      ticket.status = nextStatus;
    }

    await ticket.save();

    return NextResponse.json(
      { success: true, ticket: serializeSupportTicket(ticket) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[AdminSupport] PATCH error:', error);
    return NextResponse.json({ error: 'Failed to update support ticket' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Ticket ID is required' }, { status: 400 });
    }

    await connectMongo();
    const deleted = await SupportTicket.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ error: 'Support ticket not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[AdminSupport] DELETE error:', error);
    return NextResponse.json({ error: 'Failed to delete support ticket' }, { status: 500 });
  }
}
