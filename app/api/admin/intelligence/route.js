import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import { adminSupabase as supabase } from '@/lib/dbExplorer';

export const dynamic = 'force-dynamic';

function pctChange(current, previous) {
  if (previous > 0) {
    const val = ((current - previous) / previous) * 100;
    return `${val >= 0 ? '+' : ''}${val.toFixed(1)}%`;
  }
  return current > 0 ? '+100.0%' : '0.0%';
}

export async function GET(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const now = Date.now();
    const thirtyDaysAgo = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
    const sixtyDaysAgo = new Date(now - 60 * 24 * 60 * 60 * 1000).toISOString();

    const [{ data: orders }, { data: users }] = await Promise.all([
      supabase.from('orders').select('id, total, status, items, user_id, created_at'),
      supabase.from('users').select('id, name, email, role, created_at').eq('role', 'customer'),
    ]);

    const allOrders = orders || [];
    const deliveredOrders = allOrders.filter(
      (o) => String(o.status || '').trim().toLowerCase() === 'delivered'
    );

    const curSales = deliveredOrders
      .filter((o) => o.created_at >= thirtyDaysAgo)
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const prevSales = deliveredOrders
      .filter((o) => o.created_at >= sixtyDaysAgo && o.created_at < thirtyDaysAgo)
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);

    const curOrders = allOrders.filter((o) => o.created_at >= thirtyDaysAgo).length;
    const prevOrders = allOrders.filter(
      (o) => o.created_at >= sixtyDaysAgo && o.created_at < thirtyDaysAgo
    ).length;

    const allUsers = users || [];
    const curUsers = allUsers.filter((u) => u.created_at >= thirtyDaysAgo).length;
    const prevUsers = allUsers.filter(
      (u) => u.created_at >= sixtyDaysAgo && u.created_at < thirtyDaysAgo
    ).length;

    const totalDeliveredSales = deliveredOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const averageOrderValue = deliveredOrders.length > 0
      ? Math.round(totalDeliveredSales / deliveredOrders.length)
      : 0;

    // Top products from delivered orders
    const productAgg = {};
    deliveredOrders.forEach((order) => {
      if (!Array.isArray(order.items)) return;
      order.items.forEach((it) => {
        const key = it.productId || it.id || it.name;
        if (!key) return;
        if (!productAgg[key]) {
          productAgg[key] = { name: it.name || 'Product', sales: 0, revenue: 0 };
        }
        const q = Number(it.quantity || 1);
        const p = Number(it.price || 0);
        productAgg[key].sales += q;
        productAgg[key].revenue += p * q;
      });
    });

    const topProducts = Object.values(productAgg)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    // Top customers by delivered spend
    const userMap = new Map(allUsers.map((u) => [String(u.id), u]));
    const customerAgg = {};
    deliveredOrders.forEach((order) => {
      if (!order.user_id) return;
      const uid = String(order.user_id);
      const u = userMap.get(uid);
      if (!customerAgg[uid]) {
        customerAgg[uid] = {
          id: uid,
          name: u?.name || 'Customer',
          email: u?.email || '',
          orders: 0,
          spent: 0,
        };
      }
      customerAgg[uid].orders += 1;
      customerAgg[uid].spent += Number(order.total || 0);
    });

    const topCustomers = Object.values(customerAgg)
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 5);

    return NextResponse.json({
      topProducts,
      topCustomers,
      trends: {
        salesGrowth: pctChange(curSales, prevSales),
        orderGrowth: pctChange(curOrders, prevOrders),
        customerGrowth: pctChange(curUsers, prevUsers),
      },
      averageOrderValue,
    });
  } catch (error) {
    console.error('Intelligence error:', error);
    return NextResponse.json({ error: 'Failed to fetch intelligence data' }, { status: 500 });
  }
}
