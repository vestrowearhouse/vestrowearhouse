/**
 * GET  /api/upload/review-media — issue short-lived Cloudinary signed params for direct client upload (photos & videos)
 * POST /api/upload/review-media — fallback server upload to Cloudinary (ideal for <= 4MB files)
 * 🔒 Requires authenticated user session
 */
import { NextResponse } from 'next/server';
import {
  uploadToCloudinary,
  getSignedUploadParams,
  CLOUDINARY_FOLDERS,
  normalizeCloudinaryFolder,
} from '@/lib/cloudinary';
import { verifyUserToken, verifyAdminToken } from '@/lib/secureJwt';

export const dynamic = 'force-dynamic';

const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_VIDEO_SIZE = 50 * 1024 * 1024; // 50MB
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo'];

export async function GET(request) {
  try {
    const [userPayload, adminPayload] = await Promise.all([
      verifyUserToken(request).catch(() => null),
      verifyAdminToken(request).catch(() => null),
    ]);

    if (!userPayload?.id && !adminPayload) {
      return NextResponse.json(
        { error: 'Please log in to upload review photos or videos.' },
        { status: 401 }
      );
    }

    const signed = getSignedUploadParams(CLOUDINARY_FOLDERS.REVIEWS);
    if (!signed.cloudName || !signed.apiKey || !signed.signature) {
      return NextResponse.json({ error: 'Cloudinary upload is not configured.' }, { status: 500 });
    }

    return NextResponse.json({ success: true, ...signed }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Review media signature error:', error);
    return NextResponse.json({ error: 'Failed to prepare upload' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const [userPayload, adminPayload] = await Promise.all([
      verifyUserToken(request).catch(() => null),
      verifyAdminToken(request).catch(() => null),
    ]);

    if (!userPayload?.id && !adminPayload) {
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
      return NextResponse.json(
        { error: 'Unsupported file type. Upload JPG, PNG, WebP images or MP4/WebM/MOV videos.' },
        { status: 400 }
      );
    }

    const maxSize = isVideo ? MAX_VIDEO_SIZE : MAX_IMAGE_SIZE;
    if (file.size > maxSize) {
      return NextResponse.json(
        { error: `File too large (max ${isVideo ? '50MB' : '10MB'})` },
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
