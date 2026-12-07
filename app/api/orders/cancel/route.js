import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import { revalidatePath, revalidateTag } from 'next/cache';
import { clearCacheByPrefix } from '@/lib/api-cache';
import { logActivity } from '@/lib/logger';
import { sendOrderStatusEmail, resolveOrderCustomerEmail } from '@/lib/email';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_NUM_RE = /^ORD-[A-Z0-9-]{4,40}$/i;
const CANCELLABLE_STATUSES = new Set(['pending', 'confirmed']);

// POST /api/orders/cancel — Customer self-cancellation per store rule (pending/confirmed only)
export async function POST(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const cleanOrderId = String(body?.orderId || body?.orderNumber || '').trim();
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 300) : '';

    if (!cleanOrderId || (!UUID_RE.test(cleanOrderId) && !ORDER_NUM_RE.test(cleanOrderId))) {
      return NextResponse.json({ success: false, error: 'Valid order identifier is required.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const userId = tokenData.id;

    let query = supabase.from('orders').select('*').eq('user_id', userId);
    if (ORDER_NUM_RE.test(cleanOrderId)) {
      query = query.eq('order_number', cleanOrderId);
    } else {
      query = query.eq('id', cleanOrderId);
    }

    const { data: order, error: fetchErr } = await query.maybeSingle();
    if (fetchErr || !order) {
      return NextResponse.json({ success: false, error: 'Order not found.' }, { status: 404 });
    }

    const currentStatus = String(order.status || 'pending').toLowerCase();
    if (!CANCELLABLE_STATUSES.has(currentStatus)) {
      return NextResponse.json(
        {
          success: false,
          error: `Orders in "${currentStatus}" status can no longer be cancelled online. Please contact Support.`,
        },
        { status: 400 }
      );
    }

    const existingNotes = order.notes ? `${order.notes}\n` : '';
    const updatedNotes = reason ? `${existingNotes}[Cancelled by customer]: ${reason}` : order.notes || null;

    const { data: updated, error: updateErr } = await supabase
      .from('orders')
      .update({
        status: 'cancelled',
        notes: updatedNotes,
        updated_at: new Date().toISOString(),
      })
      .eq('id', order.id)
      .eq('user_id', userId)
      .select()
      .single();

    if (updateErr) throw updateErr;

    // Restore product stock & decrement sold_count safely
    const items = Array.isArray(order.items) ? order.items : [];
    const qtyByProduct = new Map();
    for (const item of items) {
      const prodId = item.productId || item.product_id || item.id || item._id;
      const qty = Math.max(1, Number(item.quantity || item.qty || 1));
      if (!prodId || !UUID_RE.test(String(prodId))) continue;
      qtyByProduct.set(String(prodId), (qtyByProduct.get(String(prodId)) || 0) + qty);
    }

    const touchedSlugs = [];
    for (const [prodId, totalQty] of qtyByProduct.entries()) {
      try {
        const { data: prod } = await supabase
          .from('products')
          .select('id, slug, stockQuantity, stock, sold_count')
          .eq('id', prodId)
          .maybeSingle();

        if (prod) {
          const patch = {
            sold_count: Math.max(0, Number(prod.sold_count || 0) - totalQty),
          };
          if (prod.stockQuantity !== null && prod.stockQuantity !== undefined) {
            patch.stockQuantity = Number(prod.stockQuantity) + totalQty;
          }
          if (prod.stock !== null && prod.stock !== undefined) {
            patch.stock = Number(prod.stock) + totalQty;
          }
          await supabase.from('products').update(patch).eq('id', prod.id);
          if (prod.slug) touchedSlugs.push(prod.slug);
        }
      } catch (_) {}
    }

    try {
      clearCacheByPrefix('products');
      revalidatePath('/');
      revalidatePath('/shop');
      for (const s of touchedSlugs) {
        revalidatePath(`/product/${encodeURIComponent(s)}`);
      }
      revalidateTag('homepage-data');
    } catch (_) {}

    await logActivity({
      action: 'ORDER_CANCELLED_BY_CUSTOMER',
      category: 'orders',
      targetType: 'order',
      targetId: String(order.id),
      actorId: String(userId),
      actorRole: 'customer',
      description: `Customer cancelled order ${order.order_number}${reason ? `: ${reason}` : ''}`,
      beforeData: { status: order.status },
      afterData: { status: 'cancelled' },
      req: request,
    }).catch(() => {});

    resolveOrderCustomerEmail(supabase, updated)
      .then((customerEmail) => (customerEmail ? sendOrderStatusEmail(customerEmail, updated, 'cancelled') : null))
      .catch((emailErr) => console.warn('[Orders/Cancel] Email warning:', emailErr?.message || emailErr));

    return NextResponse.json({
      success: true,
      order: {
        ...updated,
        _id: updated.id,
        orderNumber: updated.order_number,
        createdAt: updated.created_at,
      },
    });
  } catch (error) {
    console.error('[Orders/Cancel] POST error:', error);
    return NextResponse.json({ success: false, error: 'Failed to cancel order.' }, { status: 500 });
  }
}
