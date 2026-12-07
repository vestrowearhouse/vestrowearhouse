import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import { cookies } from 'next/headers';
import { revalidatePath, revalidateTag } from 'next/cache';
import { clearCacheByPrefix } from '@/lib/api-cache';
import { getSupabaseAdmin } from '@/lib/supabase';
import { assignProductAndVariantSKUs } from '@/lib/skuServer';
import {
  buildSafeProductPayload,
  resolveCategorySlug,
  linkRegisteredSKUsToProduct,
} from '@/lib/productPayload';
import { logActivity } from '@/lib/logger';
import { reportApiError } from '@/lib/pageLogger';
import { autoPurgeAffected } from '@/lib/cacheManager';
import { ensureCloudinaryImageUrl, ensureCloudinaryImageList } from '@/lib/cloudinary';

// Lazy initialize Supabase client
const getSupabaseClient = () => {
  return getSupabaseAdmin();
};

// Helper function to verify admin token
// GET handler for fetching a single product by ID
export async function GET(request, { params }) {
  const { id } = params;

  try {
    const supabase = getSupabaseClient();
    const cookieStore = cookies();
    const adminToken = cookieStore.get('adminToken')?.value;
    const isAdmin = adminToken ? Boolean(await verifyAdminToken(request)) : false;

    let queryBuilder = supabase
      .from('products')
      .select('*')
      .eq('id', id);

    // Non-admin users should only see active products
    if (!isAdmin) {
      queryBuilder = queryBuilder.or('"isActive".eq.true,"isActive".is.null');
    }

    const { data, error } = await queryBuilder.single();

    if (error || !data) {
      reportApiError({ req: request, statusCode: 404, errorType: 'ApiProductNotFound', err: new Error(`Product ${id} not found`) }).catch(() => {});
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const product = {
      ...data,
      store_name: 'Vestro Wear House',
      is_official: true,
      vendor_id: null,
      vendor_logo: '/tab-icon.png',
      vendor: {
        id: 'vestro',
        shop_name: 'Vestro Wear House',
        owner_name: 'Vestro Wear House',
        logo_url: '/tab-icon.png',
        is_verified: true,
        verification_badge: 'Official Brand Store',
        is_official: true,
        rating: 4.9,
        total_reviews: 1250,
        shop_address: 'Dhaka, Bangladesh',
        response_rate: '100%',
        on_time_delivery: '99.9%',
        fulfilled_by: 'Vestro Direct'
      }
    };

    return NextResponse.json({ product });

  } catch (error) {
    console.error(`Fetch product error (ID: ${id}):`, error);
    reportApiError({ req: request, statusCode: 500, err: error }).catch(() => {});
    return NextResponse.json({ error: 'Failed to fetch product' }, { status: 500 });
  }
}



// PUT handler for updating a product
export async function PUT(request, { params }) {
  const { id } = params;

  try {
    // Verify admin authentication
    const cookieStore = cookies();
    const adminToken = cookieStore.get('adminToken')?.value;
    if (!adminToken || !(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Unauthorized - admin access required' }, { status: 401 });
    }

    const supabase = getSupabaseClient();
    const data = await request.json();

    // Fetch full existing product row for immutable audit diff & SKU/category locking
    const { data: existingProduct } = await supabase
      .from('products')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    // Process variant SKUs and maintain immutability
    let finalSku = existingProduct?.sku || data.sku || null;
    let finalCategoryCode = existingProduct?.category_code || data.category_code || null;
    let finalVariants = Array.isArray(data.variants) ? data.variants : (existingProduct?.variants || []);

    if (existingProduct) {
      try {
        const skuAssignment = await assignProductAndVariantSKUs(supabase, {
          categoryId: existingProduct.category || data.category,
          categoryCode: existingProduct.category_code || data.category_code,
          variants: finalVariants,
          attributes: data.attributes,
          existingProduct
        });
        finalSku = skuAssignment.sku;
        finalCategoryCode = skuAssignment.category_code;
        finalVariants = skuAssignment.variants;
      } catch (skuErr) {
        console.error('Update SKU assignment warning:', skuErr);
      }
    }

    const normalizedImages = await ensureCloudinaryImageList(data.images || [], {
      folder: 'vestro-wear/products',
      mirrorExternal: true,
    });
    const normalizedFeaturedImage = data.featuredImage
      ? await ensureCloudinaryImageUrl(data.featuredImage, {
          folder: 'vestro-wear/products',
          mirrorExternal: true,
        })
      : null;
    if (Array.isArray(finalVariants) && finalVariants.length > 0) {
      finalVariants = await ensureCloudinaryImageList(finalVariants, {
        folder: 'vestro-wear/products/variants',
        mirrorExternal: true,
      });
    }

    const resolvedCategory = existingProduct?.sku
      ? existingProduct.category
      : (data.category && data.category !== '' ? data.category : null);
    const resolvedCategorySlug = await resolveCategorySlug(
      supabase,
      resolvedCategory,
      data.category_slug || existingProduct?.category_slug || null
    );

    // Construct schema-safe payload to match the live `products` table
    const updateData = buildSafeProductPayload({
      name: data.name,
      description: data.description || null,
      shortDescription: data.shortDescription || null,
      regularPrice: data.oldPrice || data.regularPrice || 0,
      sellingPrice: data.price || data.sellingPrice || 0,
      price: data.price || data.sellingPrice || 0,
      oldPrice: data.oldPrice || data.regularPrice || 0,
      stockQuantity: data.stock || data.stockQuantity || 0,
      stock: data.stock || data.stockQuantity || 0,
      category: resolvedCategory,
      category_slug: resolvedCategorySlug,
      category_code: finalCategoryCode,
      sku: finalSku,
      brand: data.brand || null,
      tags: data.tags || [],
      images: normalizedImages,
      featuredImage: normalizedFeaturedImage,
      isFeatured: data.isFeatured || false,
      isNewArrival: data.isNewArrival || false,
      isBestSeller: data.isBestSeller || false,
      isActive: data.isActive !== undefined ? data.isActive : true,
      attributes: Array.isArray(data.attributes) ? data.attributes : [],
      variants: finalVariants,
      ...(data.sold_count !== undefined && !isNaN(Number(data.sold_count)) ? { sold_count: Math.max(0, Number(data.sold_count)) } : {}),
      ...(data.rating !== undefined && !isNaN(Number(data.rating)) ? { rating: Math.min(5, Math.max(0, Number(data.rating))) } : {}),
      ...(data.review_count !== undefined && !isNaN(Number(data.review_count)) ? { review_count: Math.max(0, Number(data.review_count)) } : {}),
    });

    const { data: updatedProduct, error } = await supabase
      .from('products')
      .update(updateData)
      .eq('id', id)
      .select('*')
      .single();

    if (error) throw error;
    if (!updatedProduct) return NextResponse.json({ error: 'Product not found' }, { status: 404 });

    await linkRegisteredSKUsToProduct(supabase, updatedProduct).catch(() => {});

    await logActivity({
      action: 'PRODUCT_UPDATE',
      category: 'products',
      targetType: 'product',
      targetId: String(id),
      description: `Updated product "${updatedProduct.name || updateData.name}"${updatedProduct.sellingPrice !== undefined ? ` (৳${updatedProduct.sellingPrice}, Stock: ${updatedProduct.stockQuantity ?? updatedProduct.stock ?? 0})` : ''}`,
      beforeData: existingProduct || null,
      afterData: updatedProduct,
      details: {
        name: updatedProduct.name,
        sku: updatedProduct.sku,
        sellingPrice: updatedProduct.sellingPrice,
        stockQuantity: updatedProduct.stockQuantity,
      },
      req: request,
    }).catch(() => {});

    // Non-blocking embedding generation in background
    try {
      const { updateProductEmbedding } = require('@/lib/ai-embeddings');
      updateProductEmbedding(id).catch(() => {});
    } catch (embErr) {}

    // Invalidate affected pages & API caches cleanly
    try {
      clearCacheByPrefix('products');
      clearCacheByPrefix('home');
      revalidatePath('/');
      revalidatePath('/shop');
      const targetSlug = updatedProduct.slug || existingProduct?.slug;
      if (targetSlug) revalidatePath(`/product/${encodeURIComponent(targetSlug)}`);
      revalidateTag('homepage-data');
    } catch (_) {}
    await autoPurgeAffected({
      entityType: 'product',
      productSlug: updatedProduct.slug || existingProduct?.slug || '',
      categorySlug: updatedProduct.category_slug || existingProduct?.category_slug || '',
      reason: 'product_update',
      request,
    }).catch(() => {});

    return NextResponse.json({ message: 'Product updated successfully', product: { ...updatedProduct, _id: id } });

  } catch (error) {
    console.error(`Update product error (ID: ${id}):`, error);
    const errorMessage = error?.message || error?.details || 'Failed to update product';
    const errorCode = error?.code || 'DB_ERROR';
    return NextResponse.json({
      error: errorMessage,
      code: errorCode,
      details: error?.details || null
    }, { status: 500 });
  }
}

// PATCH handler for quick toggling (isFeatured, isNewArrival, isBestSeller, isActive)
export async function PATCH(request, { params }) {
  const { id } = params;

  try {
    const cookieStore = cookies();
    const adminToken = cookieStore.get('adminToken')?.value;
    if (!adminToken || !(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Unauthorized - admin access required' }, { status: 401 });
    }

    const supabase = getSupabaseClient();
    const data = await request.json();

    const allowedFlags = ['isFeatured', 'isNewArrival', 'isBestSeller', 'isActive'];
    const updateData = { updated_at: new Date().toISOString() };

    let hasChanges = false;
    for (const flag of allowedFlags) {
      if (data[flag] !== undefined) {
        updateData[flag] = Boolean(data[flag]);
        hasChanges = true;
      }
    }

    if (!hasChanges) {
      return NextResponse.json({ error: 'No valid status fields provided to update' }, { status: 400 });
    }

    const { data: beforeFlags } = await supabase
      .from('products')
      .select('id, name, isFeatured, isNewArrival, isBestSeller, isActive')
      .eq('id', id)
      .maybeSingle();

    const { data: updatedProduct, error } = await supabase
      .from('products')
      .update(updateData)
      .eq('id', id)
      .select('id, name, isFeatured, isNewArrival, isBestSeller, isActive')
      .single();

    if (error) throw error;
    if (!updatedProduct) return NextResponse.json({ error: 'Product not found' }, { status: 404 });

    await logActivity({
      action: 'PRODUCT_TOGGLE',
      category: 'products',
      targetType: 'product',
      targetId: String(id),
      description: `Toggled flags on product "${updatedProduct.name || id}"`,
      beforeData: beforeFlags || null,
      afterData: updatedProduct,
      req: request,
    }).catch(() => {});

    // Invalidate affected pages & API caches
    try {
      clearCacheByPrefix('products');
      clearCacheByPrefix('home');
      revalidatePath('/');
      revalidatePath('/shop');
      if (updatedProduct.slug) revalidatePath(`/product/${encodeURIComponent(updatedProduct.slug)}`);
      revalidateTag('homepage-data');
    } catch (_) {}
    await autoPurgeAffected({
      entityType: 'product',
      productSlug: updatedProduct.slug || '',
      categorySlug: updatedProduct.category_slug || '',
      reason: 'product_toggle',
      request,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: 'Product status updated successfully',
      product: updatedProduct
    });

  } catch (error) {
    console.error(`Toggle product status error (ID: ${id}):`, error);
    return NextResponse.json({ error: 'Failed to update product status' }, { status: 500 });
  }
}

// DELETE handler for deleting a product
export async function DELETE(request, { params }) {
  const { id } = params;

  try {
    // Verify admin authentication
    const cookieStore = cookies();
    const adminToken = cookieStore.get('adminToken')?.value;
    if (!adminToken || !(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Unauthorized - admin access required' }, { status: 401 });
    }

    const supabase = getSupabaseClient();
    const { data: beforeProduct } = await supabase
      .from('products')
      .select('id, name, sku, slug, category, category_slug, sellingPrice, regularPrice, stockQuantity, isActive')
      .eq('id', id)
      .maybeSingle();

    const { error } = await supabase.from('products').delete().eq('id', id);

    if (error) throw error;

    await logActivity({
      action: 'PRODUCT_DELETE',
      category: 'products',
      severity: 'warning',
      targetType: 'product',
      targetId: String(id),
      description: `Deleted product "${beforeProduct?.name || id}"${beforeProduct?.sku ? ` (${beforeProduct.sku})` : ''}`,
      beforeData: beforeProduct || { id },
      afterData: null,
      req: request,
    }).catch(() => {});

    // Invalidate affected pages & API caches
    try {
      clearCacheByPrefix('products');
      clearCacheByPrefix('home');
      revalidatePath('/');
      revalidatePath('/shop');
      if (beforeProduct?.slug) revalidatePath(`/product/${encodeURIComponent(beforeProduct.slug)}`);
      revalidateTag('homepage-data');
    } catch (_) {}
    await autoPurgeAffected({
      entityType: 'product',
      productSlug: beforeProduct?.slug || '',
      categorySlug: beforeProduct?.category_slug || '',
      reason: 'product_delete',
      request,
    }).catch(() => {});

    return NextResponse.json({ message: 'Product deleted successfully' }, { status: 200 });

  } catch (error) {
    console.error(`Delete product error (ID: ${id}):`, error);
    return NextResponse.json({ error: 'Failed to delete product' }, { status: 500 });
  }
}