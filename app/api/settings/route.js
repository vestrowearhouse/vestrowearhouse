import { NextResponse } from 'next/server';
import { getCache, setCache } from '@/lib/api-cache';
import { getRuntimeCacheTtl } from '@/lib/cacheManager';
import { DEFAULT_SITE_SETTINGS, getMergedSiteSettings } from '@/lib/siteSettings';

// Publicly readable site settings — no auth required
export const dynamic = 'force-dynamic';

const PUBLIC_FIELDS = [
  'site_name', 'site_tagline', 'email', 'phone', 'address',
  'facebook_url', 'instagram_url', 'youtube_url', 'logo_url',
  'whatsapp', 'whatsapp_url', 'bkash_number',
];

export async function GET() {
  const cached = getCache('site:public-settings');
  if (cached) {
    return NextResponse.json({ settings: cached });
  }

  try {
    const merged = await getMergedSiteSettings();
    const publicData = {};
    for (const key of PUBLIC_FIELDS) {
      publicData[key] = merged[key] ?? DEFAULT_SITE_SETTINGS[key] ?? '';
    }

    const ttl = await getRuntimeCacheTtl('settingsSeconds', 300);
    if (ttl > 0) {
      setCache('site:public-settings', publicData, ttl);
    }

    return NextResponse.json(
      { settings: publicData },
      {
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
        },
      }
    );
  } catch {
    return NextResponse.json({ settings: DEFAULT_SITE_SETTINGS });
  }
}
