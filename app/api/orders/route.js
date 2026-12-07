import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import { revalidatePath, revalidateTag } from 'next/cache';
import { clearCacheByPrefix } from '@/lib/api-cache';
import { logActivity, maskName } from '@/lib/logger';
import { sendOrderConfirmationEmail, resolveOrderCustomerEmail } from '@/lib/email';
import connectMongo from '@/lib/mongodb';
import { ShippingZone, ShippingMethod, ShippingSetting } from '@/lib/models';
import {
  calculateShippingBreakdown,
  FALLBACK_SHIPPING_ZONES,
  FALLBACK_SHIPPING_METHODS,
  DEFAULT_SHIPPING_SETTINGS,
} from '@/lib/shippingCalc';

export const dynamic = 'force-dynamic';

const getSupabaseClient = () => {
  return getSupabaseAdmin();
};

const PROCESSING_STATUSES = new Set(['pending', 'confirmed', 'processing', 'shipped']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveAuthoritativeShipping(shipping, subtotal, requestedMethodId = '') {
  let zones = FALLBACK_SHIPPING_ZONES;
  let methods = FALLBACK_SHIPPING_METHODS;
  let settings = { ...DEFAULT_SHIPPING_SETTINGS };
  let rawRequestedMethod = null;

  try {
    await connectMongo();
    const [dbZones, dbMethods, dbSettings] = await Promise.all([
      ShippingZone.find({ isActive: { $ne: false } }).sort({ sortOrder: 1, createdAt: 1 }).lean(),
      ShippingMethod.find({}).sort({ sortOrder: 1, createdAt: 1 }).lean(),
      ShippingSetting.findOne({ key: 'default' }).lean(),
    ]);
    if (Array.isArray(dbZones) && dbZones.length > 0) {
      zones = dbZones.map((z) => ({ ...z, id: String(z._id) }));
    }
    if (Array.isArray(dbMethods) && dbMethods.length > 0) {
      methods = dbMethods.map((m) => ({ ...m, id: String(m._id) }));
      if (requestedMethodId) {
        const reqLower = String(requestedMethodId).trim().toLowerCase();
        rawRequestedMethod = methods.find(
          (m) => m.id === String(requestedMethodId).trim() || String(m.name || '').toLowerCase() === reqLower
        );
      }
    }
    if (dbSettings) {
      settings = {
        freeShippingThreshold: Number(dbSettings.freeShippingThreshold || 0),
        codEnabled: dbSettings.codEnabled !== false,
        pickupEnabled: dbSettings.pickupEnabled !== false,
        returnWindowDays: Number(dbSettings.returnWindowDays ?? 7),
      };
    }
  } catch (err) {
    console.warn('[Orders] Shipping lookup fallback:', err?.message || err);
  }

  if (rawRequestedMethod) {
    if (rawRequestedMethod.isActive === false) {
      return { error: `"${rawRequestedMethod.name}" is currently unavailable.` };
    }
    if (rawRequestedMethod.type === 'local_pickup' && settings.pickupEnabled === false) {
      return { error: 'Store pickup is currently disabled.' };
    }
    const minOrder = Number(rawRequestedMethod.minimumOrderAmount || 0);
    if (minOrder > 0 && subtotal < minOrder) {
      return { error: `Minimum order of ৳${minOrder} is required for ${rawRequestedMethod.name}.` };
    }
  }

  const breakdown = calculateShippingBreakdown({
    zones,
    methods,
    settings,
    district: shipping?.district || '',
    division: shipping?.division || '',
    subtotal,
    selectedMethodId: requestedMethodId,
  });

  return { breakdown, settings };
}

function resolveProductVariantMatch(product, orderedItem) {
  let variants = product?.variants;
  if (typeof variants === 'string') {
    try { variants = JSON.parse(variants); } catch { variants = []; }
  }
  if (!Array.isArray(variants)) variants = [];

  const targetSku = orderedItem.variantSku || orderedItem.sku || null;
  let attrs = orderedItem.selectedAttributes || orderedItem.attributes || orderedItem.variantData?.selectedAttributes || null;
  if (typeof attrs === 'string') {
    try { attrs = JSON.parse(attrs); } catch { attrs = null; }
  }

  let matchedIdx = -1;
  if (variants.length > 0) {
    if (targetSku) {
      matchedIdx = variants.findIndex((v) => v?.sku && String(v.sku) === String(targetSku));
    }
    if (matchedIdx === -1 && attrs && typeof attrs === 'object' && Object.keys(attrs).length > 0) {
      matchedIdx = variants.findIndex((v) => {
        const comb = v?.combination || v?.attributes || v?.selectedAttributes || {};
        return Object.entries(attrs).every(
          ([k, val]) => String(comb[k] || '').toLowerCase() === String(val || '').toLowerCase()
        );
      });
    }
  }

  const matchedVariant = matchedIdx >= 0 ? variants[matchedIdx] : null;
  return { variants, matchedIdx, matchedVariant };
}

export async function POST(req) {
  try {
    // Support both authenticated users and guest checkout
    const tokenData = await verifyUserToken(req);
    const userId = tokenData?.id || null;

    const supabase = getSupabaseClient();
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid order payload' }, { status: 400 });
    }

    const { items, shipping, payment, couponCode, deliveryMethodId, deliveryMethodName } = body;
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Your order contains no items.' }, { status: 400 });
    }
    if (!shipping?.fullName?.trim() || !shipping?.phone?.trim() || !shipping?.address?.trim() || !shipping?.district?.trim()) {
      return NextResponse.json({ error: 'Full name, phone, district, and delivery address are required.' }, { status: 400 });
    }

    // Resolve and verify every ordered item against live Supabase product catalog
    const normalizedItems = [];
    const productUpdates = [];
    let serverSubtotal = 0;

    for (const it of items) {
      const qty = Math.min(99, Math.max(1, parseInt(it?.quantity || it?.qty || 1, 10) || 1));
      const rawId = it?.productId || it?.product?._id || it?.product?.id || it?.id || it?._id;
      const cleanId = rawId && typeof rawId === 'string' && UUID_RE.test(rawId.trim()) ? rawId.trim() : null;

      let prod = null;
      if (cleanId) {
        const { data: pById } = await supabase.from('products').select('*').eq('id', cleanId).maybeSingle();
        prod = pById;
      }
      if (!prod && it?.name) {
        const { data: pByName } = await supabase
          .from('products')
          .select('*')
          .ilike('name', String(it.name).trim())
          .limit(1)
          .maybeSingle();
        prod = pByName;
      }

      if (!prod) {
        return NextResponse.json(
          { error: `Item "${it?.name || 'Product'}" is no longer available.` },
          { status: 400 }
        );
      }

      if (prod.isActive === false || prod.status === 'inactive') {
        return NextResponse.json(
          { error: `"${prod.name}" is currently unavailable.` },
          { status: 400 }
        );
      }

      const { variants, matchedIdx, matchedVariant } = resolveProductVariantMatch(prod, it);
      const variantActive = !matchedVariant || matchedVariant.status !== 'inactive';
      if (!variantActive) {
        return NextResponse.json({ error: `Selected option for "${prod.name}" is unavailable.` }, { status: 400 });
      }

      const variantStock =
        matchedVariant && matchedVariant.stock !== undefined && matchedVariant.stock !== null
          ? Number(matchedVariant.stock)
          : null;
      const baseStock =
        prod.stockQuantity !== null && prod.stockQuantity !== undefined
          ? Number(prod.stockQuantity)
          : prod.stock !== null && prod.stock !== undefined
          ? Number(prod.stock)
          : null;

      if (prod.stockStatus === 'out_of_stock') {
        return NextResponse.json({ error: `"${prod.name}" is currently out of stock.` }, { status: 400 });
      }
      if (variantStock !== null && variantStock < qty) {
        return NextResponse.json(
          { error: `Only ${Math.max(0, variantStock)} unit(s) left for "${prod.name}".` },
          { status: 400 }
        );
      }
      if (variantStock === null && baseStock !== null && baseStock < qty) {
        return NextResponse.json(
          { error: `Only ${Math.max(0, baseStock)} unit(s) left for "${prod.name}".` },
          { status: 400 }
        );
      }

      const rawVariantPrice =
        matchedVariant && Number(matchedVariant.discountPrice || 0) > 0
          ? Number(matchedVariant.discountPrice)
          : matchedVariant && Number(matchedVariant.price || matchedVariant.sellingPrice || 0) > 0
          ? Number(matchedVariant.price || matchedVariant.sellingPrice)
          : null;

      const unitPrice = Math.max(
        0,
        Number(rawVariantPrice ?? prod.sellingPrice ?? prod.price ?? prod.regularPrice ?? 0)
      );

      serverSubtotal += unitPrice * qty;

      const safeImage =
        it?.image ||
        matchedVariant?.images?.[0] ||
        prod.featuredImage ||
        (Array.isArray(prod.images) ? prod.images[0] : '') ||
        '';

      normalizedItems.push({
        id: prod.id,
        productId: prod.id,
        product: prod.id,
        name: prod.name,
        quantity: qty,
        price: unitPrice,
        image: safeImage,
        variantSku: it?.variantSku || matchedVariant?.sku || prod.sku || null,
        selectedAttributes: it?.selectedAttributes || matchedVariant?.combination || null,
        variantTitle: it?.variantTitle || null,
      });

      productUpdates.push({ prod, variants, matchedIdx, qty });
    }

    serverSubtotal = Math.round(serverSubtotal);
    const shippingResolution = await resolveAuthoritativeShipping(
      shipping,
      serverSubtotal,
      deliveryMethodId || deliveryMethodName || ''
    );
    if (shippingResolution.error) {
      return NextResponse.json({ error: shippingResolution.error }, { status: 400 });
    }
    if (payment?.method !== 'bkash' && shippingResolution.settings?.codEnabled === false) {
      return NextResponse.json(
        { error: 'Cash on delivery is currently disabled. Please pay via bKash.' },
        { status: 400 }
      );
    }
    const { breakdown: shippingBreakdown } = shippingResolution;
    const serverShipping = shippingBreakdown.cost;
    const serverTax = 0;

    // Generate a unique Order Number (E.g. ORD-489123)
    const orderNumber = 'ORD-' + Math.floor(100000 + Math.random() * 900000);

    let discountAmount = 0;
    let verifiedTotal = serverSubtotal + serverShipping + serverTax;

    // Secure backend validation of coupon code against serverSubtotal
    if (couponCode && String(couponCode).trim()) {
      const cleanCode = String(couponCode).trim().toUpperCase();
      const { data: coupon, error: couponError } = await supabase
        .from('coupons')
        .select('*')
        .eq('code', cleanCode)
        .single();

      if (couponError || !coupon) {
        return NextResponse.json({ error: 'Invalid coupon code' }, { status: 400 });
      }

      const now = new Date();
      if (coupon.status !== 'active') {
        return NextResponse.json({ error: 'Coupon is not active' }, { status: 400 });
      }
      if (coupon.start_date && new Date(coupon.start_date) > now) {
        return NextResponse.json({ error: 'Coupon activation date has not reached yet' }, { status: 400 });
      }
      if (coupon.end_date && new Date(coupon.end_date) < now) {
        return NextResponse.json({ error: 'Coupon has expired' }, { status: 400 });
      }
      if (coupon.usage_limit !== null && (coupon.used_count || 0) >= coupon.usage_limit) {
        return NextResponse.json({ error: 'Coupon usage limit has been reached' }, { status: 400 });
      }
      if (userId && coupon.user_usage_limit !== null && coupon.user_usage_limit !== undefined) {
        const { count: usedByUser } = await supabase
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId)
          .eq('coupon_code', cleanCode)
          .neq('status', 'cancelled');
        if ((usedByUser || 0) >= Number(coupon.user_usage_limit)) {
          return NextResponse.json({ error: 'You have already reached the usage limit for this coupon.' }, { status: 400 });
        }
      }
      if (serverSubtotal < (coupon.min_order_amount || 0)) {
        return NextResponse.json({ error: `Minimum order amount not met (min: ৳${coupon.min_order_amount})` }, { status: 400 });
      }

      if (coupon.discount_type === 'percentage') {
        discountAmount = Math.round(serverSubtotal * (Number(coupon.discount_value || 0) / 100));
      } else {
        discountAmount = Math.round(Number(coupon.discount_value || 0));
      }

      if (coupon.max_discount_amount && discountAmount > Number(coupon.max_discount_amount)) {
        discountAmount = Number(coupon.max_discount_amount);
      }
      if (discountAmount > serverSubtotal) {
        discountAmount = serverSubtotal;
      }

      verifiedTotal = Math.max(0, verifiedTotal - discountAmount);

      const { error: updateCouponError } = await supabase
        .from('coupons')
        .update({ used_count: (coupon.used_count || 0) + 1 })
        .eq('id', coupon.id);

      if (updateCouponError) {
        console.error('[Orders] Failed to update coupon usage count:', updateCouponError.message);
      }
    }

    const { data, error } = await supabase
      .from('orders')
      .insert([
        {
          user_id: userId,
          order_number: orderNumber,
          items: normalizedItems,
          shipping_address: {
            ...shipping,
            transactionId: payment?.transactionId,
            deliveryMethodId: shippingBreakdown.method?.id || null,
            deliveryMethodName: shippingBreakdown.method?.name || null,
            deliveryMethodType: shippingBreakdown.method?.type || null,
            deliveryZoneName: shippingBreakdown.zoneName || null,
          },
          payment_method: payment?.method === 'bkash' ? 'bkash' : 'cod',
          payment_status: payment?.status || 'unpaid',
          subtotal: serverSubtotal,
          shipping_cost: serverShipping,
          tax: serverTax,
          total: Math.max(0, Math.round(verifiedTotal)),
          status: 'pending',
          coupon_code: couponCode?.trim()?.toUpperCase() || null,
          discount: discountAmount,
        },
      ])
      .select()
      .single();

    if (error) throw error;

    // Aggregate sold_count & inventory updates by product ID so multi-variant items in one order never overwrite each other
    const aggregatedUpdates = new Map();
    for (const entry of productUpdates) {
      const { prod, variants, matchedIdx, qty } = entry;
      const pid = String(prod.id);
      if (!aggregatedUpdates.has(pid)) {
        aggregatedUpdates.set(pid, {
          prod,
          variants: Array.isArray(variants) ? variants.map((v) => ({ ...v })) : [],
          totalQty: 0,
        });
      }
      const bucket = aggregatedUpdates.get(pid);
      bucket.totalQty += qty;
      if (matchedIdx >= 0 && bucket.variants[matchedIdx]) {
        const currVarStock = Number(bucket.variants[matchedIdx].stock);
        if (Number.isFinite(currVarStock)) {
          bucket.variants[matchedIdx] = {
            ...bucket.variants[matchedIdx],
            stock: Math.max(0, currVarStock - qty),
          };
        }
      }
    }

    const touchedSlugs = [];
    for (const bucket of aggregatedUpdates.values()) {
      const { prod, variants, totalQty } = bucket;
      try {
        const updatePayload = {
          sold_count: (Number(prod.sold_count) || 0) + totalQty,
        };
        if (prod.stockQuantity !== null && prod.stockQuantity !== undefined) {
          updatePayload.stockQuantity = Math.max(0, Number(prod.stockQuantity) - totalQty);
        }
        if (prod.stock !== null && prod.stock !== undefined) {
          updatePayload.stock = Math.max(0, Number(prod.stock) - totalQty);
        }
        if (variants.length > 0) {
          updatePayload.variants = variants;
        }
        await supabase.from('products').update(updatePayload).eq('id', prod.id);
        if (prod.slug) touchedSlugs.push(prod.slug);
      } catch (soldErr) {
        console.error('[Orders] Failed to update stock/sold_count for product:', prod.id, soldErr);
      }
    }

    const newOrder = { ...data, _id: data.id, orderNumber: data.order_number };

    // Refresh homepage, shop & product pages so updated sold_count/stock appears immediately
    try {
      clearCacheByPrefix('products');
      revalidatePath('/');
      revalidatePath('/shop');
      for (const s of touchedSlugs) {
        revalidatePath(`/product/${encodeURIComponent(s)}`);
      }
      revalidateTag('homepage-data');
    } catch (_) {}

    // Send order confirmation email (fire-and-forget so checkout stays fast)
    resolveOrderCustomerEmail(supabase, newOrder)
      .then((customerEmail) => (customerEmail ? sendOrderConfirmationEmail(customerEmail, newOrder) : null))
      .catch((emailErr) => console.warn('[Orders] Confirmation email warning:', emailErr?.message || emailErr));

    await logActivity({
      action: 'ORDER_CREATE',
      category: 'orders',
      targetType: 'order',
      targetId: String(data.id),
      actorId: userId || 'guest',
      actorName: userId
        ? shipping?.fullName
          ? maskName(shipping.fullName)
          : `Customer #${String(userId).slice(0, 8)}`
        : 'Guest Customer',
      actorRole: userId ? 'customer' : 'guest',
      description: `Order ${data.order_number} placed (৳${data.total}, ${(data.payment_method || 'cod').toUpperCase()})`,
      afterData: data,
      details: {
        order_number: data.order_number,
        total: data.total,
        status: data.status,
        payment_method: data.payment_method,
        item_count: Array.isArray(items) ? items.length : 0,
      },
      req,
    }).catch(() => {});

    return NextResponse.json({ success: true, order: newOrder }, { status: 201 });
  } catch (error) {
    console.error('[Orders] Order placement error:', error);
    return NextResponse.json({ error: 'Failed to place order. Please try again.' }, { status: 500 });
  }
}

