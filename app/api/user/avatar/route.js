import { NextResponse } from 'next/server';
import { verifyUserToken } from '@/lib/secureJwt';
import { getSupabaseAdmin } from '@/lib/supabase';
import { uploadToCloudinary, CLOUDINARY_FOLDERS } from '@/lib/cloudinary';

export const dynamic = 'force-dynamic';

const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2MB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

export async function POST(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized. Please log in again.' }, { status: 401 });
    }

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json({ success: false, error: 'Invalid upload form data.' }, { status: 400 });
    }

    const file = formData.get('avatar') || formData.get('file');
    if (!file || typeof file === 'string') {
      return NextResponse.json({ success: false, error: 'Please select an image file to upload.' }, { status: 400 });
    }

    const mimeType = String(file.type || '').toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        { success: false, error: 'Only JPG, PNG, and WebP images are allowed.' },
        { status: 400 }
      );
    }

    if (typeof file.size === 'number' && file.size > MAX_AVATAR_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Image size must be 2MB or smaller.' },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!buffer.length || buffer.length > MAX_AVATAR_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Uploaded file is empty or exceeds the 2MB limit.' },
        { status: 400 }
      );
    }

    const uploaded = await uploadToCloudinary(buffer, {
      folder: CLOUDINARY_FOLDERS.AVATARS,
      resourceType: 'image',
      mimeType,
      transformation: [{ width: 400, height: 400, crop: 'fill', gravity: 'face', quality: 'auto:good', fetch_format: 'auto' }],
    });

    const supabase = getSupabaseAdmin();
    const userId = tokenData.id;
    const now = new Date().toISOString();

    const { data: updatedUser, error: userErr } = await supabase
      .from('users')
      .update({ avatar: uploaded.url, updated_at: now })
      .eq('id', userId)
      .select('id, avatar')
      .maybeSingle();

    if (userErr) throw userErr;

    if (!updatedUser) {
      const { data: updatedAdmin, error: adminErr } = await supabase
        .from('admins')
        .update({ avatar: uploaded.url, updated_at: now })
        .eq('id', userId)
        .select('id, avatar')
        .maybeSingle();

      if (adminErr) throw adminErr;
      if (!updatedAdmin) {
        return NextResponse.json({ success: false, error: 'Account not found.' }, { status: 404 });
      }
    }

    return NextResponse.json({
      success: true,
      url: uploaded.url,
      avatar: uploaded.url,
    });
  } catch (error) {
    console.error('[UserAvatar] POST error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to upload profile photo. Please try again.' },
      { status: 500 }
    );
  }
}
