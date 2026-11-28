import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { checkAdminAccess, ROLES } from '@/lib/auth';
import { adminSupabase } from '@/lib/dbExplorer';
import { logActivity } from '@/lib/logger';
import { clearCache, clearCacheByPrefix } from '@/lib/api-cache';
import { uploadToCloudinary } from '@/lib/cloudinary';
import connectMongo from '@/lib/mongodb';
import { Brand } from '@/lib/models';

export const dynamic = 'force-dynamic';

function slugifyBrand(input) {
  const cleaned = String(input || '')
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9\u0980-\u09FF]+/g, '-')
    .replace(/--+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `brand-${Date.now().toString(36)}`;
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function getBrandProductCountMap() {
  try {
    const { data, error } = await adminSupabase
      .from('products')
      .select('brand');
    if (error || !Array.isArray(data)) return new Map();

    const map = new Map();
    for (const row of data) {
      const key = String(row?.brand || '').trim().toLowerCase();
      if (!key) continue;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  } catch {
    return new Map();
  }
}

function countProductsForBrand(brandDoc, countMap) {
  const keys = new Set(
    [brandDoc.name_en, brandDoc.slug, brandDoc.name_bn]
      .map((v) => String(v || '').trim().toLowerCase())
      .filter(Boolean)
  );
  let total = 0;
  for (const k of keys) {
    total += countMap.get(k) || 0;
  }
  return total;
}

function serializeBrand(doc, countMap = new Map()) {
  return {
    id: String(doc._id),
    name_bn: doc.name_bn || '',
    name_en: doc.name_en,
    slug: doc.slug,
    logo: doc.logo || '',
    description: doc.description || '',
    is_featured: Boolean(doc.is_featured),
    is_active: doc.is_active !== false,
    product_count: countProductsForBrand(doc, countMap),
    created_at: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    updated_at: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

function bustCatalogCaches() {
  try {
    clearCache('home:v1');
    clearCache('home:v2');
    clearCacheByPrefix('products:');
    revalidatePath('/', 'layout');
    revalidatePath('/shop');
  } catch {
    // ignore revalidate outside request context
  }
}

export async function GET(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR, ROLES.ORDER_MANAGER, ROLES.MODERATOR]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.error === 'No token found' ? 401 : 403 });
    }

    await connectMongo();

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') || '').trim();
    const featured = searchParams.get('featured') || 'all';
    const active = searchParams.get('active') || 'all';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '20', 10) || 20, 1), 100);
    const skip = (page - 1) * limit;

    const filter = {};
    if (featured === 'true') filter.is_featured = true;
    else if (featured === 'false') filter.is_featured = false;

    if (active === 'true') filter.is_active = true;
    else if (active === 'false') filter.is_active = false;

    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ name_en: rx }, { name_bn: rx }, { slug: rx }, { description: rx }];
    }

    const [docs, total, countMap] = await Promise.all([
      Brand.find(filter).sort({ is_featured: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      Brand.countDocuments(filter),
      getBrandProductCountMap(),
    ]);

    return NextResponse.json({
      success: true,
      brands: (docs || []).map((d) => serializeBrand(d, countMap)),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error('[Admin Brands GET] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load brands' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.error === 'No token found' ? 401 : 403 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
    }

    const nameEn = String(body.name_en || '').trim();
    const nameBn = String(body.name_bn || '').trim();
    if (!nameEn) {
      return NextResponse.json({ success: false, error: 'English brand name (name_en) is required' }, { status: 400 });
    }

    const slug = slugifyBrand(body.slug || nameEn);

    await connectMongo();
    const existing = await Brand.findOne({ slug }).lean();
    if (existing) {
      return NextResponse.json({ success: false, error: `Brand slug "${slug}" already exists` }, { status: 409 });
    }

    let logoUrl = typeof body.logo === 'string' ? body.logo.trim() : '';
    if (logoUrl.startsWith('data:image/')) {
      const uploaded = await uploadToCloudinary(logoUrl, {
        folder: 'stellar-mart/brands',
        resourceType: 'image',
      });
      logoUrl = uploaded.url;
    }

    const created = await Brand.create({
      name_en: nameEn,
      name_bn: nameBn,
      slug,
      logo: logoUrl,
      description: typeof body.description === 'string' ? body.description.trim() : '',
      is_featured: Boolean(body.is_featured),
      is_active: body.is_active !== false,
    });

    bustCatalogCaches();
    const countMap = await getBrandProductCountMap();
    const brandObj = serializeBrand(created, countMap);

    await logActivity({
      action: 'BRAND_CREATE',
      category: 'products',
      severity: 'info',
      targetType: 'brand',
      targetId: brandObj.id,
      description: `Created brand "${brandObj.name_en}" (${brandObj.slug})`,
      afterData: brandObj,
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, brand: brandObj }, { status: 201 });
  } catch (error) {
    console.error('[Admin Brands POST] Error:', error);
    return NextResponse.json({ success: false, error: error?.message || 'Failed to create brand' }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.error === 'No token found' ? 401 : 403 });
    }

    const body = await request.json().catch(() => null);
    const id = body?.id;
    if (!id || !/^[0-9a-f]{24}$/i.test(String(id))) {
      return NextResponse.json({ success: false, error: 'Valid brand id is required' }, { status: 400 });
    }

    await connectMongo();
    const existing = await Brand.findById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Brand not found' }, { status: 404 });
    }

    const beforeData = serializeBrand(existing);

    if (body.name_en !== undefined) {
      const nextEn = String(body.name_en).trim();
      if (!nextEn) {
        return NextResponse.json({ success: false, error: 'name_en cannot be empty' }, { status: 400 });
      }
      existing.name_en = nextEn;
    }
    if (body.name_bn !== undefined) existing.name_bn = String(body.name_bn).trim();
    if (body.description !== undefined) existing.description = String(body.description).trim();
    if (typeof body.is_featured === 'boolean') existing.is_featured = body.is_featured;
    if (typeof body.is_active === 'boolean') existing.is_active = body.is_active;

    if (body.slug !== undefined) {
      const nextSlug = slugifyBrand(body.slug || existing.name_en);
      if (nextSlug !== existing.slug) {
        const dup = await Brand.findOne({ slug: nextSlug, _id: { $ne: existing._id } }).lean();
        if (dup) {
          return NextResponse.json({ success: false, error: `Brand slug "${nextSlug}" already exists` }, { status: 409 });
        }
        existing.slug = nextSlug;
      }
    }

    if (body.logo !== undefined) {
      let logoUrl = typeof body.logo === 'string' ? body.logo.trim() : '';
      if (logoUrl.startsWith('data:image/')) {
        const uploaded = await uploadToCloudinary(logoUrl, {
          folder: 'stellar-mart/brands',
          resourceType: 'image',
        });
        logoUrl = uploaded.url;
      }
      existing.logo = logoUrl;
    }

    await existing.save();
    bustCatalogCaches();
    const countMap = await getBrandProductCountMap();
    const afterData = serializeBrand(existing, countMap);

    await logActivity({
      action: 'BRAND_UPDATE',
      category: 'products',
      severity: 'info',
      targetType: 'brand',
      targetId: afterData.id,
      description: `Updated brand "${afterData.name_en}"`,
      beforeData,
      afterData,
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, brand: afterData });
  } catch (error) {
    console.error('[Admin Brands PATCH] Error:', error);
    return NextResponse.json({ success: false, error: error?.message || 'Failed to update brand' }, { status: 500 });
  }
}

