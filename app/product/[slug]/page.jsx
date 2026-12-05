import { cache } from 'react';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase';
import { logPageError } from '@/lib/pageLogger';
import ProductDetailClient from './ProductDetailClient';

export const dynamic = 'force-dynamic';

const PRODUCT_DETAIL_FIELDS =
  'id, name, description, shortDescription, regularPrice, sellingPrice, price, oldPrice, stockQuantity, stock, stockStatus, category, category_code, sku, legacy_sku, brand, tags, images, featuredImage, isFeatured, isNewArrival, isBestSeller, isActive, attributes, variants, created_at, slug, rating, review_count, sold_count';

const PRODUCT_CARD_FIELDS =
  'id, name, sellingPrice, regularPrice, price, oldPrice, stockStatus, featuredImage, images, isFeatured, isNewArrival, isBestSeller, slug, rating, review_count, sold_count, category';

const loadProductPageData = cache(async (rawSlug) => {
  const cleanSlug = decodeURIComponent(rawSlug || '').trim();
  if (!cleanSlug) return { found: false, product: null, category: null, related: [] };

  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) return { found: true, product: null, category: null, related: [] };

    const { data: product, error } = await supabase
      .from('products')
      .select(PRODUCT_DETAIL_FIELDS)
      .eq('slug', cleanSlug)
      .neq('isActive', false)
      .maybeSingle();

    if (error) {
      // Fail open to client fallback if transient Supabase error occurs
      return { found: true, product: null, category: null, related: [] };
    }

    if (!product) {
      return { found: false, product: null, category: null, related: [] };
    }

    const rawCat = product.category;
    const catKey =
      rawCat && typeof rawCat === 'object'
        ? rawCat.id || rawCat.slug || rawCat.name || ''
        : typeof rawCat === 'string'
        ? rawCat.trim()
        : '';

    let initialCategory = null;
    let initialRelated = [];

    if (catKey) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(catKey);
      const [catRes, relRes] = await Promise.all([
        supabase
          .from('categories')
          .select('id, name, slug')
          .or(isUuid ? `id.eq.${catKey},slug.eq.${catKey}` : `slug.eq."${catKey}",name.eq."${catKey}"`)
          .limit(1)
          .maybeSingle(),
        supabase
          .from('products')
          .select(PRODUCT_CARD_FIELDS)
          .neq('isActive', false)
          .neq('id', product.id)
          .or(`category.eq."${catKey}",category_slug.eq."${catKey}"`)
          .order('created_at', { ascending: false })
          .limit(8),
      ]);

      if (catRes?.data) {
        initialCategory = { name: catRes.data.name || '', slug: catRes.data.slug || '' };
      } else if (!isUuid) {
        initialCategory = { name: catKey, slug: '' };
      }

      if (Array.isArray(relRes?.data)) {
        initialRelated = relRes.data;
      }
    }

    return {
      found: true,
      product,
      category: initialCategory,
      related: initialRelated,
    };
  } catch {
    return { found: true, product: null, category: null, related: [] };
  }
});

export async function generateMetadata({ params }) {
  const { product } = await loadProductPageData(params.slug);
  if (!product) {
    return { title: 'Product | Vestro Wear House' };
  }
  const desc =
    String(product.shortDescription || product.description || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160) || `${product.name} — Shop at Vestro Wear House Bangladesh.`;

  return {
    title: product.name,
    description: desc,
    openGraph: {
      title: `${product.name} | Vestro Wear House`,
      description: desc,
      images: product.featuredImage ? [{ url: product.featuredImage }] : undefined,
    },
  };
}

export default async function ProductPage({ params }) {
  const { found, product, category, related } = await loadProductPageData(params.slug);

  if (!found) {
    const hdrs = headers();
    await logPageError({
      source: 'page',
      statusCode: 404,
      method: 'GET',
      path: `/product/${params.slug}`,
      errorType: 'ProductNotFound',
      errorMessage: `Product "${params.slug}" was not found`,
      req: { method: 'GET', headers: hdrs },
    });
    notFound();
  }

  return (
    <ProductDetailClient
      params={params}
      initialProduct={product}
      initialCategory={category}
      initialRelated={related}
    />
  );
}
