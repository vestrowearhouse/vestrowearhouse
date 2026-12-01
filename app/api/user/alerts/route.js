import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { CustomerProfile } from '@/lib/models';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_ALERT_TYPES = new Set(['price_drop', 'back_in_stock']);

// GET /api/user/alerts — Fetch user's Price Drop & Back in Stock alerts with live Supabase status
export async function GET(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    await connectMongo();
    const doc = await CustomerProfile.findOne({ userId: String(tokenData.id) }).lean();
    const rawAlerts = Array.isArray(doc?.productAlerts) ? doc.productAlerts.filter((a) => a.active !== false) : [];

    if (rawAlerts.length === 0) {
      return NextResponse.json({ success: true, alerts: [] });
    }

    const supabase = getSupabaseAdmin();
    const productIds = Array.from(new Set(rawAlerts.map((a) => String(a.productId)).filter((id) => UUID_RE.test(id))));
    const productMap = new Map();

    if (productIds.length > 0) {
      const { data: products } = await supabase
        .from('products')
        .select('id, name, slug, featuredImage, images, price, sellingPrice, stockQuantity, stock, stockStatus, isActive')
        .in('id', productIds);
      for (const p of products || []) {
        productMap.set(String(p.id), p);
      }
    }

    const alerts = rawAlerts.map((alert) => {
      const live = productMap.get(String(alert.productId));
      const currentPrice = live ? Number(live.sellingPrice || live.price || 0) : Number(alert.initialPrice || 0);
      const stockQty = live ? Number(live.stockQuantity ?? live.stock ?? 0) : 0;
      const inStock = Boolean(live && live.isActive !== false && live.stockStatus !== 'out_of_stock' && stockQty > 0);
      const initialPrice = Number(alert.initialPrice || currentPrice || 0);
      const triggered =
        alert.alertType === 'price_drop'
          ? Boolean(live && initialPrice > 0 && currentPrice < initialPrice)
          : Boolean(alert.alertType === 'back_in_stock' && inStock);

      return {
        productId: String(alert.productId),
        slug: live?.slug || alert.slug || '',
        name: live?.name || alert.name || 'Product',
        image:
          live?.featuredImage ||
          (Array.isArray(live?.images) ? live.images[0] : null) ||
          alert.image ||
          '/placeholder.png',
        alertType: alert.alertType,
        initialPrice,
        currentPrice,
        inStock,
        triggered,
        createdAt: alert.createdAt ? new Date(alert.createdAt).toISOString() : null,
      };
    });

    return NextResponse.json(
      { success: true, alerts },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (error) {
    console.error('[UserAlerts] GET error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load alerts' }, { status: 500 });
  }
}

// POST /api/user/alerts — Opt in to a Price Drop or Back in Stock alert
export async function POST(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 });
    }

    const productId = String(body.productId || '').trim();
    const alertType = String(body.alertType || '').trim();

    if (!UUID_RE.test(productId)) {
      return NextResponse.json({ success: false, error: 'Valid productId is required.' }, { status: 400 });
    }
    if (!VALID_ALERT_TYPES.has(alertType)) {
      return NextResponse.json({ success: false, error: 'Invalid alertType.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: product, error: prodErr } = await supabase
      .from('products')
      .select('id, name, slug, featuredImage, images, price, sellingPrice')
      .eq('id', productId)
      .maybeSingle();

    if (prodErr || !product) {
      return NextResponse.json({ success: false, error: 'Product not found.' }, { status: 404 });
    }

    await connectMongo();
    const userId = String(tokenData.id);
    let doc = await CustomerProfile.findOne({ userId });
    if (!doc) {
      doc = await CustomerProfile.create({ userId, productAlerts: [] });
    }

    const existing = doc.productAlerts.find(
      (a) => String(a.productId) === productId && a.alertType === alertType
    );

    const imageUrl =
      product.featuredImage || (Array.isArray(product.images) ? product.images[0] : '') || '';
    const livePrice = Number(product.sellingPrice || product.price || 0);

    if (existing) {
      existing.active = true;
      existing.initialPrice = livePrice;
      existing.slug = product.slug || existing.slug;
      existing.name = product.name || existing.name;
      existing.image = imageUrl || existing.image;
    } else {
      doc.productAlerts.push({
        productId,
        slug: product.slug || '',
        name: product.name || 'Product',
        image: imageUrl,
        alertType,
        initialPrice: livePrice,
        active: true,
      });
    }

    await doc.save();

    return NextResponse.json({
      success: true,
      message:
        alertType === 'price_drop'
          ? 'Price drop alert enabled for this item.'
          : 'Back in stock alert enabled for this item.',
    });
  } catch (error) {
    console.error('[UserAlerts] POST error:', error);
    return NextResponse.json({ success: false, error: 'Failed to enable alert.' }, { status: 500 });
  }
}

// DELETE /api/user/alerts — Opt out from an alert
export async function DELETE(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    let productId = String(searchParams.get('productId') || '').trim();
    let alertType = String(searchParams.get('alertType') || '').trim();

    if (!productId || !alertType) {
      const body = await request.json().catch(() => null);
      productId = String(body?.productId || productId).trim();
      alertType = String(body?.alertType || alertType).trim();
    }

    if (!UUID_RE.test(productId) || !VALID_ALERT_TYPES.has(alertType)) {
      return NextResponse.json({ success: false, error: 'Valid productId and alertType are required.' }, { status: 400 });
    }

    await connectMongo();
    await CustomerProfile.updateOne(
      { userId: String(tokenData.id) },
      { $pull: { productAlerts: { productId, alertType } } }
    );

    return NextResponse.json({ success: true, message: 'Alert removed.' });
  } catch (error) {
    console.error('[UserAlerts] DELETE error:', error);
    return NextResponse.json({ success: false, error: 'Failed to remove alert.' }, { status: 500 });
  }
}
