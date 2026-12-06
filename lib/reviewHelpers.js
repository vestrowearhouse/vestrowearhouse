/**
 * Shared server-side helpers for Vestro Wear House product reviews:
 * - Strictly verifies delivered purchases in Supabase `orders`
 * - Normalizes & mirrors photo/video media to Cloudinary
 * - Serializes MongoDB `Review` documents consistently for storefront, profile, and admin
 */
import { CLOUDINARY_FOLDERS, ensureCloudinaryImageUrl } from '@/lib/cloudinary';
import { Review } from '@/lib/models';

const MAX_REVIEW_MEDIA = 6;
const DELIVERED_STATUS = 'delivered';

export function isOrderDelivered(order) {
  return String(order?.status || '').trim().toLowerCase() === DELIVERED_STATUS;
}

/**
 * Checks if a user has at least one DELIVERED order containing the target product.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {string} productId
 * @param {string} [productSlug]
 * @returns {Promise<{ purchased: boolean, orderId: string | null, orderNumber: string | null }>}
 */
export async function findDeliveredOrderForProduct(supabase, userId, productId, productSlug = '') {
  const uid = String(userId || '').trim();
  const pid = String(productId || '').trim();
  const slug = String(productSlug || '').trim().toLowerCase();

  if (!uid || (!pid && !slug)) {
    return { purchased: false, orderId: null, orderNumber: null };
  }

  const { data: orders, error } = await supabase
    .from('orders')
    .select('id, order_number, items, status')
    .eq('user_id', uid);

  if (error || !Array.isArray(orders) || orders.length === 0) {
    return { purchased: false, orderId: null, orderNumber: null };
  }

  for (const order of orders) {
    if (!isOrderDelivered(order)) continue;
    const items = Array.isArray(order.items) ? order.items : [];
    const found = items.some((item) => {
      const itemId = item?.productId || item?.product_id || item?.id || item?._id;
      if (pid && itemId && String(itemId).trim() === pid) return true;
      const itemSlug = String(item?.slug || item?.product?.slug || '').trim().toLowerCase();
      if (slug && itemSlug && itemSlug === slug) return true;
      return false;
    });

    if (found) {
      return {
        purchased: true,
        orderId: String(order.id),
        orderNumber: order.order_number || String(order.id).slice(0, 8).toUpperCase(),
      };
    }
  }

  return { purchased: false, orderId: null, orderNumber: null };
}

/**
 * Normalizes mixed review media (`media[]` objects and/or `images[]` strings) and
 * ensures images are stored in Cloudinary (`vestro-wear/reviews`).
 */
export async function normalizeReviewMedia(mediaInput = [], imagesInput = []) {
  const combined = [];

  if (Array.isArray(mediaInput)) {
    for (const entry of mediaInput) {
      if (!entry) continue;
      if (typeof entry === 'string') {
        combined.push({ url: entry, type: 'image' });
      } else if (typeof entry === 'object' && entry.url) {
        combined.push({
          url: String(entry.url).trim(),
          publicId: entry.publicId ? String(entry.publicId).trim() : undefined,
          type: entry.type === 'video' ? 'video' : 'image',
          thumbnail: entry.thumbnail ? String(entry.thumbnail).trim() : undefined,
        });
      }
    }
  }

  if (Array.isArray(imagesInput)) {
    for (const url of imagesInput) {
      if (typeof url === 'string' && url.trim()) {
        combined.push({ url: url.trim(), type: 'image' });
      }
    }
  }

  const deduped = [];
  const seen = new Set();

  for (const item of combined) {
    if (deduped.length >= MAX_REVIEW_MEDIA) break;
    if (!item.url || seen.has(item.url)) continue;

    if (item.type === 'video') {
      // Only persist valid remote HTTPS/HTTP video URLs (Cloudinary)
      if (!/^https?:\/\//i.test(item.url)) continue;
      seen.add(item.url);
      deduped.push({
        url: item.url,
        ...(item.publicId ? { publicId: item.publicId } : {}),
        type: 'video',
        ...(item.thumbnail ? { thumbnail: item.thumbnail } : {}),
      });
      continue;
    }

    // Ensure images are stored on Cloudinary (mirrors external/data-URI if needed)
    const cloudUrl = await ensureCloudinaryImageUrl(item.url, {
      folder: CLOUDINARY_FOLDERS.REVIEWS,
      mirrorExternal: true,
    });
    if (!cloudUrl) continue;
    seen.add(cloudUrl);
    deduped.push({
      url: cloudUrl,
      ...(item.publicId ? { publicId: item.publicId } : {}),
      type: 'image',
    });
  }

  return deduped;
}

/**
 * Consistent JSON serializer for MongoDB `Review` documents across storefront, profile, and admin.
 */
export function serializeReview(doc) {
  const replies = Array.isArray(doc.replies) ? doc.replies : [];
  const lastReply = replies.length ? replies[replies.length - 1] : null;
  const media = Array.isArray(doc.media)
    ? doc.media
        .map((m) =>
          typeof m === 'string'
            ? { url: m, type: 'image' }
            : m?.url
              ? {
                  url: m.url,
                  ...(m.publicId ? { publicId: m.publicId } : {}),
                  type: m.type === 'video' ? 'video' : 'image',
                  ...(m.thumbnail ? { thumbnail: m.thumbnail } : {}),
                }
              : null
        )
        .filter(Boolean)
    : [];

  const images = media.filter((m) => m.type !== 'video').map((m) => m.url);
  const videos = media.filter((m) => m.type === 'video');

  return {
    id: String(doc._id),
    product_id: doc.productId,
    product_slug: doc.productSlug || '',
    user_id: doc.userId || null,
    customer_name: doc.userName || 'Customer',
    user_avatar: doc.userAvatar || null,
    rating: Number(doc.rating || 0),
    title: doc.title || '',
    comment: doc.body || '',
    body: doc.body || '',
    media,
    images,
    videos,
    verified_purchase: Boolean(doc.verifiedPurchase),
    order_id: doc.orderId || null,
    admin_reply: lastReply ? lastReply.body || lastReply.message || lastReply.text || null : null,
    status: doc.status || 'pending',
    helpful_count: Number(doc.helpfulCount || 0),
    created_at: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
  };
}

/**
 * Consistent JSON serializer for MongoDB `Question` documents across storefront and admin.
 */
export function serializeQuestion(doc) {
  const replies = Array.isArray(doc.replies) ? doc.replies : [];
  const answerReply =
    replies.find((r) => r.role === 'admin') ||
    replies.find((r) => r.role === 'vendor') ||
    replies[replies.length - 1] ||
    null;

  return {
    id: String(doc._id),
    product_id: doc.productId || '',
    product_slug: doc.productSlug || '',
    user_id: doc.userId || null,
    question: doc.question || '',
    asker_name: doc.userName || 'Anonymous',
    answer: answerReply ? answerReply.body || answerReply.message || answerReply.text || null : null,
    answerer: answerReply ? answerReply.author || answerReply.role || null : null,
    answered_by: answerReply ? answerReply.authorId || answerReply.role || null : null,
    status: doc.status || 'pending',
    created_at: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    answered_at: answerReply?.createdAt ? new Date(answerReply.createdAt).toISOString() : null,
  };
}

/**
 * Checks if a user already reviewed a product in MongoDB.
 */
export async function findExistingUserReview(userId, productId) {
  if (!userId || !productId) return null;
  return Review.findOne({ productId: String(productId), userId: String(userId) }).lean();
}
