import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_NUM_RE = /^ORD-[A-Z0-9-]{4,40}$/i;

function resolveVariantAndStock(product, orderedItem) {
  let variants = product?.variants;
  if (typeof variants === 'string') {
    try {
      variants = JSON.parse(variants);
    } catch (_) {
      variants = [];
    }
  }
  if (!Array.isArray(variants)) variants = [];

  const targetSku = orderedItem.variantSku || orderedItem.sku || null;
  let attrs =
    orderedItem.selectedAttributes ||
    orderedItem.attributes ||
    orderedItem.variantData?.selectedAttributes ||
    null;
  if (typeof attrs === 'string') {
    try {
      attrs = JSON.parse(attrs);
    } catch (_) {
      attrs = null;
    }
  }

  let matchedVariant = null;
  if (variants.length > 0) {
    if (targetSku) {
      matchedVariant = variants.find((v) => v.sku === targetSku) || null;
    }
    if (!matchedVariant && attrs && typeof attrs === 'object') {
      matchedVariant =
        variants.find((v) => {
          const comb = v.combination || v.attributes || v.selectedAttributes || {};
          return Object.entries(attrs).every(
            ([k, val]) => String(comb[k] || '').toLowerCase() === String(val || '').toLowerCase()
          );
        }) || null;
    }
  }

  const currentPrice = Number(
    matchedVariant?.price ??
      matchedVariant?.sellingPrice ??
      product.sellingPrice ??
      product.price ??
      orderedItem.price ??
      0
  );

  let availableStock = Number(product.stockQuantity ?? product.stock ?? 0);
  if (matchedVariant && matchedVariant.stock !== undefined && matchedVariant.stock !== null) {
    availableStock = Number(matchedVariant.stock);
  }
  if (product.stockStatus === 'out_of_stock' || product.isActive === false || product.status === 'inactive') {
    availableStock = 0;
  }

  return {
    currentPrice,
    availableStock: Math.max(0, availableStock),
    matchedVariant,
    resolvedAttrs: attrs,
  };
}

