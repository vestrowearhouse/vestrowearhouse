import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { checkAdminAccess } from '@/lib/auth';
import { verifyAdminToken } from '@/lib/secureJwt';
import { revalidatePath, revalidateTag } from 'next/cache';
import { clearCacheByPrefix } from '@/lib/api-cache';
import { autoPurgeAffected } from '@/lib/cacheManager';
import { ensureCloudinaryImageUrl } from '@/lib/cloudinary';

export const dynamic = 'force-dynamic';

const LAYOUT_SLUG = 'system-category-layout';
const EMPTY_SLOTS = () => Array.from({ length: 4 }, () => ({ id: null, image: '' }));

async function checkAuth(request) {
  try {
    const auth = await checkAdminAccess();
    if (auth.authorized) return true;
  } catch {}
  try {
    const decoded = await verifyAdminToken(request);
    if (decoded) return true;
  } catch {}
  return false;
}

function normalizeFeaturedSlots(raw) {
  const source = Array.isArray(raw?.featured)
    ? raw.featured
    : Array.isArray(raw?.pc)
    ? raw.pc
    : [];
  const slots = EMPTY_SLOTS();
  for (let i = 0; i < 4; i++) {
    const entry = source[i];
    if (typeof entry === 'string' && entry.trim()) {
      slots[i] = { id: entry.trim(), image: '' };
    } else if (entry && typeof entry === 'object') {
      slots[i] = {
        id: entry.id ? String(entry.id).trim() : null,
        image: typeof entry.image === 'string' ? entry.image.trim() : '',
      };
    }
  }
  return slots;
}

export async function GET() {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return NextResponse.json({ layout: { featured: EMPTY_SLOTS() } });
    }

    const { data, error } = await supabase
      .from('categories')
      .select('description')
      .eq('slug', LAYOUT_SLUG)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      throw error;
    }

    let featured = EMPTY_SLOTS();
    if (data?.description) {
      try {
        const parsed = JSON.parse(data.description);
        featured = normalizeFeaturedSlots(parsed);
      } catch (e) {
        console.error('Failed to parse homepage category layout JSON:', e);
      }
    }

    return NextResponse.json(
      { layout: { featured } },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Fetch homepage category layout error:', error);
    return NextResponse.json({ error: 'Failed to fetch layout' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const isAuthorized = await checkAuth(request);
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const rawLayout = body?.layout || body;
    const featured = normalizeFeaturedSlots(rawLayout);

    // Ensure any custom override image is hosted cleanly on Cloudinary
    for (let i = 0; i < featured.length; i++) {
      if (featured[i].image) {
        featured[i].image = await ensureCloudinaryImageUrl(featured[i].image, {
          folder: 'vestro-wear/categories',
          mirrorExternal: true,
        });
      }
    }

    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return NextResponse.json({ error: 'Database unavailable' }, { status: 500 });
    }

    const layoutStr = JSON.stringify({ featured });

    const { data: existing } = await supabase
      .from('categories')
      .select('id')
      .eq('slug', LAYOUT_SLUG)
      .maybeSingle();

    if (existing?.id) {
      const { error } = await supabase
        .from('categories')
        .update({
          description: layoutStr,
          status: 'inactive',
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id);
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('categories')
        .insert([
          {
            name: 'System Category Layout',
            slug: LAYOUT_SLUG,
            status: 'inactive',
            sort_order: 9999,
            isFeatured: false,
            description: layoutStr,
          },
        ]);
      if (error) throw error;
    }

    try {
      clearCacheByPrefix('home');
      clearCacheByPrefix('categories');
      revalidatePath('/');
      revalidatePath('/', 'layout');
      revalidateTag('homepage-data');
      await autoPurgeAffected({
        entityType: 'category',
        reason: 'homepage_category_layout_update',
        request,
      }).catch(() => {});
    } catch (_) {}

    return NextResponse.json({
      message: 'Homepage featured categories updated successfully',
      layout: { featured },
    });
  } catch (error) {
    console.error('Update homepage category layout error:', error);
    return NextResponse.json({ error: error.message || 'Failed to update layout' }, { status: 500 });
  }
}
