import { unstable_cache } from 'next/cache';
import connectMongo from '@/lib/mongodb';
import { Page } from '@/lib/models';
import { SITE_URL, getCacheFriendlySupabase } from '@/lib/siteSettings';

const SYSTEM_SLUGS = [
  'system-category-layout',
  'system-flash-sale-config',
  'system-quick-channels',
  'system-zoho-mail',
];

export const dynamic = 'force-dynamic';

const getCachedDynamicSitemapRoutes = unstable_cache(
  async () => {
    let productRoutes = [];
    let categoryRoutes = [];
    let cmsPageRoutes = [];

    try {
      const supabase = getCacheFriendlySupabase();
      if (supabase) {
        const [productsRes, categoriesRes] = await Promise.all([
          supabase.from('products').select('slug, updated_at').neq('isActive', false).limit(500),
          supabase
            .from('categories')
            .select('slug, updated_at')
            .eq('status', 'active')
            .not('slug', 'in', `(${SYSTEM_SLUGS.map((s) => `"${s}"`).join(',')})`),
        ]);

        if (productsRes.data) {
          productRoutes = productsRes.data
            .filter((p) => p.slug)
            .map((p) => ({
              url: `${SITE_URL}/product/${p.slug}`,
              lastModified: p.updated_at ? new Date(p.updated_at).toISOString() : new Date().toISOString(),
              changeFrequency: 'weekly',
              priority: 0.8,
            }));
        }

        if (categoriesRes.data) {
          categoryRoutes = categoriesRes.data
            .filter((c) => c.slug)
            .map((c) => ({
              url: `${SITE_URL}/category/${c.slug}`,
              lastModified: c.updated_at ? new Date(c.updated_at).toISOString() : new Date().toISOString(),
              changeFrequency: 'weekly',
              priority: 0.7,
            }));
        }
      }
    } catch {}

    try {
      await connectMongo();
      const pages = await Page.find({ is_active: true }).select('slug updatedAt').lean();
      cmsPageRoutes = (pages || [])
        .filter((p) => p.slug)
        .map((p) => ({
          url: `${SITE_URL}/p/${p.slug}`,
          lastModified: p.updatedAt ? new Date(p.updatedAt).toISOString() : new Date().toISOString(),
          changeFrequency: 'monthly',
          priority: 0.5,
        }));
    } catch {}

    return [...categoryRoutes, ...productRoutes, ...cmsPageRoutes];
  },
  ['sitemap-dynamic-v1'],
  { revalidate: 3600, tags: ['sitemap'] }
);

export default async function sitemap() {
  const now = new Date();
  const staticRoutes = [
    { url: SITE_URL, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
    { url: `${SITE_URL}/shop`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${SITE_URL}/new`, lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: `${SITE_URL}/flash-sale`, lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: `${SITE_URL}/categories`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${SITE_URL}/about`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE_URL}/contact`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE_URL}/delivery-policy`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${SITE_URL}/return-policy`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${SITE_URL}/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${SITE_URL}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
  ];

  const dynamicRoutes = await getCachedDynamicSitemapRoutes();
  return [...staticRoutes, ...dynamicRoutes];
}
