import { NextResponse } from 'next/server';
import { DEFAULT_SITE_SETTINGS, getCachedSiteSettings, getMergedSiteSettings } from '@/lib/siteSettings';

// Publicly readable site settings — globally invalidated via revalidateTag('site-settings')
export const dynamic = 'force-dynamic';

const PUBLIC_FIELDS = [
  'site_name',
  'site_tagline',
  'email',
  'phone',
  'address',
  'facebook_url',
  'instagram_url',
  'youtube_url',
  'logo_url',
  'whatsapp',
  'whatsapp_url',
  'bkash_number',
  'delivery_fee_dhaka',
  'delivery_fee_outside',
  'free_shipping_threshold',
];

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const forceFresh = searchParams.get('fresh') === '1' || Boolean(searchParams.get('t'));
    const merged = forceFresh ? await getMergedSiteSettings() : await getCachedSiteSettings();

    const publicData = {};
    for (const key of PUBLIC_FIELDS) {
      publicData[key] = merged[key] ?? DEFAULT_SITE_SETTINGS[key] ?? '';
    }

    return NextResponse.json(
      { settings: publicData },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        },
      }
    );
  } catch {
    return NextResponse.json(
      { settings: DEFAULT_SITE_SETTINGS },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' } }
    );
  }
}
