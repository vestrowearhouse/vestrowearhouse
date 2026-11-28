import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase';
import { logPageError } from '@/lib/pageLogger';
import CategoryClient from './CategoryClient';

export const dynamic = 'force-dynamic';

async function checkCategoryExists(slug) {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) return true;
    const cleanSlug = decodeURIComponent(slug || '').trim().toLowerCase();
    if (!cleanSlug) return false;

    const { data: categories, error } = await supabase
      .from('categories')
      .select('id, slug, name')
      .not('slug', 'like', 'system-%');

    if (error) return true; // Fail open on transient DB errors

    const foundCat = (categories || []).some(
      (c) =>
        c.id?.toLowerCase() === cleanSlug ||
        c.slug?.toLowerCase() === cleanSlug ||
        c.name?.toLowerCase() === cleanSlug
    );
    if (foundCat) return true;

    // Fallback: check if any product directly references this category/slug string
    const { data: matchingProducts, error: prodErr } = await supabase
      .from('products')
      .select('id')
      .or(`category.eq."${slug}",category_slug.eq."${slug}"`)
      .limit(1);

    if (prodErr) return true;
    return Boolean(matchingProducts && matchingProducts.length > 0);
  } catch {
    return true;
  }
}

export default async function CategoryPage({ params }) {
  const exists = await checkCategoryExists(params.slug);

  if (!exists) {
    const hdrs = headers();
    await logPageError({
      source: 'page',
      statusCode: 404,
      method: 'GET',
      path: `/category/${params.slug}`,
      errorType: 'CategoryNotFound',
      errorMessage: `Category "${params.slug}" was not found`,
      req: { method: 'GET', headers: hdrs },
    });
    notFound();
  }

  return <CategoryClient params={params} />;
}
