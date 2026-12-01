/**
 * Keeps `products.rating` / `products.review_count` in Postgres in sync with
 * the MongoDB review collection.
 *
 * Design: reviews live in MongoDB (unbounded growth), while product rows keep
 * just two derived numbers. That way the Postgres table stays tiny no matter
 * how many reviews the shop collects.
 */
import { Review } from '@/lib/models';
import { getSupabaseAdmin } from '@/lib/supabase';

/**
 * Recalculate and persist the aggregate rating for one product.
 * Never throws for a missing product — it simply updates zero rows.
 *
 * @param {string} productId — Postgres product id (as stored on the review)
 * @returns {Promise<{ rating: number, reviewCount: number }>}
 */
export async function syncProductRating(productId) {
  const id = String(productId || '').trim();
  if (!id) return { rating: 0, reviewCount: 0 };

  const stats = await Review.aggregate([
    { $match: { productId: id, status: 'approved' } },
    {
      $group: {
        _id: null,
        avgRating: { $avg: '$rating' },
        reviewCount: { $sum: 1 },
      },
    },
  ]);

  const avg = Number(stats[0]?.avgRating || 0);
  const reviewCount = Number(stats[0]?.reviewCount || 0);
  const rating = Math.round(avg * 10) / 10;

  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('products')
      .update({ rating, review_count: reviewCount })
      .eq('id', id);

    if (error) {
      console.warn('[ProductRating] Could not update product aggregate:', error.message);
    }
  } catch (error) {
    // Postgres being unavailable must never block a review submission.
    console.warn('[ProductRating] Supabase update skipped:', error?.message || error);
  }

  return { rating, reviewCount };
}
