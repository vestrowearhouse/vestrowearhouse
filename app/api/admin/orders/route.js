import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import { logActivity } from '@/lib/logger';
import { adminSupabase } from '@/lib/dbExplorer';
import { sendOrderStatusEmail, resolveOrderCustomerEmail } from '@/lib/email';

export const dynamic = 'force-dynamic';

const supabase = adminSupabase;



export async function GET(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json(
        { error: 'Not authenticated' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    
    // Check if specific order ID is requested
    const id = searchParams.get('id');
    if (id) {
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('id', id)
        .single();
        
      if (error) throw error;
      return NextResponse.json({ order: data });
    }

    const limit = parseInt(searchParams.get('limit')) || 20;
    const offset = parseInt(searchParams.get('offset')) || 0;
    const status = searchParams.get('status');

    let query = supabase
      .from('orders')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (status) {
      query = query.eq('status', status);
    }

    const { data, error, count } = await query;

    if (error) {
      return NextResponse.json({
        orders: [],
        total: 0
      });
    }

    return NextResponse.json({
      orders: data || [],
      total: count || 0
    });
  } catch (error) {
    console.error('Orders error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch orders' },
      { status: 500 }
    );
  }
}

export async function PATCH(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const body = await request.json();
    const { id, ...updateData } = body;

    if (!id) {
      return NextResponse.json({ error: 'Order ID is required' }, { status: 400 });
    }

    const { data: beforeOrder } = await supabase
      .from('orders')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    const { data, error } = await supabase
      .from('orders')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    // Notify customer via email when order status changes
    if (updateData.status && String(updateData.status).toLowerCase() !== String(beforeOrder?.status || '').toLowerCase()) {
      resolveOrderCustomerEmail(supabase, data)
        .then((customerEmail) => (customerEmail ? sendOrderStatusEmail(customerEmail, data, updateData.status) : null))
        .catch((emailErr) => console.warn('[AdminOrders] Status email warning:', emailErr?.message || emailErr));
    }

    await logActivity({
      action: 'ORDER_UPDATE',
      category: 'orders',
      targetType: 'order',
      targetId: String(id),
      description: `Updated order ${data?.order_number || `#${String(id).slice(0, 8)}`}${updateData.status ? ` [Status: ${String(updateData.status).toUpperCase()}]` : ''}`,
      beforeData: beforeOrder || null,
      afterData: data,
      details: {
        order_number: data?.order_number,
        changedFields: Object.keys(updateData),
        status: updateData.status,
        total: data?.total,
      },
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, order: data });
  } catch (error) {
    console.error('Order update error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}