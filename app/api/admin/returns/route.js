import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { checkAdminAccess, ROLES } from '@/lib/auth';
import { adminSupabase } from '@/lib/dbExplorer';
import { logActivity } from '@/lib/logger';
import connectMongo from '@/lib/mongodb';
import { ReturnRequest } from '@/lib/models';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = ['requested', 'approved', 'rejected', 'picked_up', 'received', 'refunded'];
const VALID_REFUND_METHODS = ['bkash', 'nagad', 'bank', 'store_credit', ''];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function generateReturnNumber() {
  const datePart = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()).replace(/-/g, '');
  const randPart = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `RET-${datePart}-${randPart}`;
}

function serializeReturn(doc) {
  return {
    id: String(doc._id),
    return_number: doc.return_number,
    order_id: doc.order_id,
    order_number: doc.order_number || '',
    user_id: doc.user_id || null,
    customer_name: doc.customer_name || '',
    customer_phone: doc.customer_phone || '',
    order_total: Number(doc.order_total || 0),
    reason: doc.reason || '',
    note: doc.note || '',
    status: doc.status || 'requested',
    refund_amount: Number(doc.refund_amount || 0),
    refund_method: doc.refund_method || '',
    refund_ref: doc.refund_ref || '',
    items: (doc.items || []).map((i) => ({
      id: i._id ? String(i._id) : undefined,
      product_id: i.product_id || null,
      name: i.name || 'Item',
      sku: i.sku || '',
      quantity: Number(i.quantity || 1),
      unit_price: Number(i.unit_price || 0),
      condition_note: i.condition_note || '',
    })),
    timeline: (doc.timeline || []).map((t) => ({
      status: t.status,
      note: t.note || '',
      actor: t.actor || 'admin',
      at: t.at ? new Date(t.at).toISOString() : null,
    })),
    created_at: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    updated_at: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

async function lookupOrderInSupabase(idOrNumber) {
  const clean = String(idOrNumber || '').trim();
  if (!clean) return null;

  let query = adminSupabase
    .from('orders')
    .select('id, order_number, user_id, items, subtotal, total, status, shipping_address, created_at');

  if (UUID_RE.test(clean)) {
    query = query.eq('id', clean);
  } else {
    query = query.ilike('order_number', clean);
  }

  const { data, error } = await query.maybeSingle();
  if (error || !data) return null;

  const addr = data.shipping_address && typeof data.shipping_address === 'object' ? data.shipping_address : {};
  const rawItems = Array.isArray(data.items) ? data.items : [];

  return {
    id: data.id,
    order_number: data.order_number || '',
    user_id: data.user_id || null,
    customer_name: addr.name || addr.fullName || addr.full_name || 'Customer',
    customer_phone: addr.phone || addr.mobile || '',
    total: Number(data.total || data.subtotal || 0),
    status: data.status || '',
    created_at: data.created_at,
    items: rawItems.map((it) => ({
      product_id: it.product_id || it.productId || it.id || null,
      name: it.name || it.title || 'Product',
      sku: it.sku || '',
      quantity: Math.max(1, Number(it.quantity || 1)),
      unit_price: Number(it.price || it.sellingPrice || it.unit_price || 0),
    })),
  };
}

export async function GET(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR, ROLES.ORDER_MANAGER, ROLES.MODERATOR]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.error === 'No token found' ? 401 : 403 });
    }

    const { searchParams } = new URL(request.url);
    const lookupOrder = searchParams.get('lookupOrder');
    if (lookupOrder !== null) {
      const order = await lookupOrderInSupabase(lookupOrder);
      if (!order) {
        return NextResponse.json({ success: false, error: 'Order not found by ID or Order Number' }, { status: 404 });
      }
      return NextResponse.json({ success: true, order });
    }

    await connectMongo();

    const status = searchParams.get('status') || 'all';
    const from = searchParams.get('from') || '';
    const to = searchParams.get('to') || '';
    const q = (searchParams.get('q') || '').trim();
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '25', 10) || 25, 1), 100);
    const skip = (page - 1) * limit;

    const filter = {};
    if (VALID_STATUSES.includes(status)) {
      filter.status = status;
    }

    if (from || to) {
      filter.createdAt = {};
      if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) filter.createdAt.$gte = new Date(`${from}T00:00:00+06:00`);
      if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) filter.createdAt.$lte = new Date(`${to}T23:59:59.999+06:00`);
      if (Object.keys(filter.createdAt).length === 0) delete filter.createdAt;
    }

    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [
        { return_number: rx },
        { order_number: rx },
        { order_id: rx },
        { customer_name: rx },
        { reason: rx },
      ];
    }

    const [docs, total, statusCountsAgg] = await Promise.all([
      ReturnRequest.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      ReturnRequest.countDocuments(filter),
      ReturnRequest.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    ]);

    const summary = { all: 0 };
    for (const s of VALID_STATUSES) summary[s] = 0;
    for (const row of statusCountsAgg || []) {
      if (row._id && row._id in summary) {
        summary[row._id] = row.count;
        summary.all += row.count;
      }
    }

    return NextResponse.json({
      success: true,
      returns: (docs || []).map(serializeReturn),
      summary,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error('[Admin Returns GET] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load returns' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.ORDER_MANAGER]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.error === 'No token found' ? 401 : 403 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
    }

    const orderRef = String(body.order_id || body.order_number || '').trim();
    if (!orderRef) {
      return NextResponse.json({ success: false, error: 'order_id or order_number is required' }, { status: 400 });
    }

    const order = await lookupOrderInSupabase(orderRef);
    if (!order) {
      return NextResponse.json({ success: false, error: 'Referenced order not found' }, { status: 404 });
    }

    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) {
      return NextResponse.json({ success: false, error: 'At least one return item must be selected' }, { status: 400 });
    }

    const items = rawItems.map((it) => ({
      product_id: it.product_id ? String(it.product_id) : null,
      name: String(it.name || 'Item').slice(0, 180),
      sku: String(it.sku || '').slice(0, 80),
      quantity: Math.max(1, parseInt(it.quantity, 10) || 1),
      unit_price: Math.max(0, Number(it.unit_price || 0) || 0),
      condition_note: String(it.condition_note || '').slice(0, 300),
    }));

    const computedAmount = items.reduce((sum, i) => sum + i.quantity * i.unit_price, 0);
    const refundAmount =
      body.refund_amount !== undefined && body.refund_amount !== ''
        ? Math.max(0, Number(body.refund_amount) || 0)
        : computedAmount;
    const refundMethod = VALID_REFUND_METHODS.includes(body.refund_method) ? body.refund_method : 'bkash';

    await connectMongo();
    const actor = auth.user?.username || auth.user?.email || String(auth.user?.id || 'admin');
    const returnNumber = generateReturnNumber();

    const created = await ReturnRequest.create({
      return_number: returnNumber,
      order_id: order.id,
      order_number: order.order_number,
      user_id: order.user_id,
      customer_name: order.customer_name,
      customer_phone: order.customer_phone,
      order_total: order.total,
      reason: String(body.reason || '').trim().slice(0, 500),
      note: String(body.note || '').trim().slice(0, 1000),
      status: 'requested',
      refund_amount: refundAmount,
      refund_method: refundMethod,
      refund_ref: '',
      items,
      timeline: [
        {
          status: 'requested',
          note: String(body.reason || 'Return request created by admin').slice(0, 300),
          actor,
          at: new Date(),
        },
      ],
    });

    try {
      revalidatePath('/admin/returns');
    } catch {}

    const serialized = serializeReturn(created);

    await logActivity({
      action: 'RETURN_CREATE',
      category: 'orders',
      severity: 'info',
      targetType: 'return',
      targetId: serialized.id,
      description: `Created return ${serialized.return_number} for order ${serialized.order_number || serialized.order_id}`,
      afterData: {
        return_number: serialized.return_number,
        order_id: serialized.order_id,
        refund_amount: serialized.refund_amount,
        itemsCount: serialized.items.length,
      },
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, returnRequest: serialized }, { status: 201 });
  } catch (error) {
    console.error('[Admin Returns POST] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create return' }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.ORDER_MANAGER]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.error === 'No token found' ? 401 : 403 });
    }

    const body = await request.json().catch(() => null);
    const id = body?.id;
    if (!id || !/^[0-9a-f]{24}$/i.test(String(id))) {
      return NextResponse.json({ success: false, error: 'Valid return id is required' }, { status: 400 });
    }

    await connectMongo();
    const doc = await ReturnRequest.findById(id);
    if (!doc) {
      return NextResponse.json({ success: false, error: 'Return request not found' }, { status: 404 });
    }

    const beforeStatus = doc.status;
    const nextStatus = body.status;
    if (nextStatus && !VALID_STATUSES.includes(nextStatus)) {
      return NextResponse.json({ success: false, error: 'Invalid return status' }, { status: 400 });
    }

    const nextRefundRef = body.refund_ref !== undefined ? String(body.refund_ref).trim() : doc.refund_ref;
    if (nextStatus === 'refunded' && !nextRefundRef) {
      return NextResponse.json(
        { success: false, error: 'refund_ref is required before marking a return as refunded.' },
        { status: 400 }
      );
    }

    const actor = auth.user?.username || auth.user?.email || String(auth.user?.id || 'admin');

    if (body.refund_amount !== undefined && body.refund_amount !== '') {
      doc.refund_amount = Math.max(0, Number(body.refund_amount) || 0);
    }
    if (body.refund_method !== undefined && VALID_REFUND_METHODS.includes(body.refund_method)) {
      doc.refund_method = body.refund_method;
    }
    if (body.refund_ref !== undefined) {
      doc.refund_ref = nextRefundRef;
    }
    if (body.note !== undefined) {
      doc.note = String(body.note).trim().slice(0, 1000);
    }

    if (nextStatus && nextStatus !== beforeStatus) {
      doc.status = nextStatus;
      doc.timeline.push({
        status: nextStatus,
        note: String(body.timeline_note || body.note || `Status updated to ${nextStatus}`).slice(0, 300),
        actor,
        at: new Date(),
      });
    }

    await doc.save();
    try {
      revalidatePath('/admin/returns');
    } catch {}

    const serialized = serializeReturn(doc);

    await logActivity({
      action: 'RETURN_STATUS_UPDATE',
      category: 'orders',
      severity: 'info',
      targetType: 'return',
      targetId: serialized.id,
      description: `Updated return ${serialized.return_number}: ${beforeStatus} -> ${serialized.status}`,
      beforeData: { status: beforeStatus },
      afterData: { status: serialized.status, refund_ref: serialized.refund_ref, refund_amount: serialized.refund_amount },
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, returnRequest: serialized });
  } catch (error) {
    console.error('[Admin Returns PATCH] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update return' }, { status: 500 });
  }
}
