import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { ReturnRequest, ShippingSetting } from '@/lib/models';
import { sendReturnConfirmationEmail, resolveOrderCustomerEmail } from '@/lib/email';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_NUM_RE = /^ORD-[A-Z0-9-]{4,40}$/i;
const DEFAULT_RETURN_WINDOW_DAYS = 7;

const ALLOWED_REASONS = new Set([
  'Size mismatch',
  'Manufacturing defect / stitching flaw',
  'Wrong item or color received',
  'Other',
]);

function generateReturnNumber() {
  const datePart = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()).replace(/-/g, '');
  const randPart = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `RET-${datePart}-${randPart}`;
}

// GET /api/orders/return — Fetch return/exchange requests owned by current customer
export async function GET(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    await connectMongo();
    const docs = await ReturnRequest.find({ user_id: String(tokenData.id) }).sort({ createdAt: -1 }).lean();

    const returns = docs.map((d) => ({
      id: String(d._id),
      return_number: d.return_number,
      order_id: d.order_id,
      order_number: d.order_number,
      reason: d.reason,
      note: d.note,
      status: d.status,
      refund_amount: d.refund_amount,
      created_at: d.createdAt ? new Date(d.createdAt).toISOString() : null,
    }));

    return NextResponse.json({ success: true, returns });
  } catch (error) {
    console.error('[Orders/Return] GET error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load return requests' }, { status: 500 });
  }
}

// POST /api/orders/return — Submit 7-day Return / Exchange on delivered order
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

    const cleanOrderId = String(body.orderId || body.orderNumber || '').trim();
    const requestType = body.requestType === 'return' ? 'Return & Refund' : 'Size / Item Exchange';
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';

    if (!cleanOrderId || (!UUID_RE.test(cleanOrderId) && !ORDER_NUM_RE.test(cleanOrderId))) {
      return NextResponse.json({ success: false, error: 'Valid order identifier is required.' }, { status: 400 });
    }
    if (!ALLOWED_REASONS.has(reason)) {
      return NextResponse.json({ success: false, error: 'Please choose a valid return/exchange reason.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const userId = String(tokenData.id);

    let query = supabase.from('orders').select('*').eq('user_id', userId);
    if (ORDER_NUM_RE.test(cleanOrderId)) {
      query = query.eq('order_number', cleanOrderId);
    } else {
      query = query.eq('id', cleanOrderId);
    }

    const { data: order, error: orderErr } = await query.maybeSingle();
    if (orderErr || !order) {
      return NextResponse.json({ success: false, error: 'Order not found.' }, { status: 404 });
    }

    if (String(order.status || '').toLowerCase() !== 'delivered') {
      return NextResponse.json(
        { success: false, error: 'Return & Exchange requests are only eligible for delivered orders.' },
        { status: 400 }
      );
    }

    await connectMongo();
    const shippingSetting = await ShippingSetting.findOne({ key: 'default' }).lean();
    const returnWindowDays = Number(shippingSetting?.returnWindowDays ?? DEFAULT_RETURN_WINDOW_DAYS);

    if (returnWindowDays <= 0) {
      return NextResponse.json(
        { success: false, error: 'Return & Exchange requests are currently closed.' },
        { status: 400 }
      );
    }

    const deliveredRef = new Date(order.updated_at || order.created_at).getTime();
    const daysSince = (Date.now() - deliveredRef) / (1000 * 60 * 60 * 24);
    if (daysSince > returnWindowDays) {
      return NextResponse.json(
        {
          success: false,
          error: `The ${returnWindowDays}-day return/exchange window for this order has expired.`,
        },
        { status: 400 }
      );
    }

    const existing = await ReturnRequest.findOne({ order_id: String(order.id) }).lean();
    if (existing) {
      return NextResponse.json(
        {
          success: false,
          error: `A return/exchange request (${existing.return_number}) already exists for this order.`,
        },
        { status: 409 }
      );
    }

    const addr = order.shipping_address && typeof order.shipping_address === 'object' ? order.shipping_address : {};
    const rawItems = Array.isArray(order.items) ? order.items : [];

    const doc = await ReturnRequest.create({
      return_number: generateReturnNumber(),
      order_id: String(order.id),
      order_number: order.order_number || '',
      user_id: userId,
      customer_name: addr.fullName || addr.recipientName || tokenData.name || 'Customer',
      customer_phone: addr.phone || '',
      order_total: Number(order.total || 0),
      reason: `${requestType}: ${reason}`,
      note,
      status: 'requested',
      refund_amount: Number(order.total || 0),
      items: rawItems.map((it) => ({
        product_id: String(it.productId || it.product_id || it.id || ''),
        name: it.name || it.title || 'Apparel Item',
        sku: it.variantSku || it.sku || '',
        quantity: Math.max(1, Number(it.quantity || 1)),
        unit_price: Number(it.price || it.sellingPrice || 0),
      })),
      timeline: [
        {
          status: 'requested',
          note: `${requestType} requested by customer (${reason})`,
          actor: 'customer',
          at: new Date(),
        },
      ],
    });

    resolveOrderCustomerEmail(supabase, order)
      .then((customerEmail) =>
        customerEmail
          ? sendReturnConfirmationEmail(customerEmail, {
              returnNumber: doc.return_number,
              orderNumber: doc.order_number,
              customerName: doc.customer_name,
              reason: doc.reason,
            })
          : null
      )
      .catch((emailErr) => console.warn('[Orders/Return] Email warning:', emailErr?.message || emailErr));

    return NextResponse.json(
      {
        success: true,
        returnRequest: {
          id: String(doc._id),
          return_number: doc.return_number,
          order_id: doc.order_id,
          order_number: doc.order_number,
          status: doc.status,
          reason: doc.reason,
          created_at: doc.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[Orders/Return] POST error:', error);
    return NextResponse.json({ success: false, error: 'Failed to submit return/exchange request.' }, { status: 500 });
  }
}
