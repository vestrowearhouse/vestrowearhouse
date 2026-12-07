/**
 * Shared site settings loader/merger across Supabase `public.settings`
 * and MongoDB `site_config` (extended settings like bKash number, SEO, robots.txt).
 */
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '@/lib/supabase';
import connectMongo from '@/lib/mongodb';
import { SiteConfig } from '@/lib/models';

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.vestrowearhouse.shop';

const isBuildPhase = () => process.env.NEXT_PHASE === 'phase-production-build';

export const SUPABASE_SETTINGS_COLUMNS = [
  'id',
  'site_name',
  'site_tagline',
  'email',
  'phone',
  'whatsapp',
  'address',
  'logo_url',
  'facebook_url',
  'instagram_url',
  'youtube_url',
  'delivery_fee_dhaka',
  'delivery_fee_outside',
  'free_shipping_threshold',
  'updated_at',
];

export const DEFAULT_SITE_SETTINGS = {
  site_name: 'Vestro Wear House',
  site_tagline: 'Contemporary Urban Streetwear & High-Fashion Lifestyle Label in Bangladesh.',
  email: 'support@vestrowearhouse.shop',
  phone: '+880 1345-447500',
  whatsapp: '+880 1345-447500',
  whatsapp_url: 'https://wa.me/8801345447500',
  bkash_number: '01847853887',
  address: 'House 12, Road 5, Mirpur, Dhaka, Bangladesh',
  logo_url: '/vestro-logo-dark.png',
  facebook_url: 'https://www.facebook.com/vestrowearhouse',
  instagram_url: 'https://www.instagram.com/vestrowearhouse',
  youtube_url: 'https://www.youtube.com/@vestrowearhouse',
};

export function buildWhatsappUrl(phoneOrWhatsapp, explicitUrl = '') {
  if (explicitUrl && explicitUrl.trim()) return explicitUrl.trim();
  const digits = String(phoneOrWhatsapp || '').replace(/[^0-9]/g, '');
  if (!digits) return DEFAULT_SITE_SETTINGS.whatsapp_url;
  const normalized = digits.startsWith('880') ? digits : digits.startsWith('0') ? `88${digits}` : `880${digits}`;
  return `https://wa.me/${normalized}`;
}

export function getCacheFriendlySupabase() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://nzjspqceuthqdumvsdos.supabase.co';
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ADMIN_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    'sb_publishable_Rv9EC7x1-VNmP2NzxfZSDw_pQECny4g';
  if (!supabaseUrl || !serviceKey) return null;
  return createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const SYSTEM_SITE_CONFIG_SLUG = 'system-site-config';

async function loadMergedSiteSettings({ useNoStoreClient = true } = {}) {
  if (isBuildPhase()) {
    return { ...DEFAULT_SITE_SETTINGS };
  }

  const supabase = useNoStoreClient ? getSupabaseAdmin() : getCacheFriendlySupabase();

  const [sbRow, sbExtConfig, mongoConfig] = await Promise.all([
    (async () => {
      try {
        if (!supabase) return null;
        const { data, error } = await supabase
          .from('settings')
          .select(SUPABASE_SETTINGS_COLUMNS.join(','))
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        return !error && data ? data : null;
      } catch (err) {
        console.warn('[SiteSettings] Supabase read warning:', err?.message || err);
        return null;
      }
    })(),
    (async () => {
      try {
        if (!supabase) return null;
        const { data, error } = await supabase
          .from('categories')
          .select('description')
          .eq('slug', SYSTEM_SITE_CONFIG_SLUG)
          .maybeSingle();
        if (!error && data?.description) {
          return JSON.parse(data.description);
        }
        return null;
      } catch (_) {
        return null;
      }
    })(),
    (async () => {
      try {
        await connectMongo();
        return await SiteConfig.findOne({ key: 'default' }).lean();
      } catch (err) {
        console.warn('[SiteSettings] Mongo read warning:', err?.message || err);
        return null;
      }
    })(),
  ]);

  const phone = sbRow?.phone || DEFAULT_SITE_SETTINGS.phone;
  const whatsapp = sbRow?.whatsapp || phone || DEFAULT_SITE_SETTINGS.whatsapp;

  return {
    ...DEFAULT_SITE_SETTINGS,
    ...(sbRow || {}),
    whatsapp,
    whatsapp_url: buildWhatsappUrl(whatsapp, sbExtConfig?.whatsapp_url || mongoConfig?.whatsapp_url),
    bkash_number: sbExtConfig?.bkash_number || mongoConfig?.bkash_number || DEFAULT_SITE_SETTINGS.bkash_number,
    seo_title: sbExtConfig?.seo_title || mongoConfig?.seo_title || '',
    meta_description: sbExtConfig?.meta_description || mongoConfig?.meta_description || '',
    seo_keywords: sbExtConfig?.seo_keywords || mongoConfig?.seo_keywords || '',
    robots_txt: sbExtConfig?.robots_txt || mongoConfig?.robots_txt || '',
  };
}

export async function getMergedSiteSettings() {
  return loadMergedSiteSettings({ useNoStoreClient: true });
}

const getCachedSiteSettingsUnstable = unstable_cache(
  async () => loadMergedSiteSettings({ useNoStoreClient: false }),
  ['site-settings-v2'],
  { revalidate: 300, tags: ['site-settings'] }
);

/**
 * Request-deduped & ISR-cached site settings for RootLayout/generateMetadata.
 * Does NOT force dynamic (`no-store`) on static routes and skips DB during `next build`.
 */
export const getCachedSiteSettings = cache(async () => {
  if (isBuildPhase()) {
    return { ...DEFAULT_SITE_SETTINGS };
  }
  return getCachedSiteSettingsUnstable();
});

const buildCategoryTree = (categories, parentId = null) => {
  const tree = [];
  for (const cat of categories) {
    if (cat.parent_id === parentId) {
      const children = buildCategoryTree(categories, cat.id);
      tree.push(children.length > 0 ? { ...cat, subcategories: children } : { ...cat });
    }
  }
  return tree;
};

const getCachedNavCategoriesUnstable = unstable_cache(
  async () => {
    const supabase = getCacheFriendlySupabase();
    if (!supabase) return [];
    const { data, error } = await supabase
      .from('categories')
      .select('id, name, slug, parent_id, sort_order, isFeatured, status')
      .eq('status', 'active')
      .not('slug', 'like', 'system-%')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(100);
    if (error || !Array.isArray(data)) return [];
    return buildCategoryTree(data);
  },
  ['nav-categories-v1'],
  { revalidate: 120, tags: ['homepage-data'] }
);

export const getCachedNavCategories = cache(async () => {
  if (isBuildPhase()) return [];
  try {
    return await getCachedNavCategoriesUnstable();
  } catch (_) {
    return [];
  }
});