// POST /api/orders/reorder — Verify current price & stock before re-adding to user's cart
export async function POST(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const cleanOrderId = String(body?.orderId || body?.orderNumber || '').trim();
    if (!cleanOrderId || (!UUID_RE.test(cleanOrderId) && !ORDER_NUM_RE.test(cleanOrderId))) {
      return NextResponse.json({ success: false, error: 'Valid order ID is required.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const userId = tokenData.id;

    let orderQuery = supabase.from('orders').select('*').eq('user_id', userId);
    if (ORDER_NUM_RE.test(cleanOrderId)) {
      orderQuery = orderQuery.eq('order_number', cleanOrderId);
    } else {
      orderQuery = orderQuery.eq('id', cleanOrderId);
    }

    const { data: order, error: orderErr } = await orderQuery.maybeSingle();
    if (orderErr || !order) {
      return NextResponse.json({ success: false, error: 'Order not found.' }, { status: 404 });
    }

    const orderItems = Array.isArray(order.items) ? order.items : [];
    if (orderItems.length === 0) {
      return NextResponse.json({ success: false, error: 'This order contains no items to reorder.' }, { status: 400 });
    }

    const cartKey = `user_${userId}`;
    const { data: existingCart } = await supabase
      .from('carts')
      .select('items')
      .eq('session_id', cartKey)
      .maybeSingle();

    const updatedCartItems = Array.isArray(existingCart?.items) ? [...existingCart.items] : [];
    const results = [];

    for (const orderedItem of orderItems) {
      const prodId = orderedItem.productId || orderedItem.product?._id || orderedItem.product?.id || orderedItem.id || orderedItem._id;
      const requestedQty = Math.max(1, Number(orderedItem.quantity || orderedItem.qty || 1));
      const oldPrice = Number(orderedItem.price || orderedItem.sellingPrice || 0);
      const itemName = orderedItem.name || orderedItem.title || 'Product';

      let product = null;
      if (prodId && UUID_RE.test(String(prodId))) {
        const { data: byId } = await supabase.from('products').select('*').eq('id', String(prodId)).maybeSingle();
        product = byId;
      }
      if (!product && itemName) {
        const { data: byName } = await supabase
          .from('products')
          .select('*')
          .ilike('name', itemName.trim())
          .limit(1)
          .maybeSingle();
        product = byName;
      }

      if (!product) {
        results.push({
          name: itemName,
          status: 'unavailable',
          reason: 'Product is no longer available.',
        });
        continue;
      }

      const { currentPrice, availableStock, matchedVariant, resolvedAttrs } = resolveVariantAndStock(
        product,
        orderedItem
      );

      if (availableStock <= 0) {
        results.push({
          name: product.name,
          status: 'out_of_stock',
          oldPrice,
          currentPrice,
          reason: 'Currently out of stock.',
        });
        continue;
      }

      const variantSku = matchedVariant?.sku || orderedItem.variantSku || orderedItem.sku || null;
      const existingIdx = updatedCartItems.findIndex((ci) => {
        const ciProdId = ci.product?._id || ci.product?.id || ci.productId || ci.id;
        if (String(ciProdId) !== String(product.id)) return false;
        const ciSku = ci.variantSku || ci.variantData?.variantSku || null;
        if (variantSku || ciSku) return ciSku === variantSku;
        return true;
      });

      const currentInCartQty = existingIdx > -1 ? Number(updatedCartItems[existingIdx].quantity || 0) : 0;
      const maxAddable = Math.max(0, availableStock - currentInCartQty);
      const finalAddQty = Math.min(requestedQty, maxAddable);

      if (finalAddQty <= 0) {
        results.push({
          name: product.name,
          status: 'stock_limit',
          oldPrice,
          currentPrice,
          availableStock,
          reason: `Maximum available stock (${availableStock}) is already in your bag.`,
        });
        continue;
      }

      const variantTitle =
        orderedItem.variantTitle ||
        (resolvedAttrs && typeof resolvedAttrs === 'object'
          ? Object.entries(resolvedAttrs)
              .map(([k, v]) => `${k}: ${v}`)
              .join(' • ')
          : null);

      const variantImage =
        matchedVariant?.image ||
        orderedItem.image ||
        product.featuredImage ||
        (Array.isArray(product.images) ? product.images[0] : null) ||
        '/placeholder.png';

      if (existingIdx > -1) {
        updatedCartItems[existingIdx] = {
          ...updatedCartItems[existingIdx],
          quantity: currentInCartQty + finalAddQty,
          variantPrice: currentPrice,
        };
      } else {
        updatedCartItems.push({
          product: {
            ...product,
            _id: product.id,
          },
          quantity: finalAddQty,
          variantSku,
          variantPrice: currentPrice,
          variantImage,
          variantData: {
            variantSku,
            selectedAttributes: resolvedAttrs,
            variantPrice: currentPrice,
            variantImage,
            variantTitle,
          },
        });
      }

      results.push({
        name: product.name,
        status: finalAddQty < requestedQty ? 'adjusted_qty' : 'added',
        requestedQty,
        addedQty: finalAddQty,
        availableStock,
        oldPrice,
        currentPrice,
        priceChanged: oldPrice > 0 && currentPrice !== oldPrice,
      });
    }

    const addedOrAdjusted = results.filter((r) => r.status === 'added' || r.status === 'adjusted_qty');

    if (addedOrAdjusted.length > 0) {
      const { error: upsertErr } = await supabase
        .from('carts')
        .upsert({ session_id: cartKey, items: updatedCartItems }, { onConflict: 'session_id' });
      if (upsertErr) {
        console.error('[Reorder] Cart upsert error:', upsertErr);
        return NextResponse.json({ success: false, error: 'Unable to update shopping bag.' }, { status: 500 });
      }
    }

    return NextResponse.json({
      success: addedOrAdjusted.length > 0,
      summary: {
        addedCount: results.filter((r) => r.status === 'added').length,
        adjustedCount: results.filter((r) => r.status === 'adjusted_qty').length,
        unavailableCount: results.filter((r) => r.status === 'out_of_stock' || r.status === 'unavailable' || r.status === 'stock_limit').length,
        priceChangedCount: results.filter((r) => r.priceChanged).length,
        items: results,
      },
      cartItems: updatedCartItems,
    });
  } catch (error) {
    console.error('[Reorder] POST error:', error);
    return NextResponse.json({ success: false, error: 'Failed to process reorder.' }, { status: 500 });
  }
}
