import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

function digitsOnly(val) {
  return String(val || '').replace(/[^0-9]/g, '');
}

function phoneMatches(storedPhone, inputPhone) {
  const a = digitsOnly(storedPhone);
  const b = digitsOnly(inputPhone);
  if (!a || !b || b.length < 6) return false;
  return a === b || a.endsWith(b.slice(-10)) || b.endsWith(a.slice(-10));
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    const orderNumber = String(body?.orderNumber || '').trim().toUpperCase();
    const phone = String(body?.phone || '').trim();

    if (!orderNumber) {
      return NextResponse.json({ success: false, error: 'Please enter your Order ID (e.g. ORD-123456).' }, { status: 400 });
    }
    if (digitsOnly(phone).length < 6) {
      return NextResponse.json({ success: false, error: 'Please enter the phone number used when placing the order.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: order, error } = await supabase
      .from('orders')
      .select('id, order_number, status, payment_method, payment_status, subtotal, shipping_cost, discount, total, items, shipping_address, billing_phone, created_at, updated_at')
      .ilike('order_number', orderNumber)
      .maybeSingle();

    if (error) {
      console.error('[TrackOrder] Query error:', error);
      return NextResponse.json({ success: false, error: 'Could not look up order right now.' }, { status: 500 });
    }

    if (!order) {
      return NextResponse.json({ success: false, error: 'No order found with that Order ID.' }, { status: 404 });
    }

    const addr = order.shipping_address && typeof order.shipping_address === 'object'
      ? order.shipping_address
      : {};
    const orderPhone = addr.phone || order.billing_phone || '';

    if (!phoneMatches(orderPhone, phone)) {
      return NextResponse.json(
        { success: false, error: 'Phone number does not match this order.' },
        { status: 403 }
      );
    }

    const safeItems = Array.isArray(order.items)
      ? order.items.map((item) => ({
          name: item?.name || 'Item',
          quantity: Number(item?.quantity || 1),
          price: Number(item?.price || 0),
          image: item?.image || '',
          variantTitle: item?.variantTitle || null,
        }))
      : [];

    return NextResponse.json({
      success: true,
      order: {
        orderNumber: order.order_number,
        status: String(order.status || 'pending').toLowerCase(),
        paymentMethod: order.payment_method || 'cod',
        paymentStatus: order.payment_status || 'unpaid',
        subtotal: Number(order.subtotal || 0),
        shippingCost: Number(order.shipping_cost || 0),
        discount: Number(order.discount || 0),
        total: Number(order.total || 0),
        deliveryMethodName: addr.deliveryMethodName || 'Standard Delivery',
        deliveryZoneName: addr.deliveryZoneName || addr.district || 'Bangladesh',
        district: addr.district || '',
        createdAt: order.created_at,
        updatedAt: order.updated_at,
        items: safeItems,
      },
    });
  } catch (err) {
    console.error('[TrackOrder] Error:', err);
    return NextResponse.json({ success: false, error: 'Server error while tracking order.' }, { status: 500 });
  }
}