export async function GET(req) {
  try {
    const tokenData = await verifyUserToken(req);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const searchQ = String(searchParams.get('q') || '').trim().toLowerCase();
    const statusFilter = String(searchParams.get('status') || 'all').trim().toLowerCase();
    const pageParam = searchParams.get('page');
    const limitParam = searchParams.get('limit');

    const supabase = getSupabaseClient();
    const userId = tokenData.id;

    // Fetch orders strictly belonging to authenticated user
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    const allOrders = (data || []).map((order) => ({
      ...order,
      _id: order.id,
      orderNumber: order.order_number,
      createdAt: order.created_at,
      amounts: {
        subtotal: order.subtotal,
        shipping: order.shipping_cost,
        tax: order.tax,
        total: order.total,
      },
    }));

    // Compute real stats across all of user's orders
    const stats = allOrders.reduce(
      (acc, order) => {
        const st = String(order.status || 'pending').toLowerCase();
        acc.total += 1;
        if (st === 'delivered') acc.delivered += 1;
        else if (st === 'cancelled') acc.cancelled += 1;
        else if (PROCESSING_STATUSES.has(st)) acc.processing += 1;
        return acc;
      },
      { total: 0, processing: 0, delivered: 0, cancelled: 0 }
    );

    // Filter by status & search query
    let filtered = allOrders;
    if (statusFilter && statusFilter !== 'all') {
      filtered = filtered.filter((order) => {
        const st = String(order.status || 'pending').toLowerCase();
        if (statusFilter === 'processing') return PROCESSING_STATUSES.has(st);
        return st === statusFilter;
      });
    }

    if (searchQ) {
      filtered = filtered.filter((order) => {
        const numMatch = String(order.orderNumber || order.id || '').toLowerCase().includes(searchQ);
        const itemMatch =
          Array.isArray(order.items) &&
          order.items.some((it) => String(it?.name || it?.title || it?.product?.name || '').toLowerCase().includes(searchQ));
        return numMatch || itemMatch;
      });
    }

    // Optional pagination when page param is specified
    if (pageParam !== null) {
      const page = Math.max(1, parseInt(pageParam, 10) || 1);
      const limit = Math.min(25, Math.max(1, parseInt(limitParam || '5', 10) || 5));
      const totalFiltered = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalFiltered / limit));
      const safePage = Math.min(page, totalPages);
      const start = (safePage - 1) * limit;
      const pagedOrders = filtered.slice(start, start + limit);

      return NextResponse.json(
        {
          success: true,
          orders: pagedOrders,
          stats,
          pagination: {
            page: safePage,
            limit,
            total: totalFiltered,
            totalPages,
          },
        },
        { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
      );
    }

    return NextResponse.json(
      {
        success: true,
        orders: filtered,
        stats,
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (error) {
    console.error('[Orders] Fetch orders error:', error);
    return NextResponse.json({ error: 'Failed to fetch orders' }, { status: 500 });
  }
}
