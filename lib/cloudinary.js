/**
 * Cloudinary Upload Utility
 * Handles server-side Cloudinary uploads with consistent folder organization
 * and optimization so zero images are stored in or served from Supabase.
 */
import { v2 as cloudinary } from 'cloudinary';

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

export const CLOUDINARY_FOLDERS = {
  PRODUCTS: 'vestro-wear/products',
  PRODUCT_VARIANTS: 'vestro-wear/products/variants',
  PRODUCTS_BULK: 'vestro-wear/products/bulk',
  CATEGORIES: 'vestro-wear/categories',
  BANNERS: 'vestro-wear/banners',
  BRANDS: 'vestro-wear/brands',
  LOGO: 'vestro-wear/logo',
  REVIEWS: 'vestro-wear/reviews',
  AVATARS: 'vestro-wear/avatars',
  CHANNELS: 'vestro-wear/channels',
  GENERAL: 'vestro-wear/general',
};

/**
 * Normalize a Cloudinary folder string (strip stray slashes, fallback to vestro-wear/general).
 */
export function normalizeCloudinaryFolder(folder) {
  if (!folder || typeof folder !== 'string') return CLOUDINARY_FOLDERS.GENERAL;
  const cleaned = folder.trim().replace(/^\/+|\/+$/g, '');
  if (!cleaned || cleaned === 'all' || cleaned === '(root)' || cleaned === 'stellar-mart') {
    return CLOUDINARY_FOLDERS.GENERAL;
  }
  return cleaned;
}

/**
 * Upload a buffer or base64 string or remote URL to Cloudinary
 * @param {Buffer|string} fileData - File buffer, base64 data URI, or remote URL
 * @param {object} options - Upload options
 * @returns {Promise<{url, publicId, type}>}
 */
export async function uploadToCloudinary(fileData, options = {}) {
  const {
    folder = CLOUDINARY_FOLDERS.GENERAL,
    resourceType = 'auto',    // 'image' | 'video' | 'auto'
    transformation = [],
    publicId,
  } = options;

  const targetFolder = normalizeCloudinaryFolder(folder);

  // Convert Buffer to base64 data URI if needed
  let uploadData = fileData;
  if (Buffer.isBuffer(fileData)) {
    const base64 = fileData.toString('base64');
    const mimeType = options.mimeType || 'image/jpeg';
    uploadData = `data:${mimeType};base64,${base64}`;
  }

  const uploadOptions = {
    folder: targetFolder,
    resource_type: resourceType,
    transformation,
    quality: 'auto',
    fetch_format: 'auto',
    flags: 'progressive',
  };
  if (publicId) uploadOptions.public_id = publicId;

  const result = await cloudinary.uploader.upload(uploadData, uploadOptions);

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

function isCurrentCloudUrl(url) {
  if (!CLOUDINARY_HOST_RE.test(url)) return false;
  const activeCloud = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  if (!activeCloud) return true;
  const escaped = activeCloud.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^https?:\\/\\/res\\.cloudinary\\.com\\/${escaped}\\/`, 'i').test(url);
}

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
  if (isCurrentCloudUrl(trimmed)) return trimmed;

  const isMandatoryMigration =
    DATA_MEDIA_URI_RE.test(trimmed) ||
    SUPABASE_STORAGE_URL_RE.test(trimmed);
  const isExternalHttp = Boolean(options.uploadExternal || options.mirrorExternal) && /^https?:\/\//i.test(trimmed);

  if (!isMandatoryMigration && !isExternalHttp) return trimmed;

  try {
    const uploaded = await uploadToCloudinary(trimmed, {
      folder: options.folder || CLOUDINARY_FOLDERS.GENERAL,
      resourceType: options.resourceType || 'image',
      transformation: options.transformation || [],
    });
    return uploaded.url;
  } catch (err) {
    if (isMandatoryMigration) {
      throw err;
    }
    console.warn('External image mirror to Cloudinary skipped:', err?.message || err);
    return trimmed;
  }
}

/**
 * Normalize an array of image URLs / data URIs through ensureCloudinaryImageUrl.
 * Supports string entries as well as objects carrying `url`, `image`, or `images[]`.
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
        if (Array.isArray(nextItem.images)) {
          nextItem.images = await ensureCloudinaryImageList(nextItem.images, options);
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
export function getSignedUploadParams(folder = CLOUDINARY_FOLDERS.REVIEWS) {
  const targetFolder = normalizeCloudinaryFolder(folder);
  const timestamp = Math.round(new Date().getTime() / 1000);
  const params = {
    timestamp,
    folder: targetFolder,
    quality: 'auto',
    fetch_format: 'auto',
  };
  const signature = cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET);
  return {
    signature,
    timestamp,
    apiKey: process.env.CLOUDINARY_API_KEY,
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    folder: targetFolder,
  };
}

export default cloudinary;
