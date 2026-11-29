/**
 * POST /api/upload/review-media
 * Upload review images/videos to Cloudinary
 * Used by frontend when submitting a review
 * 🔒 Requires authenticated user session
 */
import { NextResponse } from 'next/server';
import { uploadToCloudinary, CLOUDINARY_FOLDERS, normalizeCloudinaryFolder } from '@/lib/cloudinary';
import { verifyUserToken, verifyAdminToken } from '@/lib/secureJwt';

export const dynamic = 'force-dynamic';

const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_VIDEO_SIZE = 100 * 1024 * 1024; // 100MB
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/mov', 'video/quicktime'];

export async function POST(request) {
  try {
    // 🔒 SECURITY: Only authenticated users/admins can upload media
    const userPayload = await verifyUserToken(request);
    const adminPayload = await verifyAdminToken(request);

    if (!userPayload && !adminPayload) {
      return NextResponse.json(
        { error: 'Unauthorized. Please log in to upload media.' },
        { status: 401 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');
    const folder = normalizeCloudinaryFolder(formData.get('folder') || CLOUDINARY_FOLDERS.REVIEWS);

    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    const isImage = ALLOWED_IMAGE_TYPES.includes(file.type);
    const isVideo = ALLOWED_VIDEO_TYPES.includes(file.type);

    if (!isImage && !isVideo) {
      return NextResponse.json({ error: 'Unsupported file type' }, { status: 400 });
    }

    const maxSize = isVideo ? MAX_VIDEO_SIZE : MAX_IMAGE_SIZE;
    if (file.size > maxSize) {
      return NextResponse.json(
        { error: `File too large (max ${isVideo ? '100MB' : '10MB'})` },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    const result = await uploadToCloudinary(buffer, {
      folder,
      resourceType: isVideo ? 'video' : 'image',
      mimeType: file.type,
      transformation: isImage
        ? [{ width: 1200, height: 1200, crop: 'limit', quality: 'auto:good', fetch_format: 'auto' }]
        : [],
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error('Review media upload error:', error);
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
  }
}
