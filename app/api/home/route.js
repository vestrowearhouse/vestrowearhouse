import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { cacheHeaders, getCache, setCache } from '@/lib/api-cache';
import { getRuntimeCacheTtl } from '@/lib/cacheManager';
import { reportApiError } from '@/lib/pageLogger';

export const dynamic = 'force-dynamic';

const FALLBACK_LIMIT = 8;

export async function GET(request) {
  const ttl = await getRuntimeCacheTtl('homeSeconds', 300);
  const cacheKey = 'home:v2';
  if (ttl > 0) {
    const cached = getCache(cacheKey);
    if (cached) {
      return NextResponse.json(cached, { headers: cacheHeaders(ttl, Math.max(ttl * 3, 300)) });
    }
  }

  try {
    const supabase = getSupabaseAdmin();

    const PRODUCT_FIELDS = 'id, name, shortDescription, regularPrice, sellingPrice, price, oldPrice, stockQuantity, stock, stockStatus, category, category_slug, sku, brand, tags, featuredImage, isFeatured, isNewArrival, isBestSeller, isActive, slug';

    const [categoriesRes, featuredRes, arrivalsRes, bannersRes] = await Promise.all([
      supabase
        .from('categories')
        .select('id, name, slug, parent_id, icon, icon_type, image')
        .eq('status', 'active')
        .order('isFeatured', { ascending: false, nullsFirst: false })
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false })
        .limit(12),
      supabase
        .from('products')
        .select(PRODUCT_FIELDS)
        .eq('isActive', true)
        .eq('isFeatured', true)
        .order('created_at', { ascending: false })
        .limit(24),
      supabase
        .from('products')
        .select(PRODUCT_FIELDS)
        .eq('isActive', true)
        .eq('isNewArrival', true)
        .order('created_at', { ascending: false })
        .limit(16),
      supabase
        .from('banners')
        .select('id, title, subtitle, image, mobile_image, link, button_text, position, status')
        .eq('status', 'active')
        .order('position', { ascending: true })
        .limit(20),
    ]);

    const firstError = [categoriesRes, featuredRes, arrivalsRes, bannersRes].find((res) => res.error)?.error;
    if (firstError) throw firstError;

    let featuredProducts = (featuredRes.data || []);
    let arrivalsProducts = (arrivalsRes.data || []);

    const enrichItem = (p) => {
      if (!p) return p;
      return {
        ...p,
        store_name: 'Vestro Wear House',
        is_official: true
      };
    };

    featuredProducts = featuredProducts.map(enrichItem);
    arrivalsProducts = arrivalsProducts.map(enrichItem);

    const data = {
      categories: categoriesRes.data || [],
      featured: featuredProducts,
      arrivals: arrivalsProducts,
      banners: bannersRes.data || [],
    };

    if (ttl > 0) {
      return NextResponse.json(setCache(cacheKey, data, ttl), {
        headers: cacheHeaders(ttl, Math.max(ttl * 3, 300)),
      });
    }
    return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Homepage API error:', error);
    reportApiError({ req: request, statusCode: 500, err: error, routePath: '/api/home' }).catch(() => {});
    return NextResponse.json({ error: 'Failed to fetch homepage data' }, { status: 500 });
  }
}
