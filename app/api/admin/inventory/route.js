import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { checkAdminAccess, ROLES } from '@/lib/auth';
import { adminSupabase } from '@/lib/dbExplorer';
import { logActivity } from '@/lib/logger';
import { clearCache, clearCacheByPrefix } from '@/lib/api-cache';
import connectMongo from '@/lib/mongodb';
import { InventoryThreshold } from '@/lib/models';

export const dynamic = 'force-dynamic';

const DEFAULT_THRESHOLD = 5;

function bustProductCaches() {
  try {
    clearCache('home:v1');
    clearCache('home:v2');
    clearCacheByPrefix('products:');
    revalidatePath('/', 'layout');
    revalidatePath('/shop');
  } catch {
    // ignore outside request context
  }
}

function resolveCategoryName(catValue, catLookup) {
  if (!catValue) return 'Uncategorized';
  const raw = typeof catValue === 'object' ? (catValue.id || catValue.slug || catValue.name || '') : String(catValue);
  return catLookup.get(raw.toLowerCase()) || raw;
}

export async function GET(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR, ROLES.ORDER_MANAGER, ROLES.MODERATOR]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.error === 'No token found' ? 401 : 403 });
    }

    await connectMongo();

    const [{ data: products, error: prodErr }, { data: categories }, thresholds] = await Promise.all([
      adminSupabase
        .from('products')
        .select('id, name, sku, category, category_slug, stockQuantity, stock, stockStatus, sellingPrice, price, regularPrice, isActive, featuredImage')
        .order('created_at', { ascending: false }),
      adminSupabase
        .from('categories')
        .select('id, name, slug')
        .not('slug', 'like', 'system-%'),
      InventoryThreshold.find({}).lean(),
    ]);

    if (prodErr) throw prodErr;

    const catLookup = new Map();
    for (const c of categories || []) {
      if (c.id) catLookup.set(String(c.id).toLowerCase(), c.name);
      if (c.slug) catLookup.set(String(c.slug).toLowerCase(), c.name);
      if (c.name) catLookup.set(String(c.name).toLowerCase(), c.name);
    }

    const thresholdMap = new Map();
    for (const t of thresholds || []) {
      thresholdMap.set(String(t.product_id), Number(t.low_stock_threshold ?? DEFAULT_THRESHOLD));
    }

    const enriched = (products || []).map((p) => {
      const qty = Math.max(0, Number(p.stockQuantity ?? p.stock ?? 0) || 0);
      const threshold = thresholdMap.has(String(p.id)) ? thresholdMap.get(String(p.id)) : DEFAULT_THRESHOLD;
      const price = Number(p.sellingPrice || p.price || p.regularPrice || 0) || 0;
      const rawStatus = String(p.stockStatus || (qty <= 0 ? 'out_of_stock' : 'in_stock'));
      const isPreorder = rawStatus.toLowerCase().includes('pre');
      const isOut = qty <= 0 && !isPreorder;
      const isLow = !isPreorder && qty <= threshold;

      return {
        id: String(p.id),
        name: p.name,
        sku: p.sku || '—',
        category: p.category || '',
        category_name: resolveCategoryName(p.category || p.category_slug, catLookup),
        featuredImage: p.featuredImage || '',
        stock_quantity: qty,
        low_stock_threshold: threshold,
        stock_status: rawStatus,
        price,
        stock_value: qty * price,
        is_low_stock: isLow,
        is_out_of_stock: isOut,
        is_preorder: isPreorder,
      };
    });

    // Global summary cards
    const summary = {
      totalSKUs: enriched.length,
      lowStockCount: enriched.filter((i) => i.is_low_stock).length,
      outOfStockCount: enriched.filter((i) => i.is_out_of_stock).length,
      preorderCount: enriched.filter((i) => i.is_preorder).length,
      totalStockValue: Math.round(enriched.reduce((sum, i) => sum + i.stock_value, 0)),
    };

    // Filters & sorting
    const { searchParams } = new URL(request.url);
    const tab = searchParams.get('tab') || 'all';
    const category = searchParams.get('category') || 'all';
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const sort = searchParams.get('sort') || 'stock_asc';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '25', 10) || 25, 1), 100);

    let filtered = enriched;

    if (tab === 'low_stock') {
      filtered = filtered.filter((i) => i.is_low_stock);
    } else if (tab === 'out_of_stock') {
      filtered = filtered.filter((i) => i.is_out_of_stock);
    } else if (tab === 'pre_order') {
      filtered = filtered.filter((i) => i.is_preorder);
    }

    if (category !== 'all') {
      const catLower = category.toLowerCase();
      filtered = filtered.filter(
        (i) => String(i.category).toLowerCase() === catLower || i.category_name.toLowerCase() === catLower
      );
    }

    if (q) {
      filtered = filtered.filter(
        (i) => i.name.toLowerCase().includes(q) || String(i.sku).toLowerCase().includes(q)
      );
    }

    if (sort === 'stock_asc') {
      filtered = [...filtered].sort((a, b) => a.stock_quantity - b.stock_quantity);
    } else if (sort === 'stock_desc') {
      filtered = [...filtered].sort((a, b) => b.stock_quantity - a.stock_quantity);
    } else if (sort === 'name_asc') {
      filtered = [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    }

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const paged = filtered.slice((page - 1) * limit, page * limit);

    return NextResponse.json({
      success: true,
      summary,
      categories: (categories || []).map((c) => ({ id: c.id, name: c.name, slug: c.slug })),
      items: paged,
      pagination: { page, limit, total, totalPages },
    });
  } catch (error) {
    console.error('[Admin Inventory GET] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load inventory' }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR, ROLES.ORDER_MANAGER]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.error === 'No token found' ? 401 : 403 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
    }

    await connectMongo();
    const actor = auth.user?.username || auth.user?.email || String(auth.user?.id || 'admin');

    const ids = Array.isArray(body.ids) && body.ids.length > 0
      ? body.ids.map(String)
      : body.id
        ? [String(body.id)]
        : [];

    if (ids.length === 0) {
      return NextResponse.json({ success: false, error: 'Product id or ids required' }, { status: 400 });
    }

    const { data: existingRows, error: fetchErr } = await adminSupabase
      .from('products')
      .select('id, name, sku, stockQuantity, stock, stockStatus')
      .in('id', ids);

    if (fetchErr) throw fetchErr;
    if (!existingRows || existingRows.length === 0) {
      return NextResponse.json({ success: false, error: 'Matching product(s) not found' }, { status: 404 });
    }

    const hasQtyUpdate = body.stock_quantity !== undefined && body.stock_quantity !== '';
    const qtyInput = hasQtyUpdate ? parseInt(body.stock_quantity, 10) : null;
    if (hasQtyUpdate && Number.isNaN(qtyInput)) {
      return NextResponse.json({ success: false, error: 'stock_quantity must be an integer' }, { status: 400 });
    }

    const hasThreshUpdate = body.low_stock_threshold !== undefined && body.low_stock_threshold !== '';
    const threshInput = hasThreshUpdate ? Math.max(0, parseInt(body.low_stock_threshold, 10) || 0) : null;

    const explicitStatus = ['in_stock', 'out_of_stock', 'pre_order'].includes(body.stock_status)
      ? body.stock_status
      : null;

    const mode = body.mode === 'delta' ? 'delta' : 'set';
    const updatedItems = [];

    for (const row of existingRows) {
      const currentQty = Number(row.stockQuantity ?? row.stock ?? 0) || 0;
      const nextQty = hasQtyUpdate
        ? Math.max(0, mode === 'delta' ? currentQty + qtyInput : qtyInput)
        : currentQty;

      const nextStatus = explicitStatus || (row.stockStatus === 'pre_order' && !hasQtyUpdate ? 'pre_order' : (nextQty <= 0 ? 'out_of_stock' : 'in_stock'));

      if (hasQtyUpdate || explicitStatus) {
        const { error: upErr } = await adminSupabase
          .from('products')
          .update({
            stockQuantity: nextQty,
            stock: nextQty,
            stockStatus: nextStatus,
            updated_at: new Date().toISOString(),
          })
          .eq('id', row.id);
        if (upErr) throw upErr;
      }

      if (hasThreshUpdate) {
        await InventoryThreshold.findOneAndUpdate(
          { product_id: String(row.id) },
          { $set: { low_stock_threshold: threshInput, updated_by: actor } },
          { upsert: true, new: true }
        );
      }

      updatedItems.push({
        id: row.id,
        name: row.name,
        beforeStock: currentQty,
        afterStock: nextQty,
        stockStatus: nextStatus,
        lowStockThreshold: hasThreshUpdate ? threshInput : undefined,
      });
    }

    bustProductCaches();

    await logActivity({
      action: ids.length > 1 ? 'INVENTORY_BULK_UPDATE' : 'INVENTORY_UPDATE',
      category: 'products',
      severity: 'info',
      targetType: 'product',
      targetId: ids.length === 1 ? ids[0] : `${ids.length}_products`,
      description:
        ids.length === 1
          ? `Updated inventory for "${existingRows[0].name}" (stock: ${updatedItems[0].afterStock})`
          : `Bulk updated inventory for ${updatedItems.length} product(s)`,
      afterData: updatedItems.slice(0, 10),
      req: request,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      updatedCount: updatedItems.length,
      items: updatedItems,
    });
  } catch (error) {
    console.error('[Admin Inventory PATCH] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update inventory' }, { status: 500 });
  }
}
