import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { verifyAdminToken } from '@/lib/secureJwt';
import { getAdminSupabase } from '@/lib/dbExplorer';
import { autoPurgeAffected } from '@/lib/cacheManager';
import connectMongo from '@/lib/mongodb';
import { Page, SiteConfig } from '@/lib/models';
import { SITE_URL, getMergedSiteSettings } from '@/lib/siteSettings';

export const dynamic = 'force-dynamic';

const DEFAULT_ROBOTS = `User-agent: *
Allow: /
Disallow: /admin/
Disallow: /api/
Disallow: /checkout
Disallow: /cart
Disallow: /profile
Disallow: /orders
Disallow: /settings
Disallow: /wishlist

Sitemap: ${SITE_URL}/sitemap.xml
Host: ${SITE_URL}`;

const SYSTEM_SLUGS = [
  'system-category-layout',
  'system-flash-sale-config',
  'system-quick-channels',
  'system-zoho-mail',
];

async function getSitemapCounts(supabase) {
  await connectMongo().catch(() => {});
  const [productsRes, categoriesRes, pagesCount] = await Promise.all([
    supabase.from('products').select('id', { count: 'exact', head: true }).neq('isActive', false),
    supabase
      .from('categories')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'active')
      .not('slug', 'in', `(${SYSTEM_SLUGS.map((s) => `"${s}"`).join(',')})`),
    Page.countDocuments({ is_active: true }).catch(() => 0),
  ]);

  const pCount = productsRes.count || 0;
  const cCount = categoriesRes.count || 0;
  const staticCount = 9 + (pagesCount || 0);
  return {
    productsCount: pCount,
    categoriesCount: cCount,
    staticCount,
    totalUrls: pCount + cCount + staticCount,
  };
}

export async function GET(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const supabase = getAdminSupabase();
    const [counts, merged] = await Promise.all([
      getSitemapCounts(supabase),
      getMergedSiteSettings(),
    ]);

    return NextResponse.json({
      success: true,
      robots: merged.robots_txt || DEFAULT_ROBOTS,
      sitemapStats: {
        ...counts,
        sitemapUrl: `${SITE_URL}/sitemap.xml`,
        robotsUrl: `${SITE_URL}/robots.txt`,
        lastUpdated: new Date().toISOString(),
      },
      seo_meta: {
        site_title: merged.seo_title || `${merged.site_name} - ${merged.site_tagline}`,
        meta_description: merged.meta_description || merged.site_tagline,
        keywords: merged.seo_keywords || 'vestro wear house, fashion, streetwear, clothing, Bangladesh, online shopping',
      },
    });
  } catch (error) {
    console.error('SEO API error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to load SEO configuration' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const { action, robotsContent, meta } = body;
    const supabase = getAdminSupabase();

    if (action === 'generate_sitemap') {
      const counts = await getSitemapCounts(supabase);
      try {
        revalidateTag('sitemap');
        revalidatePath('/sitemap.xml');
      } catch {}
      await autoPurgeAffected({ entityType: 'seo', reason: 'seo_sitemap_refresh', request }).catch(() => {});

      return NextResponse.json({
        success: true,
        message: `Sitemap refreshed & revalidated with ${counts.totalUrls} live URLs mapped!`,
        totalUrls: counts.totalUrls,
        sitemapUrl: `${SITE_URL}/sitemap.xml`,
      });
    }

    if (action === 'update_robots') {
      await connectMongo();
      await SiteConfig.findOneAndUpdate(
        { key: 'default' },
        { $set: { robots_txt: String(robotsContent || '') }, $setOnInsert: { key: 'default' } },
        { upsert: true, new: true }
      );
      try {
        revalidatePath('/robots.txt');
      } catch {}
      await autoPurgeAffected({ entityType: 'seo', reason: 'seo_robots_update', request }).catch(() => {});

      return NextResponse.json({
        success: true,
        message: 'Robots.txt directives saved & published live!',
      });
    }

    if (action === 'update_meta' && meta && typeof meta === 'object') {
      await connectMongo();
      await SiteConfig.findOneAndUpdate(
        { key: 'default' },
        {
          $set: {
            seo_title: String(meta.site_title || '').trim(),
            meta_description: String(meta.meta_description || '').trim(),
            seo_keywords: String(meta.keywords || '').trim(),
          },
          $setOnInsert: { key: 'default' },
        },
        { upsert: true, new: true }
      );
      try {
        revalidateTag('site-settings');
        revalidatePath('/', 'layout');
      } catch {}
      return NextResponse.json({ success: true, message: 'SEO metadata updated successfully!' });
    }

    return NextResponse.json({ error: 'Invalid SEO action' }, { status: 400 });
  } catch (error) {
    console.error('SEO POST error:', error);
    return NextResponse.json({ error: 'Failed to update SEO settings' }, { status: 500 });
  }
}
