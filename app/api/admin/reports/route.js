import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import { adminSupabase as supabase, getExcludedVisitorIds } from '@/lib/dbExplorer';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const days = parseInt(searchParams.get('days')) || 30;

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    const startDateISO = startDate.toISOString();

    let visitorsQuery = supabase
      .from('page_views')
      .select('visitor_id', { count: 'exact', head: true })
      .gte('created_at', startDateISO);

    const excludedVisitorIds = getExcludedVisitorIds();
    if (excludedVisitorIds.length > 0) {
      visitorsQuery = visitorsQuery.not('visitor_id', 'in', `(${excludedVisitorIds.join(',')})`);
    }

    const [ordersRes, visitorsRes, productsRes, usersRes, categoriesRes] = await Promise.all([
      supabase
        .from('orders')
        .select('id, order_number, total, status, created_at, user_id, items')
        .gte('created_at', startDateISO)
        .order('created_at', { ascending: false }),
      visitorsQuery,
      supabase
        .from('products')
        .select('id, name, category, sellingPrice, price, stock, stockQuantity, sold_count, status')
        .order('sold_count', { ascending: false })
        .limit(200),
      supabase
        .from('users')
        .select('id, name, email, phone, role, status, created_at')
        .order('created_at', { ascending: false })
        .limit(200),
      supabase
        .from('categories')
        .select('id, name, slug, status')
        .eq('status', 'active')
        .not('slug', 'in', '("system-category-layout","system-flash-sale-config","system-quick-channels","system-zoho-mail")'),
    ]);

    if (ordersRes.error) throw ordersRes.error;
    if (visitorsRes.error) throw visitorsRes.error;

    const orders = ordersRes.data || [];
    const totalOrders = orders.length;
    const deliveredOrders = orders.filter(
      (order) => String(order.status || '').trim().toLowerCase() === 'delivered'
    );
    const totalRevenue = deliveredOrders.reduce((sum, order) => sum + (Number(order.total) || 0), 0);
    const averageOrderValue = deliveredOrders.length > 0 ? totalRevenue / deliveredOrders.length : 0;

    const uniqueBuyers = new Set(orders.map((o) => o.user_id).filter(Boolean)).size;
    const uniqueVisitors = visitorsRes.count || 0;
    const conversionRate = uniqueVisitors > 0 ? ((uniqueBuyers / uniqueVisitors) * 100).toFixed(2) : 0;

    const products = productsRes.data || [];
    const categories = categoriesRes.data || [];
    const users = (usersRes.data || []).filter((u) => (u.role || 'customer') === 'customer');

    const catCountMap = {};
    products.forEach((p) => {
      const cat = p.category || 'Uncategorized';
      catCountMap[cat] = (catCountMap[cat] || 0) + 1;
    });

    const categoryRows = categories.map((c) => ({
      name: c.name,
      slug: c.slug,
      productCount: catCountMap[c.id] || catCountMap[c.name] || catCountMap[c.slug] || 0,
    }));

    return NextResponse.json({
      success: true,
      data: {
        totalRevenue,
        totalOrders,
        averageOrderValue,
        conversionRate,
        orders,
        products: products.map((p) => ({
          name: p.name,
          price: Number(p.sellingPrice || p.price || 0),
          stock: Number(p.stockQuantity ?? p.stock ?? 0),
          sold: Number(p.sold_count || 0),
          status: p.status || 'active',
        })),
        customers: users.map((u) => ({
          name: u.name || 'Customer',
          email: u.email || '',
          phone: u.phone || '',
          status: u.status || 'active',
          joined: u.created_at,
        })),
        categories: categoryRows,
      },
    });
  } catch (error) {
    console.error('Failed to fetch report data:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