export const PUT = PATCH;

export async function DELETE(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.error === 'No token found' ? 401 : 403 });
    }

    const { searchParams } = new URL(request.url);
    let id = searchParams.get('id');
    if (!id) {
      const body = await request.json().catch(() => null);
      id = body?.id;
    }
    if (!id || !/^[0-9a-f]{24}$/i.test(String(id))) {
      return NextResponse.json({ success: false, error: 'Valid brand id is required' }, { status: 400 });
    }

    await connectMongo();
    const brandDoc = await Brand.findById(id).lean();
    if (!brandDoc) {
      return NextResponse.json({ success: false, error: 'Brand not found' }, { status: 404 });
    }

    const countMap = await getBrandProductCountMap();
    const productCount = countProductsForBrand(brandDoc, countMap);
    if (productCount > 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Cannot delete "${brandDoc.name_en}": ${productCount} product(s) still reference this brand.`,
          productCount,
        },
        { status: 409 }
      );
    }

    await Brand.deleteOne({ _id: brandDoc._id });
    bustCatalogCaches();

    await logActivity({
      action: 'BRAND_DELETE',
      category: 'products',
      severity: 'warning',
      targetType: 'brand',
      targetId: String(brandDoc._id),
      description: `Deleted brand "${brandDoc.name_en}" (${brandDoc.slug})`,
      beforeData: serializeBrand(brandDoc),
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, message: `Deleted brand "${brandDoc.name_en}".` });
  } catch (error) {
    console.error('[Admin Brands DELETE] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete brand' }, { status: 500 });
  }
}
