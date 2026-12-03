import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { SupportTicket } from '@/lib/models';
import { serializeSupportTicket } from '@/lib/supportHelpers';

export const dynamic = 'force-dynamic';

const VALID_CATEGORIES = new Set(['order', 'sizing', 'return', 'payment', 'delivery', 'other']);
const ORDER_NUM_RE = /^ORD-[A-Z0-9-]{4,40}$/i;

function generateTicketNumber() {
  const datePart = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()).replace(/-/g, '');
  const randPart = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `TKT-${datePart}-${randPart}`;
}

// GET /api/user/support — List support tickets owned by authenticated customer (from MongoDB)
export async function GET(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    await connectMongo();
    const docs = await SupportTicket.find({ userId: String(tokenData.id) })
      .sort({ createdAt: -1 })
      .lean();

    const tickets = docs.map(serializeSupportTicket);

    return NextResponse.json(
      { success: true, tickets },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (error) {
    console.error('[UserSupport] GET error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load support tickets' }, { status: 500 });
  }
}

// POST /api/user/support — Submit a new customer support ticket (stored in MongoDB)
export async function POST(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 });
    }

    const category = VALID_CATEGORIES.has(body.category) ? body.category : 'order';
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const orderNumber = typeof body.orderNumber === 'string' ? body.orderNumber.trim() : '';

    if (subject.length < 3 || subject.length > 140) {
      return NextResponse.json(
        { success: false, error: 'Subject must be between 3 and 140 characters.' },
        { status: 400 }
      );
    }
    if (message.length < 10 || message.length > 2000) {
      return NextResponse.json(
        { success: false, error: 'Please describe your issue (10–2000 characters).' },
        { status: 400 }
      );
    }

    let verifiedOrderId = null;
    let verifiedOrderNum = '';
    const userId = String(tokenData.id);

    if (orderNumber) {
      if (!ORDER_NUM_RE.test(orderNumber)) {
        return NextResponse.json({ success: false, error: 'Invalid order number format.' }, { status: 400 });
      }
      const supabase = getSupabaseAdmin();
      const { data: order } = await supabase
        .from('orders')
        .select('id, order_number')
        .eq('user_id', userId)
        .eq('order_number', orderNumber)
        .maybeSingle();

      if (!order) {
        return NextResponse.json({ success: false, error: 'Selected order was not found under your account.' }, { status: 404 });
      }
      verifiedOrderId = String(order.id);
      verifiedOrderNum = order.order_number;
    }

    await connectMongo();
    const doc = await SupportTicket.create({
      ticketNumber: generateTicketNumber(),
      userId,
      userName: tokenData.name || 'Customer',
      userEmail: tokenData.email || '',
      orderId: verifiedOrderId,
      orderNumber: verifiedOrderNum,
      category,
      subject,
      message,
      status: 'open',
      replies: [],
    });

    return NextResponse.json(
      {
        success: true,
        ticket: serializeSupportTicket(doc),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[UserSupport] POST error:', error);
    return NextResponse.json({ success: false, error: 'Failed to submit support ticket.' }, { status: 500 });
  }
}

// PATCH /api/user/support — Customer follow-up reply or close ticket (MongoDB)
export async function PATCH(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const ticketId = body?.ticketId || body?.id;
    const action = body?.action || 'reply';
    const cleanMsg = typeof body?.message === 'string' ? body.message.trim() : '';

    if (!ticketId) {
      return NextResponse.json({ success: false, error: 'Ticket ID is required.' }, { status: 400 });
    }

    await connectMongo();
    const ticket = await SupportTicket.findById(ticketId);
    if (!ticket) {
      return NextResponse.json({ success: false, error: 'Support ticket not found.' }, { status: 404 });
    }
    if (String(ticket.userId) !== String(tokenData.id)) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    if (action === 'close') {
      ticket.status = 'closed';
    } else {
      if (cleanMsg.length < 2 || cleanMsg.length > 2000) {
        return NextResponse.json(
          { success: false, error: 'Reply must be between 2 and 2000 characters.' },
          { status: 400 }
        );
      }

      // Preserve any legacy adminReply inside replies[] before appending
      if (ticket.replies.length === 0 && ticket.adminReply) {
        ticket.replies.push({
          senderRole: 'admin',
          senderName: 'Vestro Support',
          message: ticket.adminReply,
          createdAt: ticket.repliedAt || ticket.updatedAt || new Date(),
        });
      }

      ticket.replies.push({
        senderRole: 'user',
        senderName: tokenData.name || ticket.userName || 'Customer',
        message: cleanMsg,
        createdAt: new Date(),
      });

      if (ticket.status === 'resolved' || ticket.status === 'closed') {
        ticket.status = 'open';
      }
    }

    await ticket.save();

    return NextResponse.json(
      { success: true, ticket: serializeSupportTicket(ticket) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[UserSupport] PATCH error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update support ticket.' }, { status: 500 });
  }
}
