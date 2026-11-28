import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase';
import { logPageError } from '@/lib/pageLogger';
import ProductDetailClient from './ProductDetailClient';

export const dynamic = 'force-dynamic';

async function checkProductExists(slug) {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) return true;
    const cleanSlug = decodeURIComponent(slug || '').trim();
    if (!cleanSlug) return false;

    const { data, error } = await supabase
      .from('products')
      .select('id')
      .eq('slug', cleanSlug)
      .maybeSingle();

    if (error) return true; // Fail open on transient DB errors
    return Boolean(data);
  } catch {
    return true;
  }
}

export default async function ProductPage({ params }) {
  const exists = await checkProductExists(params.slug);

  if (!exists) {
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

  return <ProductDetailClient params={params} />;
}
