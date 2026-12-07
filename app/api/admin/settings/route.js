import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { verifyAdminToken } from '@/lib/secureJwt';
import { logActivity } from '@/lib/logger';
import { clearCache, clearCacheByPrefix } from '@/lib/api-cache';
import { getAdminSupabase } from '@/lib/dbExplorer';
import { ensureCloudinaryImageUrl, CLOUDINARY_FOLDERS } from '@/lib/cloudinary';
import connectMongo from '@/lib/mongodb';
import { SiteConfig } from '@/lib/models';
import {
  DEFAULT_SITE_SETTINGS,
  buildWhatsappUrl,
  getMergedSiteSettings,
} from '@/lib/siteSettings';

export const dynamic = 'force-dynamic';

const ALLOWED_SUPABASE_COLUMNS = [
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
];

export async function GET(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const merged = await getMergedSiteSettings();
    return NextResponse.json(
      {
        success: true,
        settings: merged,
        ...merged,
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
        },
      }
    );
  } catch (error) {
    console.error('Settings error:', error);
    return NextResponse.json({
      success: true,
      settings: DEFAULT_SITE_SETTINGS,
      ...DEFAULT_SITE_SETTINGS,
    });
  }
}

export async function POST(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const supabase = getAdminSupabase();

    const { data: existing, error: fetchErr } = await supabase
      .from('settings')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (fetchErr) {
      console.error('Settings fetch before update error:', fetchErr);
    }

    const normalizedLogoUrl = body.logo_url
      ? await ensureCloudinaryImageUrl(body.logo_url, {
          folder: CLOUDINARY_FOLDERS.LOGO,
          mirrorExternal: true,
        })
      : undefined;

    const sbPayload = { updated_at: new Date().toISOString() };
    for (const col of ALLOWED_SUPABASE_COLUMNS) {
      if (body[col] !== undefined) {
        sbPayload[col] = body[col];
      }
    }
    if (normalizedLogoUrl !== undefined) {
      sbPayload.logo_url = normalizedLogoUrl;
    }
    // Keep whatsapp synced with phone if phone changed and whatsapp wasn't explicitly separated
    if (body.phone !== undefined && body.whatsapp === undefined) {
      sbPayload.whatsapp = body.phone;
    }

    let savedRow = null;
    let sbError = null;

    if (existing?.id) {
      const { data, error } = await supabase
        .from('settings')
        .update(sbPayload)
        .eq('id', existing.id)
        .select()
        .single();
      savedRow = data;
      sbError = error;
    } else {
      const insertPayload = {
        site_name: DEFAULT_SITE_SETTINGS.site_name,
        site_tagline: DEFAULT_SITE_SETTINGS.site_tagline,
        email: DEFAULT_SITE_SETTINGS.email,
        phone: DEFAULT_SITE_SETTINGS.phone,
        whatsapp: DEFAULT_SITE_SETTINGS.whatsapp,
        address: DEFAULT_SITE_SETTINGS.address,
        logo_url: DEFAULT_SITE_SETTINGS.logo_url,
        ...sbPayload,
      };
      const { data, error } = await supabase
        .from('settings')
        .insert([insertPayload])
        .select()
        .single();
      savedRow = data;
      sbError = error;
    }

    if (sbError) {
      console.error('Settings Supabase save error:', sbError);
      return NextResponse.json(
        { success: false, error: `Failed to save settings: ${sbError.message}` },
        { status: 500 }
      );
    }

    // Save extended settings (bKash number, whatsapp_url) in BOTH Supabase (system-site-config) & MongoDB SiteConfig
    const effectiveWhatsapp = sbPayload.whatsapp || existing?.whatsapp || sbPayload.phone || DEFAULT_SITE_SETTINGS.phone;
    const resolvedWhatsappUrl = buildWhatsappUrl(effectiveWhatsapp, body.whatsapp_url || '');
    const resolvedBkashNumber =
      body.bkash_number !== undefined
        ? (String(body.bkash_number || '').trim() || DEFAULT_SITE_SETTINGS.bkash_number)
        : undefined;

    // 1) Primary durable store in Supabase categories system row
    let existingExt = {};
    try {
      const { data: extRow } = await supabase
        .from('categories')
        .select('id, description')
        .eq('slug', 'system-site-config')
        .maybeSingle();
      if (extRow?.description) {
        existingExt = JSON.parse(extRow.description) || {};
      }
      const nextExt = {
        ...existingExt,
        whatsapp_url: resolvedWhatsappUrl,
        ...(resolvedBkashNumber !== undefined ? { bkash_number: resolvedBkashNumber } : {}),
      };
      const nextExtStr = JSON.stringify(nextExt);
      if (extRow?.id) {
        await supabase
          .from('categories')
          .update({ description: nextExtStr, status: 'inactive', updated_at: new Date().toISOString() })
          .eq('id', extRow.id);
      } else {
        await supabase
          .from('categories')
          .insert([{
            name: 'System Site Config',
            slug: 'system-site-config',
            status: 'inactive',
            sort_order: 9999,
            isFeatured: false,
            description: nextExtStr,
          }]);
      }
      existingExt = nextExt;
    } catch (extErr) {
      console.warn('Supabase system-site-config save warning:', extErr?.message || extErr);
    }

    // 2) Secondary sync to MongoDB SiteConfig (non-blocking if MongoDB is unavailable)
    let mongoDoc = null;
    try {
      await connectMongo();
      const mongoPatch = {
        whatsapp_url: resolvedWhatsappUrl,
      };
      if (resolvedBkashNumber !== undefined) {
        mongoPatch.bkash_number = resolvedBkashNumber;
      }
      mongoDoc = await SiteConfig.findOneAndUpdate(
        { key: 'default' },
        { $set: mongoPatch, $setOnInsert: { key: 'default' } },
        { upsert: true, new: true }
      ).lean();
    } catch (mongoErr) {
      console.warn('Mongo SiteConfig sync warning:', mongoErr?.message || mongoErr);
    }

    try {
      clearCache('home:v1');
      clearCache('home:v2');
      clearCache('site:public-settings');
      clearCacheByPrefix('settings');
      clearCacheByPrefix('home');
      revalidateTag('site-settings');
      revalidateTag('homepage-data');
      revalidatePath('/');
      revalidatePath('/', 'layout');
      revalidatePath('/checkout');
      revalidatePath('/shop');
      revalidatePath('/about');
      revalidatePath('/contact');
      revalidatePath('/delivery-policy');
      revalidatePath('/return-policy');
      revalidatePath('/profile');
    } catch (cacheErr) {
      console.warn('Revalidate warning:', cacheErr);
    }

    const merged = {
      ...DEFAULT_SITE_SETTINGS,
      ...(savedRow || {}),
      whatsapp_url: existingExt?.whatsapp_url || mongoDoc?.whatsapp_url || resolvedWhatsappUrl,
      bkash_number: existingExt?.bkash_number || mongoDoc?.bkash_number || DEFAULT_SITE_SETTINGS.bkash_number,
    };

    await logActivity({
      action: 'SETTINGS_UPDATE',
      category: 'settings',
      targetType: 'settings',
      targetId: String(savedRow?.id || existing?.id || 'default'),
      description: `Updated store & system settings (${Object.keys(body || {}).join(', ') || 'config'})`,
      beforeData: existing || null,
      afterData: merged,
      details: {
        changedFields: Object.keys(body || {}),
        site_name: merged.site_name,
      },
      req: request,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: 'System settings updated successfully!',
      settings: merged,
    });
  } catch (error) {
    console.error('Settings update error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to update settings' },
      { status: 500 }
    );
  }
}
