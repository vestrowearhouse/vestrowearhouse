import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import { reportApiError } from '@/lib/pageLogger';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_NUM_RE = /^ORD-[A-Z0-9-]{4,40}$/i;

export async function GET(req, { params }) {
  try {
    const tokenData = await verifyUserToken(req);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const cleanId = String(params?.id || '').trim();
    if (!UUID_RE.test(cleanId) && !ORDER_NUM_RE.test(cleanId)) {
      return NextResponse.json({ error: 'Invalid order identifier' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const userId = tokenData.id;

    // Strictly restrict query to orders owned by authenticated user
    let query = supabase.from('orders').select('*').eq('user_id', userId);
    if (ORDER_NUM_RE.test(cleanId)) {
      query = query.eq('order_number', cleanId);
    } else {
      query = query.eq('id', cleanId);
    }

    const { data, error } = await query.maybeSingle();

    if (error || !data) {
      reportApiError({ req, statusCode: 404, errorType: 'ApiOrderNotFound', err: new Error(`Order ${cleanId} not found`) }).catch(() => {});
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const order = {
      ...data,
      _id: data.id,
      orderNumber: data.order_number,
      createdAt: data.created_at,
      amounts: { 
        subtotal: data.subtotal,
        shipping: data.shipping_cost,
        tax: data.tax,
        total: data.total 
      }
    };

    return NextResponse.json({ success: true, order });
  } catch (error) {
    console.error('[Orders] Fetch order error:', error);
    reportApiError({ req, statusCode: 500, err: error }).catch(() => {});
    return NextResponse.json({ error: 'Failed to fetch order' }, { status: 500 });
  }
}
