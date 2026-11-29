import { NextResponse } from 'next/server';
import { clearCacheByPrefix } from '@/lib/api-cache';
import { revalidatePath, revalidateTag } from 'next/cache';
import { getAdminSupabase } from '@/lib/dbExplorer';
import { uploadToCloudinary } from '@/lib/cloudinary';

export const dynamic = 'force-dynamic';

const getSupabase = () => getAdminSupabase();

export async function GET(request) {
  try {
    const supabase = getSupabase();

    // 1. Fetch current banners
    const { data: banners, error } = await supabase
      .from('banners')
      .select('*')
      .order('position', { ascending: true });

    if (error) throw error;

    const results = [];

    for (const banner of (banners || [])) {
      const currentImg = banner.image || '';
      
      // If image is an external google thumbnail or stored in Supabase Storage, migrate to Cloudinary
      if (
        currentImg.includes('gstatic.com') ||
        currentImg.includes('encrypted-tbn0') ||
        /supabase\.co\/storage\//i.test(currentImg)
      ) {
        try {
          const res = await fetch(currentImg, {
            headers: {
              'User-Agent': 'Mozilla/5.0'
            }
          });

          if (res.ok) {
            const arrayBuffer = await res.arrayBuffer();
            const buffer = Buffer.from(arrayBuffer);
            const mimeType = res.headers.get('content-type') || 'image/jpeg';

            try {
              const uploaded = await uploadToCloudinary(buffer, {
                folder: 'vestro-wear/banners',
                resourceType: 'image',
                mimeType,
              });
              const newUrl = uploaded.url;

              // Also provide clean default titles if missing
              let title = banner.title;
              if (!title) {
                if (banner.position === 100) title = 'Special Deals';
                else if (banner.position === 200) title = 'Trending Electronics';
                else if (banner.position === 0) title = 'Mega Sale & Offers';
                else title = 'Exclusive Collection';
              }

              let link = banner.link;
              if (!link) link = '/shop';

              const { error: updateError } = await supabase
                .from('banners')
                .update({
                  image: newUrl,
                  title,
                  link,
                  updated_at: new Date().toISOString()
                })
                .eq('id', banner.id);

              if (!updateError) {
                results.push({
                  id: banner.id,
                  position: banner.position,
                  oldImage: currentImg,
                  newImage: newUrl,
                  title
                });
              } else {
                results.push({ id: banner.id, error: updateError.message });
              }
            } catch (uploadErr) {
              results.push({ id: banner.id, uploadError: uploadErr.message });
            }
          }
        } catch (fetchErr) {
          results.push({ id: banner.id, fetchErr: fetchErr.message });
        }
      }
    }

    // 2. Clear caches
    clearCacheByPrefix('banners');
    clearCacheByPrefix('home');
    try {
      revalidateTag('homepage-data');
    } catch (_) {}
    revalidatePath('/', 'layout');
    revalidatePath('/admin/banners');

    return NextResponse.json({
      success: true,
      migratedCount: results.length,
      migratedBanners: results,
      totalBanners: banners?.length || 0
    });
  } catch (err) {
    console.error('Error in fix-banners:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
