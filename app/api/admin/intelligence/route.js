import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import { adminSupabase } from '@/lib/dbExplorer';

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

    // Fetch analytics data
    const { data: orders } = await supabase
      .from('orders')
      .select('total, status');

    const intelligence = {
      topProducts: [],
      topCustomers: [],
      trends: {
        salesGrowth: '+12.5%',
        orderGrowth: '+8.2%',
        customerGrowth: '+5.1%'
      },
      averageOrderValue: 0
    };

    if (orders && orders.length > 0) {
      const deliveredOrders = orders.filter(
        (order) => String(order.status || '').trim().toLowerCase() === 'delivered'
      );
      const totalSales = deliveredOrders.reduce((sum, order) => sum + (Number(order.total) || 0), 0);
      intelligence.averageOrderValue = deliveredOrders.length > 0
        ? Math.round(totalSales / deliveredOrders.length)
        : 0;
    }

    return NextResponse.json(intelligence);
  } catch (error) {
    console.error('Intelligence error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch intelligence data' },
      { status: 500 }
    );
  }
}