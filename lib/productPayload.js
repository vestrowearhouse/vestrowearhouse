/**
 * Schema-safe payload builder and SKU registry linker for the Supabase `products` table.
 * Prevents PostgREST PGRST204 errors caused by unsupported/legacy columns (e.g. vendor_id,
 * nameBn, descriptionBn, top-level size_code/color_code) while keeping price, stock,
 * discount, and status fields consistent across single create, edit, and bulk import.
 */

const PRODUCTS_WRITABLE_COLUMNS = new Set([
  'name',
  'slug',
  'description',
  'shortDescription',
  'price',
  'regularPrice',
  'sellingPrice',
  'oldPrice',
  'original_price',
  'discountPercent',
  'category',
  'category_slug',
  'category_code',
  'sku',
  'legacy_sku',
  'brand',
  'tags',
  'images',
  'featuredImage',
  'stock',
  'stockQuantity',
  'stockStatus',
  'isFeatured',
  'isNewArrival',
  'isBestSeller',
  'isActive',
  'status',
  'rating',
  'review_count',
  'sold_count',
  'attributes',
  'variants',
  'sizes',
  'colors',
  'updated_at',
]);

function toNonNegativeNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function toNonNegativeInt(value, fallback = 0) {
  const num = parseInt(value, 10);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

/**
 * Normalizes and whitelists a product object against the live `products` table schema.
 *
 * @param {object} input - Raw product payload from admin UI, bulk import, or SKU assigner.
 * @returns {object} Safe object ready for Supabase `.insert()` or `.update()`.
 */
export function buildSafeProductPayload(input = {}) {
  const sellingPrice = toNonNegativeNumber(
    input.sellingPrice ?? input.price ?? input.regularPrice,
    0
  );
  const regularPrice = toNonNegativeNumber(
    input.regularPrice ?? input.oldPrice ?? sellingPrice,
    sellingPrice
  );
  const stockQuantity = toNonNegativeInt(
    input.stockQuantity ?? input.stock,
    0
  );
  const isActive = input.isActive !== undefined ? Boolean(input.isActive) : true;
  const discountPercent =
    regularPrice > sellingPrice && regularPrice > 0
      ? Math.round(((regularPrice - sellingPrice) / regularPrice) * 100)
      : 0;

  const normalized = {
    ...input,
    name: typeof input.name === 'string' ? input.name.trim() : input.name,
    description: input.description || null,
    shortDescription: input.shortDescription || null,
    sellingPrice,
    price: sellingPrice,
    regularPrice,
    oldPrice: regularPrice,
    discountPercent,
    stockQuantity,
    stock: stockQuantity,
    stockStatus: stockQuantity > 0 ? 'in_stock' : 'out_of_stock',
    category: input.category ? String(input.category).trim() : null,
    sku: input.sku ? String(input.sku).trim() : null,
    brand: input.brand ? String(input.brand).trim() : undefined,
    tags: Array.isArray(input.tags) ? input.tags : [],
    images: Array.isArray(input.images) ? input.images : [],
    featuredImage: input.featuredImage || null,
    isFeatured: Boolean(input.isFeatured),
    isNewArrival: input.isNewArrival !== undefined ? Boolean(input.isNewArrival) : false,
    isBestSeller: Boolean(input.isBestSeller),
    isActive,
    status: isActive ? 'active' : 'inactive',
    attributes: Array.isArray(input.attributes) ? input.attributes : [],
    variants: Array.isArray(input.variants) ? input.variants : [],
    updated_at: new Date().toISOString(),
  };

  if (normalized.brand === undefined) {
    delete normalized.brand;
  }

  const safePayload = {};
  for (const [key, value] of Object.entries(normalized)) {
    if (PRODUCTS_WRITABLE_COLUMNS.has(key) && value !== undefined) {
      safePayload[key] = value;
    }
  }
  return safePayload;
}

/**
 * Resolves `category_slug` from the `categories` table when missing on the payload.
 */
export async function resolveCategorySlug(supabase, categoryId, fallbackSlug = null) {
  if (fallbackSlug) return fallbackSlug;
  if (!categoryId) return null;
  try {
    const { data } = await supabase
      .from('categories')
      .select('slug')
      .eq('id', categoryId)
      .maybeSingle();
    return data?.slug || null;
  } catch {
    return null;
  }
}

/**
 * Backfills `sku_registry.product_id` once a new product row is created.
 */
export async function linkRegisteredSKUsToProduct(supabase, product) {
  if (!product?.id) return;
  const skus = [];
  if (product.sku) skus.push(product.sku);
  if (Array.isArray(product.variants)) {
    for (const variant of product.variants) {
      if (variant?.sku) skus.push(variant.sku);
    }
  }
  const uniqueSkus = Array.from(new Set(skus));
  if (uniqueSkus.length === 0) return;

  await supabase
    .from('sku_registry')
    .update({ product_id: product.id })
    .in('sku', uniqueSkus);
}
