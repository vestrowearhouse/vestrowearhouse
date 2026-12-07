import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { checkAdminAccess, ROLES } from '@/lib/auth';
import { logActivity } from '@/lib/logger';
import { reportApiError } from '@/lib/pageLogger';
import { cacheHeaders, getCache, setCache } from '@/lib/api-cache';
import { getRuntimeCacheTtl } from '@/lib/cacheManager';
import { assignProductAndVariantSKUs } from '@/lib/skuServer';
import {
  buildSafeProductPayload,
  resolveCategorySlug,
  linkRegisteredSKUsToProduct,
} from '@/lib/productPayload';
import { autoPurgeAffected } from '@/lib/cacheManager';
import { ensureCloudinaryImageUrl, ensureCloudinaryImageList } from '@/lib/cloudinary';

export const dynamic = 'force-dynamic';

async function getAICorrectedSearchTerm(term) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  
  const prompt = `A user searched for "${term}" in an e-commerce store but no products were found. They likely made a typo.
What is the correct, intended search keyword? Return ONLY the single corrected word or short phrase. Do not include any quotes, punctuation, or explanations. If it seems completely random and cannot be corrected, return the original word.`;

  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.1 }
      })
    });
    
    if (response.ok) {
      const data = await response.json();
      let corrected = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      return corrected.trim().replace(/['"]/g, '');
    }
  } catch (err) {
    console.error('AI search correction failed:', err);
  }
  return null;
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const isAdminRequest = searchParams.get('admin') === 'true' || Boolean(searchParams.get('t'));
    const ttl = !isAdminRequest ? await getRuntimeCacheTtl('productsSeconds', 300) : 0;
    const cacheKey = `products:${searchParams.toString() || 'all'}`;
    if (!isAdminRequest && ttl > 0) {
      const cached = getCache(cacheKey);
      if (cached) {
        const hdrs = cacheHeaders(ttl, Math.max(ttl * 4, 600));
        if (Array.isArray(cached)) {
          return NextResponse.json({ products: cached, hasMore: false, totalCount: cached.length }, { headers: hdrs });
        }
        return NextResponse.json(cached, { headers: hdrs });
      }
    }

    const supabase = getSupabaseAdmin();

    // Fast cached lightweight index for instant live search bar autocomplete
    if (searchParams.get('autocomplete') === '1') {
      const autoKey = 'products:autocomplete-v1';
      const autoCached = ttl > 0 ? getCache(autoKey) : null;
      const autoHdrs = cacheHeaders(60, 300);
      if (autoCached) {
        return NextResponse.json(autoCached, { headers: autoHdrs });
      }
      const { data: autoRows, error: autoErr } = await supabase
        .from('products')
        .select('id, name, slug, sellingPrice, price, featuredImage, images, category')
        .neq('isActive', false)
        .order('sold_count', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .limit(250);

      if (autoErr) throw autoErr;
      const list = (autoRows || []).map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        sellingPrice: p.sellingPrice,
        price: p.price,
        featuredImage: p.featuredImage || (Array.isArray(p.images) ? p.images[0] : ''),
        category: p.category || '',
      }));
      const payload = { products: list, complete: list.length < 250 };
      if (ttl > 0) setCache(autoKey, payload, ttl);
      return NextResponse.json(payload, { headers: autoHdrs });
    }

    const quickMode = searchParams.get('quick') === '1';
    const page = parseInt(searchParams.get('page')) || 1;
    const limit = parseInt(searchParams.get('limit')) || 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const featured = searchParams.get('featured');
    const slug = searchParams.get('slug');
    const categoryParam = searchParams.get('category');
    const sort = searchParams.get('sort');
    const search = searchParams.get('search');
    const minPrice = searchParams.get('minPrice');
    const maxPrice = searchParams.get('maxPrice');
    
    // Resolve categoryParam: support slug, UUID, name, and include all subcategory products
    let matchedCategoryValues = null;
    if (categoryParam) {
      try {
        const { data: allCategories } = await supabase
          .from('categories')
          .select('id, parent_id, slug, name');

        if (allCategories && allCategories.length > 0) {
          const cleanParam = decodeURIComponent(categoryParam).trim().toLowerCase();
          const target = allCategories.find(c => 
            c.id?.toLowerCase() === cleanParam || 
            c.slug?.toLowerCase() === cleanParam || 
            c.name?.toLowerCase() === cleanParam
          );

          if (target) {
            const collectDescendants = (parentId) => {
              let ids = [parentId];
              const children = allCategories.filter(c => c.parent_id === parentId);
              for (const child of children) {
                ids = ids.concat(collectDescendants(child.id));
              }
              return ids;
            };

            const allMatchedIds = Array.from(new Set(collectDescendants(target.id)));
            const allMatchedSlugs = allCategories
              .filter(c => allMatchedIds.includes(c.id))
              .map(c => c.slug)
              .filter(Boolean);
            const allMatchedNames = allCategories
              .filter(c => allMatchedIds.includes(c.id))
              .map(c => c.name)
              .filter(Boolean);

            matchedCategoryValues = Array.from(new Set([
              ...allMatchedIds,
              ...allMatchedSlugs,
              ...allMatchedNames,
              categoryParam
            ])).filter(Boolean);
          }
        }
      } catch (catErr) {
        console.error('Error resolving category in /api/products:', catErr);
      }
    }

    // OPTIMIZATION: Include full editable details on single-product or admin fetches.
    // For quick storefront autocomplete or public listing queries, omit heavy HTML descriptions.
    const selectFields = slug || isAdminRequest
      ? 'id, name, description, shortDescription, regularPrice, sellingPrice, price, oldPrice, stockQuantity, stock, stockStatus, category, category_code, sku, legacy_sku, brand, tags, images, featuredImage, isFeatured, isNewArrival, isBestSeller, isActive, attributes, variants, created_at, slug, rating, review_count, sold_count'
      : quickMode
      ? 'id, name, sellingPrice, price, featuredImage, images, category, slug'
      : 'id, name, sellingPrice, regularPrice, price, oldPrice, stockQuantity, stock, stockStatus, category, category_code, sku, legacy_sku, variants, featuredImage, isFeatured, isNewArrival, isBestSeller, isActive, slug, rating, review_count, sold_count';

    let query = supabase
      .from('products')
      .select(selectFields, quickMode ? undefined : { count: 'exact' })
      .neq('isActive', false);
    
    if (slug) query = query.eq('slug', slug);
    if (featured === 'true') query = query.eq('isFeatured', true);
    
    const isNewArrival = searchParams.get('isNewArrival') || searchParams.get('newArrival');
    const isBestSeller = searchParams.get('isBestSeller') || searchParams.get('bestSeller');
    if (isNewArrival === 'true') query = query.eq('isNewArrival', true);
    if (isBestSeller === 'true') query = query.eq('isBestSeller', true);
    if (categoryParam) {
      if (matchedCategoryValues && matchedCategoryValues.length > 0) {
        const formatted = matchedCategoryValues.map(v => `"${v}"`).join(',');
        query = query.or(`category.in.(${formatted}),category_slug.in.(${formatted})`);
      } else {
        const safeVal = `"${categoryParam}"`;
        query = query.or(`category.eq.${safeVal},category_slug.eq.${safeVal}`);
      }
    }
    if (minPrice && !isNaN(parseFloat(minPrice))) query = query.or(`sellingPrice.gte.${minPrice},price.gte.${minPrice}`);
    if (maxPrice && !isNaN(parseFloat(maxPrice))) query = query.or(`sellingPrice.lte.${maxPrice},price.lte.${maxPrice}`);
    
    if (search) {
      const safeSearch = search.replace(/[,%]/g, '').trim();
      if (safeSearch) {
        if (quickMode) {
          query = query.or(`name.ilike.%${safeSearch}%,slug.ilike.%${safeSearch}%,category.ilike.%${safeSearch}%`);
        } else {
          query = query.or(`name.ilike.%${safeSearch}%,slug.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%`);
        }
      }
    }
    
    if (sort === 'price_low') {
      query = query.order('sellingPrice', { ascending: true, nullsFirst: false });
    } else if (sort === 'price_high') {
      query = query.order('sellingPrice', { ascending: false, nullsFirst: false });
    } else {
      query = query.order('created_at', { ascending: sort === 'createdAt' });
    }
    
    query = query.range(from, to);
    
    const { data, error, count } = await query;
    if (error) {
      console.error('Supabase query error:', error);
      throw error;
    }
    
    let products = data || [];
    let totalCount = count || 0;

    // --- AI Smart Fallback Logic (skipped in quick autocomplete mode for instant speed) ---
    if (!quickMode && search && products.length === 0 && search.length > 2) {
      const correctedTerm = await getAICorrectedSearchTerm(search);
      if (correctedTerm && correctedTerm.toLowerCase() !== search.toLowerCase()) {
        const safeSearch = correctedTerm.replace(/[,%]/g, '').trim();
        if (safeSearch) {
          let fallbackQuery = supabase.from('products').select(selectFields, { count: 'exact' }).neq('isActive', false);
          if (slug) fallbackQuery = fallbackQuery.eq('slug', slug);
          if (featured === 'true') fallbackQuery = fallbackQuery.eq('isFeatured', true);
          if (categoryParam) {
            if (matchedCategoryValues && matchedCategoryValues.length > 0) {
              fallbackQuery = fallbackQuery.in('category', matchedCategoryValues);
            } else {
              fallbackQuery = fallbackQuery.eq('category', categoryParam);
            }
          }
          if (minPrice && !isNaN(parseFloat(minPrice))) fallbackQuery = fallbackQuery.or(`sellingPrice.gte.${minPrice},price.gte.${minPrice}`);
          if (maxPrice && !isNaN(parseFloat(maxPrice))) fallbackQuery = fallbackQuery.or(`sellingPrice.lte.${maxPrice},price.lte.${maxPrice}`);
          
          fallbackQuery = fallbackQuery.or(`name.ilike.%${safeSearch}%,slug.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%`);
          
          if (sort === 'price_low') {
            fallbackQuery = fallbackQuery.order('sellingPrice', { ascending: true, nullsFirst: false });
          } else if (sort === 'price_high') {
            fallbackQuery = fallbackQuery.order('sellingPrice', { ascending: false, nullsFirst: false });
          } else {
            fallbackQuery = fallbackQuery.order('created_at', { ascending: sort === 'createdAt' });
          }
          
          fallbackQuery = fallbackQuery.range(from, to);
          
          const { data: fallbackData, error: fallbackError, count: fbCount } = await fallbackQuery;
          if (!fallbackError && fallbackData && fallbackData.length > 0) {
            products = fallbackData;
            totalCount = fbCount || 0;
          }
        }
      }
    }

    // --- AI Semantic Search Fallback Logic ---
    if (!quickMode && search && products.length === 0 && search.length > 2) {
      try {
        const { generateProductEmbedding } = require('@/lib/ai-embeddings');
        const queryEmbedding = await generateProductEmbedding({ name: search });
        if (queryEmbedding) {
          const { data: semanticProducts, error: semanticError } = await supabase.rpc('match_products', {
            query_embedding: queryEmbedding,
            match_threshold: 0.35,
            match_count: limit
          });

          if (!semanticError && semanticProducts && semanticProducts.length > 0) {
            products = semanticProducts;
            totalCount = semanticProducts.length;
          }
        }
      } catch (err) {
        console.error('Semantic search fallback failed:', err);
      }
    }

    // --- Store Branding (Vestro Wear House) ---
    const brandStore = {
      id: 'vestro',
      shop_name: 'Vestro Wear House',
      owner_name: 'Vestro Wear House',
      logo_url: '/tab-icon.png',
      is_verified: true,
      verification_badge: 'Official Brand Store',
      is_official: true,
      rating: 4.9,
      total_reviews: 1250,
      shop_address: 'Dhaka, Bangladesh',
      response_rate: '100%',
      on_time_delivery: '99.9%',
      fulfilled_by: 'Vestro Direct'
    };

    products = products.map(p => ({
      ...p,
      vendor_id: null,
      store_name: 'Vestro Wear House',
      vendor_logo: '/tab-icon.png',
      is_official: true,
      vendor: brandStore
    }));

    const hasMore = from + limit < totalCount;
    const responseData = { products, hasMore, totalCount };

    if (ttl > 0) {
      setCache(cacheKey, responseData, ttl);
      return NextResponse.json(responseData, { headers: cacheHeaders(ttl, Math.max(ttl * 4, 600)) });
    }
    return NextResponse.json(responseData, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Products fetch error:', error);
    reportApiError({ req: request, statusCode: 500, err: error }).catch(() => {});
    return NextResponse.json({ error: 'Failed to fetch products' }, { status: 500 });
  }
}

