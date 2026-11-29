/**
 * Cloudinary Upload Utility
 * Handles server-side Cloudinary uploads with optimization
 */
import { v2 as cloudinary } from 'cloudinary';

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

/**
 * Upload a buffer or base64 string to Cloudinary
 * @param {Buffer|string} fileData - File buffer or base64 data URI
 * @param {object} options - Upload options
 * @returns {Promise<{url, publicId, type}>}
 */
export async function uploadToCloudinary(fileData, options = {}) {
  const {
    folder = 'stellar-mart',
    resourceType = 'auto',    // 'image' | 'video' | 'auto'
    transformation = [],
  } = options;

  // Convert Buffer to base64 data URI if needed
  let uploadData = fileData;
  if (Buffer.isBuffer(fileData)) {
    const base64 = fileData.toString('base64');
    const mimeType = options.mimeType || 'image/jpeg';
    uploadData = `data:${mimeType};base64,${base64}`;
  }

  const result = await cloudinary.uploader.upload(uploadData, {
    folder,
    resource_type: resourceType,
    transformation,
    quality: 'auto',
    fetch_format: 'auto',
    flags: 'progressive',
  });

  return {
    url: result.secure_url,
    publicId: result.public_id,
    type: result.resource_type === 'video' ? 'video' : 'image',
    thumbnail: result.resource_type === 'video'
      ? cloudinary.url(result.public_id, {
          resource_type: 'video',
          format: 'jpg',
          transformation: [{ width: 400, height: 400, crop: 'fill' }],
          secure: true,
        })
      : null,
    width: result.width,
    height: result.height,
    bytes: result.bytes,
  };
}

/**
 * Delete a file from Cloudinary by publicId
 * @param {string} publicId
 * @param {string} resourceType 'image' | 'video'
 */
export async function deleteFromCloudinary(publicId, resourceType = 'image') {
  return cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
}

const CLOUDINARY_HOST_RE = /^https?:\/\/res\.cloudinary\.com\//i;
const DATA_MEDIA_URI_RE = /^data:(image|video)\//i;
const SUPABASE_STORAGE_URL_RE = /^https?:\/\/[^/]*supabase\.co\/storage\//i;

/**
 * Normalize an image value so data URIs and Supabase Storage URLs are
 * uploaded/migrated into Cloudinary and never persisted to the database.
 * @param {string|null|undefined} input
 * @param {object} options
 * @returns {Promise<string|null|undefined>}
 */
export async function ensureCloudinaryImageUrl(input, options = {}) {
  if (input === null || input === undefined) return input;
  if (typeof input !== 'string') return input;

  const trimmed = input.trim();
  if (!trimmed) return '';
  if (CLOUDINARY_HOST_RE.test(trimmed)) return trimmed;

  const shouldUpload =
    DATA_MEDIA_URI_RE.test(trimmed) ||
    SUPABASE_STORAGE_URL_RE.test(trimmed) ||
    (Boolean(options.uploadExternal) && /^https?:\/\//i.test(trimmed));

  if (!shouldUpload) return trimmed;

  const uploaded = await uploadToCloudinary(trimmed, {
    folder: options.folder || 'vestro-wear',
    resourceType: options.resourceType || 'image',
    transformation: options.transformation || [],
  });
  return uploaded.url;
}

/**
 * Normalize an array of image URLs / data URIs through ensureCloudinaryImageUrl.
 * Supports string entries as well as objects carrying a `url` or `image` field.
 * @param {Array} list
 * @param {object} options
 * @returns {Promise<Array>}
 */
export async function ensureCloudinaryImageList(list, options = {}) {
  if (!Array.isArray(list)) return [];
  const results = await Promise.all(
    list.map(async (item) => {
      if (typeof item === 'string') {
        return ensureCloudinaryImageUrl(item, options);
      }
      if (item && typeof item === 'object') {
        const nextItem = { ...item };
        if (typeof nextItem.url === 'string') {
          nextItem.url = await ensureCloudinaryImageUrl(nextItem.url, options);
        }
        if (typeof nextItem.image === 'string') {
          nextItem.image = await ensureCloudinaryImageUrl(nextItem.image, options);
        }
        return nextItem;
      }
      return item;
    })
  );
  return results.filter((item) => (typeof item === 'string' ? item.length > 0 : Boolean(item)));
}

/**
 * Generate a signed upload URL for direct client-side uploads (optional)
 */
export function getSignedUploadParams(folder = 'stellar-mart/reviews') {
  const timestamp = Math.round(new Date().getTime() / 1000);
  const params = {
    timestamp,
    folder,
    quality: 'auto',
    fetch_format: 'auto',
  };
  const signature = cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET);
  return {
    signature,
    timestamp,
    apiKey: process.env.CLOUDINARY_API_KEY,
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    folder,
  };
}

export default cloudinary;
