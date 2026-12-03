import { NextResponse } from 'next/server';
import { checkAdminAccess, ROLES } from '@/lib/auth';
import { logActivity } from '@/lib/logger';
import { clearCache, clearCacheByPrefix } from '@/lib/api-cache';
import { revalidatePath } from 'next/cache';
import { updateProductEmbedding } from '@/lib/ai-embeddings';
import {
  ensureCloudinaryImageUrl,
  ensureCloudinaryImageList,
  CLOUDINARY_FOLDERS,
} from '@/lib/cloudinary';
import { adminSupabase } from '@/lib/dbExplorer';
import { assignProductAndVariantSKUs } from '@/lib/skuServer';
import { buildSafeProductPayload, linkRegisteredSKUsToProduct } from '@/lib/productPayload';
import { parseCleanNumber, splitImageUrls } from '@/lib/csvHelper';

export const dynamic = 'force-dynamic';

function createSlug(name) {
  const base = (name || 'product')
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9\u0980-\u09FF]+/g, '-')
    .replace(/--+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
  const prefix = base || 'prod';
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
}

export async function POST(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR]);
    if (!auth.authorized) {
      return NextResponse.json({ error: 'Unauthorized - Admin access required' }, { status: 403 });
    }

    const body = await request.json();
    const rawItems = Array.isArray(body) ? body : (body.products || body.items || []);

    if (!rawItems || rawItems.length === 0) {
      return NextResponse.json({ error: 'No product data provided. Please provide an array of products.' }, { status: 400 });
    }

    if (rawItems.length > 1000) {
      return NextResponse.json({ error: 'Max 1000 products allowed per bulk batch.' }, { status: 400 });
    }

    const supabase = adminSupabase;

    // Fetch existing categories for flexible matching (id, slug, name, normalized singular/plural)
    const categoryMap = new Map();
    const categorySlugById = new Map();
    const normalizeCatKey = (v) => String(v || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    try {
      const { data: allCats } = await supabase.from('categories').select('id, name, slug');
      if (allCats) {
        allCats.forEach(c => {
          if (c.id) {
            categoryMap.set(c.id.toLowerCase(), c.id);
            if (c.slug) categorySlugById.set(c.id, c.slug);
          }
          if (c.slug) {
            categoryMap.set(c.slug.toLowerCase(), c.id);
            categoryMap.set(normalizeCatKey(c.slug), c.id);
          }
          if (c.name) {
            const nameLower = c.name.trim().toLowerCase();
            categoryMap.set(nameLower, c.id);
            const norm = normalizeCatKey(nameLower);
            categoryMap.set(norm, c.id);
            if (norm.endsWith('s') && norm.length > 3) {
              categoryMap.set(norm.slice(0, -1), c.id);
            }
          }
        });
      }
    } catch (catErr) {
      console.warn('Could not fetch categories for mapping:', catErr);
    }

    const validProducts = [];
    const validationErrors = [];

    for (let index = 0; index < rawItems.length; index++) {
      const item = rawItems[index];
      const rowIndex = index + 1;

      if (!item.name || typeof item.name !== 'string' || !item.name.trim()) {
        validationErrors.push({ row: rowIndex, item, reason: 'Product name is required' });
        continue;
      }

      const name = item.name.trim();

      // Parse prices (handles "1,250", "৳ 890", numbers, etc.)
      const rawSelling = item.sellingPrice !== undefined && item.sellingPrice !== '' ? item.sellingPrice : (item.price !== undefined && item.price !== '' ? item.price : item.regularPrice);
      const rawRegular = item.regularPrice !== undefined && item.regularPrice !== '' ? item.regularPrice : (item.oldPrice !== undefined && item.oldPrice !== '' ? item.oldPrice : rawSelling);

      const sellingPrice = parseCleanNumber(rawSelling);
      const regularPrice = parseCleanNumber(rawRegular);

      if (isNaN(sellingPrice) || sellingPrice < 0) {
        validationErrors.push({ row: rowIndex, item, reason: 'Invalid or missing selling price' });
        continue;
      }

      // Stock
      const rawStock = item.stockQuantity !== undefined ? item.stockQuantity : (item.stock !== undefined ? item.stock : 0);
      const parsedStock = parseCleanNumber(rawStock);
      const stockQuantity = Math.max(0, Number.isFinite(parsedStock) ? Math.floor(parsedStock) : 0);

      // Category resolution (prefers more specific subCategory when both are provided)
      const resolveCatMatch = (raw) => {
        if (!raw) return null;
        const catStr = String(raw).trim();
        if (!catStr) return null;
        const norm = normalizeCatKey(catStr);
        const matched =
          categoryMap.get(catStr.toLowerCase()) ||
          categoryMap.get(norm) ||
          (norm.endsWith('s') && norm.length > 3 ? categoryMap.get(norm.slice(0, -1)) : null);
        if (matched) return matched;
        return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(catStr)
          ? catStr
          : null;
      };
      const categoryId = resolveCatMatch(item.subCategory) || resolveCatMatch(item.category);

      // Images formatting & Cloudinary mirroring for external URLs / base64
      const rawImages = splitImageUrls(
        item.images || item.image || '',
        item.featuredImage || item.featured_image || ''
      );

      const images = await ensureCloudinaryImageList(rawImages, {
        folder: CLOUDINARY_FOLDERS.PRODUCTS_BULK,
        mirrorExternal: true,
      });

      let featuredImage = item.featuredImage || item.featured_image || (images.length > 0 ? images[0] : null);
      if (typeof featuredImage === 'string' && featuredImage.trim()) {
        featuredImage = await ensureCloudinaryImageUrl(featuredImage, {
          folder: CLOUDINARY_FOLDERS.PRODUCTS_BULK,
          mirrorExternal: true,
        });
      }
      if (!featuredImage && images.length > 0) {
        featuredImage = images[0];
      }

      // Tags formatting
      let tags = [];
      if (Array.isArray(item.tags)) {
        tags = item.tags.map(t => String(t).trim()).filter(Boolean);
      } else if (typeof item.tags === 'string' && item.tags.trim()) {
        tags = item.tags.split(',').map(t => t.trim()).filter(Boolean);
      }

      // Description formatting
      const description = item.description ? String(item.description).trim() : null;
      const shortDescription = (item.shortDescription || item.short_description) ? String(item.shortDescription || item.short_description).trim() : null;

      // Generate custom or sanitized slug
      let slug = item.slug ? String(item.slug).trim().toLowerCase().replace(/[^a-z0-9\u0980-\u09FF-]+/g, '-') : '';
      if (!slug) {
        slug = createSlug(name);
      }

      // Parse optional Sizes / Colors columns into attributes & variants
      const splitCommaValues = (val) => {
        if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
        if (typeof val === 'string' && val.trim()) {
          return val.split(/[,;|]+/).map((v) => v.trim()).filter(Boolean);
        }
        return [];
      };
      const parsedSizes = splitCommaValues(item.sizes);
      const parsedColors = splitCommaValues(item.colors);

      let attributes = Array.isArray(item.attributes) ? item.attributes : [];
      let variants = Array.isArray(item.variants)
        ? item.variants.map(({ sku: _vSku, legacy_sku: _vLeg, ...restVar }) => restVar)
        : [];

      if (attributes.length === 0 && (parsedSizes.length > 0 || parsedColors.length > 0)) {
        if (parsedSizes.length > 0) attributes.push({ name: 'Size', values: parsedSizes });
        if (parsedColors.length > 0) attributes.push({ name: 'Color', values: parsedColors });
      }

      if (variants.length === 0 && attributes.length > 0) {
        const sizeList = parsedSizes.length > 0 ? parsedSizes : [null];
        const colorList = parsedColors.length > 0 ? parsedColors : [null];
        const combos = [];
        for (const sz of sizeList) {
          for (const col of colorList) {
            const combo = {};
            if (sz) combo.Size = sz;
            if (col) combo.Color = col;
            if (Object.keys(combo).length > 0) combos.push(combo);
          }
        }
        const perVarStock = combos.length > 0 ? Math.max(0, Math.floor(stockQuantity / combos.length)) : stockQuantity;
        variants = combos.map((combination) => ({
          id: `var-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: Object.values(combination).join(' / '),
          combination,
          price: sellingPrice,
          sellingPrice,
          regularPrice: !isNaN(regularPrice) ? regularPrice : sellingPrice,
          stock: perVarStock,
          enabled: true,
        }));
      }

      validProducts.push({
        _originalIndex: rowIndex,
        name,
        slug,
        description,
        shortDescription,
        regularPrice: !isNaN(regularPrice) ? regularPrice : sellingPrice,
        sellingPrice: sellingPrice,
        price: sellingPrice,
        oldPrice: !isNaN(regularPrice) ? regularPrice : sellingPrice,
        stockQuantity,
        stock: stockQuantity,
        stockStatus: stockQuantity > 0 ? 'in_stock' : 'out_of_stock',
        category: categoryId,
        category_slug: categoryId ? (categorySlugById.get(categoryId) || null) : null,
        sku: null,
        category_code: null,
        legacy_sku: null,
        brand: item.brand ? String(item.brand).trim() : null,
        tags,
        sizes: parsedSizes,
        colors: parsedColors,
        images,
        featuredImage,
        isFeatured: Boolean(item.isFeatured || item.featured),
        isNewArrival: item.isNewArrival !== undefined ? Boolean(item.isNewArrival) : true,
        isBestSeller: Boolean(item.isBestSeller),
        isActive: item.isActive !== undefined ? Boolean(item.isActive) : true,
        attributes,
        variants
      });
    }

    if (validProducts.length === 0) {
      return NextResponse.json({
        success: false,
        message: 'No valid products could be processed.',
        total: rawItems.length,
        insertedCount: 0,
        failedCount: validationErrors.length,
        errors: validationErrors
      }, { status: 400 });
    }

    // Insert into Supabase in chunks of 50
    const CHUNK_SIZE = 50;
    const successfullyInserted = [];
    const insertionErrors = [...validationErrors];
    const insertedIds = [];

    for (let i = 0; i < validProducts.length; i += CHUNK_SIZE) {
      const chunk = validProducts.slice(i, i + CHUNK_SIZE);
      const readyToInsert = [];

      // Assign standard immutable SKUs and category codes before bulk insertion.
      // Ignore any client-sent sku/category_code/legacy_sku fields.
      // If SKU assignment throws for a product, do NOT insert it; add it to the failed list.
      for (const item of chunk) {
        const { _originalIndex, sku: _ignoredSku, category_code: _ignoredCatCode, legacy_sku: _ignoredLegacySku, ...clean } = item;
        try {
          const skuAssignment = await assignProductAndVariantSKUs(supabase, {
            categoryId: clean.category,
            variants: clean.variants,
            attributes: clean.attributes,
          });
          const safeRow = buildSafeProductPayload({
            ...clean,
            sku: skuAssignment.sku,
            category_code: skuAssignment.category_code,
            variants: skuAssignment.variants,
          });
          readyToInsert.push({
            ...safeRow,
            _originalIndex,
          });
        } catch (skuErr) {
          console.error(`SKU assignment failed for row ${_originalIndex} (${item.name}):`, skuErr);
          insertionErrors.push({
            row: _originalIndex,
            name: item.name,
            reason: `SKU assignment failed: ${skuErr.message || 'Unknown SKU error'}`
          });
        }
      }

      if (readyToInsert.length > 0) {
        const cleanInsertChunk = readyToInsert.map(({ _originalIndex, ...clean }) => clean);
        const { data, error } = await supabase
          .from('products')
          .insert(cleanInsertChunk)
          .select('id, name, slug, sku, variants');

        if (!error && data) {
          successfullyInserted.push(...data);
          data.forEach(p => {
            insertedIds.push(p.id);
            linkRegisteredSKUsToProduct(supabase, p).catch(() => {});
          });
        } else {
          // Fallback: If chunk insert failed, insert individually to rescue valid items
          for (const singleItem of readyToInsert) {
            const { _originalIndex, ...cleanSingle } = singleItem;
            const { data: singleData, error: singleError } = await supabase
              .from('products')
              .insert([cleanSingle])
              .select('id, name, slug, sku, variants')
              .single();

            if (!singleError && singleData) {
              successfullyInserted.push(singleData);
              insertedIds.push(singleData.id);
              linkRegisteredSKUsToProduct(supabase, singleData).catch(() => {});
            } else {
              insertionErrors.push({
                row: _originalIndex,
                name: singleItem.name,
                sku: singleItem.sku,
                reason: singleError?.message || 'Database insert failed'
              });
            }
          }
        }
      }
    }

    // Background Embedding Generation
    if (insertedIds.length > 0) {
      Promise.all(insertedIds.slice(0, 50).map(id => updateProductEmbedding(id).catch(() => {}))).catch(() => {});
    }

    // Invalidate caches
    try {
      clearCache('home:v1');
      clearCacheByPrefix('products:');
      revalidatePath('/', 'layout');
      revalidatePath('/admin/products');
    } catch (cacheErr) {
      console.warn('Cache revalidation warning:', cacheErr);
    }

    // Activity Log
    await logActivity({
      action: 'BULK_CREATE_PRODUCTS',
      category: 'products',
      targetType: 'product',
      description: `Bulk imported ${successfullyInserted.length} products (Errors: ${insertionErrors.length})`,
      afterData: { insertedCount: successfullyInserted.length, failedCount: insertionErrors.length },
      req: request
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      total: rawItems.length,
      insertedCount: successfullyInserted.length,
      failedCount: insertionErrors.length,
      inserted: successfullyInserted,
      errors: insertionErrors
    }, { status: 201 });

  } catch (err) {
    console.error('Bulk products POST error:', err);
    return NextResponse.json({
      error: 'An unexpected error occurred during bulk product import: ' + (err.message || 'Unknown error')
    }, { status: 500 });
  }
}