import { updateProductEmbedding } from '@/lib/ai-embeddings';
import { revalidatePath, revalidateTag } from 'next/cache';
import { clearCache, clearCacheByPrefix } from '@/lib/api-cache';

import { uploadToCloudinary } from '@/lib/cloudinary';

export async function POST(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR]);
    if (!auth.authorized) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

    const body = await request.json();

    if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
      return NextResponse.json({ error: 'পণ্যটির নাম আবশ্যক (Product name is required).' }, { status: 400 });
    }

    // Automatically generate a unique slug from the product name if missing
    if (!body.slug && body.name) {
      const baseSlug = body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
      body.slug = `${baseSlug || 'product'}-${Date.now().toString(36)}`;
    }
    
    // Prevent Supabase unique constraint errors for empty SKUs
    if (body.sku === '') body.sku = null;

    // Normalize featuredImage, gallery images, and variant images to Cloudinary (data URIs, Supabase URLs, or external URLs)
    if (body.featuredImage) {
      body.featuredImage = await ensureCloudinaryImageUrl(body.featuredImage, {
        folder: 'vestro-wear/products',
        mirrorExternal: true,
      });
    }
    if (Array.isArray(body.images)) {
      body.images = await ensureCloudinaryImageList(body.images, {
        folder: 'vestro-wear/products',
        mirrorExternal: true,
      });
    }
    if (Array.isArray(body.variants) && body.variants.length > 0) {
      body.variants = await ensureCloudinaryImageList(body.variants, {
        folder: 'vestro-wear/products/variants',
        mirrorExternal: true,
      });
    }

    const supabase = getSupabaseAdmin();

    // Generate atomic, race-condition safe SKUs server-side for product & variants
    try {
      const skuAssignment = await assignProductAndVariantSKUs(supabase, {
        categoryId: body.category,
        categoryCode: body.category_code,
        variants: body.variants,
        attributes: body.attributes
      });
      body.sku = skuAssignment.sku;
      body.category_code = skuAssignment.category_code;
      body.variants = skuAssignment.variants;
    } catch (skuErr) {
      console.error('Server SKU generation warning:', skuErr);
    }

    body.category_slug = await resolveCategorySlug(supabase, body.category, body.category_slug);

    // Whitelist and normalize fields to match the live `products` table schema
    const insertPayload = buildSafeProductPayload(body);

    const { data, error } = await supabase.from('products').insert([insertPayload]).select().single();
    if (error) throw error;

    // Link allocated SKUs in sku_registry to the newly created product UUID
    await linkRegisteredSKUsToProduct(supabase, data).catch(() => {});

    // Generate vector embedding asynchronously in background without blocking HTTP response
    if (data?.id) {
      updateProductEmbedding(data.id).catch(() => {});
    }

    try {
      clearCacheByPrefix('products');
      clearCacheByPrefix('home');
      revalidatePath('/');
      revalidatePath('/shop');
      if (data?.slug || body.slug) {
        revalidatePath(`/product/${encodeURIComponent(data?.slug || body.slug)}`);
      }
      revalidateTag('homepage-data');
    } catch (_) {}
    // Invalidate affected caches only (respects CacheSettings.autoPurgeEnabled)
    await autoPurgeAffected({
      entityType: 'product',
      productSlug: data?.slug || body.slug || '',
      categorySlug: data?.category_slug || body.category_slug || '',
      reason: 'product_create',
      request,
    }).catch(() => {});

    // Audit log product creation
    await logActivity({
      action: 'PRODUCT_CREATE',
      category: 'products',
      targetType: 'product',
      targetId: String(data?.id || ''),
      description: `Created product "${data?.name || body.name}"${data?.sellingPrice ? ` (৳${data.sellingPrice})` : ''}`,
      afterData: data,
      details: {
        name: data?.name || body.name,
        sku: data?.sku || body.sku,
        sellingPrice: data?.sellingPrice,
        stockQuantity: data?.stockQuantity,
        category: data?.category,
      },
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, product: data }, { status: 201 });
  } catch (error) {
    console.error('Product create error:', error);
    return NextResponse.json({ error: 'পণ্য তৈরি করা সম্ভব হয়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।' }, { status: 500 });
  }
}
