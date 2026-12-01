import { NextResponse } from 'next/server';
import connectMongo from '@/lib/mongodb';
import { ShippingZone, ShippingMethod, ShippingSetting } from '@/lib/models';
import { checkAdminAccess, ROLES } from '@/lib/auth';
import { logActivity } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const WRITE_ROLES = [ROLES.SUPER_ADMIN, ROLES.EDITOR, ROLES.ORDER_MANAGER];
const OBJECT_ID_RE = /^[0-9a-f]{24}$/i;
const METHOD_TYPES = ['flat_rate', 'free_shipping', 'weight_based', 'local_pickup'];
const MAX_MONEY = 100000;

/**
 * Shipped defaults — mirror the rates the storefront used before this page
 * existed, so nothing changes for customers until an admin edits them.
 */
const DEFAULT_ZONES = [
  {
    name: 'Inside Dhaka City',
    slug: 'inside-dhaka-city',
    description: 'Metro Dhaka — same city delivery with our own riders.',
    areas: ['dhaka', 'mirpur', 'gulshan', 'banani', 'dhanmondi', 'uttara', 'mohammadpur', 'motijheel', 'bashundhara', 'mohakhali', 'badda', 'tejgaon'],
    cost: 60,
    estimatedDeliveryDays: '1-2',
    isActive: true,
    isDefault: false,
    sortOrder: 1,
  },
  {
    name: 'Dhaka Suburb',
    slug: 'dhaka-suburb',
    description: 'Greater Dhaka — Savar, Gazipur, Narayanganj and nearby districts.',
    areas: ['savar', 'keraniganj', 'gazipur', 'narayanganj', 'manikganj', 'manikgonj', 'tongi', 'narsingdi', 'munshiganj'],
    cost: 80,
    estimatedDeliveryDays: '1-3',
    isActive: true,
    isDefault: false,
    sortOrder: 2,
  },
  {
    name: 'Outside Dhaka',
    slug: 'outside-dhaka',
    description: 'Nationwide delivery through our courier partners.',
    areas: [],
    cost: 120,
    estimatedDeliveryDays: '3-5',
    isActive: true,
    isDefault: true,
    sortOrder: 3,
  },
];

const DEFAULT_METHODS = [
  {
    name: 'Standard Delivery',
    description: 'Regular courier delivery to your address.',
    type: 'flat_rate',
    extraCharge: 0,
    minimumOrderAmount: 0,
    estimatedDeliveryDays: '2-5',
    isActive: true,
    isDefault: true,
    sortOrder: 1,
  },
  {
    name: 'Express Delivery',
    description: 'Priority handling, delivered faster.',
    type: 'flat_rate',
    extraCharge: 100,
    minimumOrderAmount: 0,
    estimatedDeliveryDays: '1-2',
    isActive: true,
    isDefault: false,
    sortOrder: 2,
  },
  {
    name: 'Store Pickup',
    description: 'Collect the order yourself from our Dhaka outlet.',
    type: 'local_pickup',
    extraCharge: 0,
    minimumOrderAmount: 0,
    estimatedDeliveryDays: 'Same day',
    isActive: true,
    isDefault: false,
    sortOrder: 3,
  },
];

const DEFAULT_SETTINGS = {
  freeShippingThreshold: 0,
  codEnabled: true,
  pickupEnabled: true,
  returnWindowDays: 7,
  note: '',
};

// ── Helpers ─────────────────────────────────────────────────────────────────
function slugify(input) {
  const cleaned = String(input || '')
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9\u0980-\u09FF]+/g, '-')
    .replace(/--+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `zone-${Date.now().toString(36)}`;
}

function clampMoney(value, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(Math.round(n), MAX_MONEY);
}

function cleanText(value, max = 200) {
  return String(value ?? '').trim().slice(0, max);
}

function cleanAreas(value) {
  const list = Array.isArray(value)
    ? value
    : String(value ?? '').split(',');
  const seen = new Set();
  for (const raw of list) {
    const area = cleanText(raw, 60).toLowerCase();
    if (area) seen.add(area);
  }
  return Array.from(seen).slice(0, 60);
}

function serializeZone(doc) {
  return {
    id: String(doc._id),
    _id: String(doc._id),
    name: doc.name || '',
    slug: doc.slug || '',
    description: doc.description || '',
    areas: Array.isArray(doc.areas) ? doc.areas : [],
    cost: Number(doc.cost || 0),
    estimatedDeliveryDays: doc.estimatedDeliveryDays || '',
    isActive: doc.isActive !== false,
    isDefault: Boolean(doc.isDefault),
    sortOrder: Number(doc.sortOrder || 0),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

function serializeMethod(doc) {
  return {
    id: String(doc._id),
    _id: String(doc._id),
    name: doc.name || '',
    description: doc.description || '',
    type: METHOD_TYPES.includes(doc.type) ? doc.type : 'flat_rate',
    extraCharge: Number(doc.extraCharge || 0),
    cost: Number(doc.extraCharge || 0), // legacy field name kept for compatibility
    minimumOrderAmount: Number(doc.minimumOrderAmount || 0),
    estimatedDeliveryDays: doc.estimatedDeliveryDays || '',
    isActive: doc.isActive !== false,
    isDefault: Boolean(doc.isDefault),
    sortOrder: Number(doc.sortOrder || 0),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

function serializeSettings(doc) {
  if (!doc) return { ...DEFAULT_SETTINGS };
  return {
    freeShippingThreshold: Number(doc.freeShippingThreshold || 0),
    codEnabled: doc.codEnabled !== false,
    pickupEnabled: doc.pickupEnabled !== false,
    returnWindowDays: Number(doc.returnWindowDays ?? 7),
    note: doc.note || '',
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

async function ensureSeeded() {
  const [zoneCount, methodCount] = await Promise.all([
    ShippingZone.estimatedDocumentCount(),
    ShippingMethod.estimatedDocumentCount(),
  ]);
  try {
    if (zoneCount === 0) await ShippingZone.insertMany(DEFAULT_ZONES, { ordered: false });
    if (methodCount === 0) await ShippingMethod.insertMany(DEFAULT_METHODS, { ordered: false });
  } catch (error) {
    // Two cold requests can race on first load — a duplicate slug is harmless.
    if (error?.code !== 11000) throw error;
  }
}

async function requireAdmin() {
  const auth = await checkAdminAccess(WRITE_ROLES);
  if (!auth.authorized) {
    const status = auth.error === 'No token found' ? 401 : 403;
    return { ok: false, response: NextResponse.json({ error: auth.error || 'Unauthorized' }, { status }) };
  }
  return { ok: true, user: auth.user };
}

// ── GET /api/shipping ───────────────────────────────────────────────────────
export async function GET() {
  try {
    await connectMongo();
    await ensureSeeded();

    const [zones, methods, settings] = await Promise.all([
      ShippingZone.find({}).sort({ sortOrder: 1, createdAt: 1 }).lean(),
      ShippingMethod.find({}).sort({ sortOrder: 1, createdAt: 1 }).lean(),
      ShippingSetting.findOne({ key: 'default' }).lean(),
    ]);

    return NextResponse.json(
      {
        success: true,
        zones: zones.map(serializeZone),
        methods: methods.map(serializeMethod),
        settings: serializeSettings(settings),
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('[Shipping] GET failed:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Could not load shipping configuration',
        zones: [],
        methods: [],
        settings: { ...DEFAULT_SETTINGS },
      },
      { status: 500 }
    );
  }
}

// ── POST /api/shipping?type=zone|method|settings ────────────────────────────
export async function POST(request) {
  const admin = await requireAdmin();
  if (!admin.ok) return admin.response;

  try {
    await connectMongo();
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'method';
    const body = await request.json().catch(() => ({}));

    if (type === 'zone') {
      const name = cleanText(body.name, 80);
      if (!name) return NextResponse.json({ error: 'Zone name is required' }, { status: 400 });

      const count = await ShippingZone.countDocuments({});
      const baseSlug = slugify(body.slug || name);
      let slug = baseSlug;
      let n = 2;
      while (await ShippingZone.exists({ slug })) slug = `${baseSlug}-${n++}`;

      const created = await ShippingZone.create({
        name,
        slug,
        description: cleanText(body.description, 200),
        areas: cleanAreas(body.areas),
        cost: clampMoney(body.cost),
        estimatedDeliveryDays: cleanText(body.estimatedDeliveryDays, 30),
        isActive: body.isActive !== false,
        isDefault: count === 0 ? true : Boolean(body.isDefault),
        sortOrder: count + 1,
      });

      if (created.isDefault) {
        await ShippingZone.updateMany({ _id: { $ne: created._id } }, { $set: { isDefault: false } });
      }

      await logActivity({
        action: 'SHIPPING_ZONE_CREATE',
        category: 'shipping',
        targetType: 'shipping_zone',
        targetId: String(created._id),
        description: `Created shipping zone "${name}" (৳${created.cost})`,
      });

      return NextResponse.json({ success: true, zone: serializeZone(created) }, { status: 201 });
    }

    if (type === 'settings') {
      const patch = {
        freeShippingThreshold: clampMoney(body.freeShippingThreshold),
        codEnabled: body.codEnabled !== false,
        pickupEnabled: body.pickupEnabled !== false,
        returnWindowDays: Math.min(Math.max(Number(body.returnWindowDays ?? 7) || 0, 0), 90),
        note: cleanText(body.note, 400),
        updatedBy: admin.user?.name || admin.user?.email || 'Admin',
      };
      const doc = await ShippingSetting.findOneAndUpdate(
        { key: 'default' },
        { $set: patch },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      );

      await logActivity({
        action: 'SHIPPING_SETTINGS_UPDATE',
        category: 'shipping',
        targetType: 'shipping_settings',
        targetId: 'default',
        description: patch.freeShippingThreshold > 0
          ? `Free shipping over ৳${patch.freeShippingThreshold}`
          : 'Free shipping disabled',
      });

      return NextResponse.json({ success: true, settings: serializeSettings(doc) });
    }

    // type === 'method'
    const name = cleanText(body.name, 80);
    if (!name) return NextResponse.json({ error: 'Method name is required' }, { status: 400 });

    const count = await ShippingMethod.countDocuments({});
    const created = await ShippingMethod.create({
      name,
      description: cleanText(body.description, 200),
      type: METHOD_TYPES.includes(body.type) ? body.type : 'flat_rate',
      extraCharge: clampMoney(body.extraCharge ?? body.cost),
      minimumOrderAmount: clampMoney(body.minimumOrderAmount),
      estimatedDeliveryDays: cleanText(body.estimatedDeliveryDays, 30),
      isActive: body.isActive !== false,
      isDefault: count === 0 ? true : Boolean(body.isDefault),
      sortOrder: count + 1,
    });

    if (created.isDefault) {
      await ShippingMethod.updateMany({ _id: { $ne: created._id } }, { $set: { isDefault: false } });
    }

    await logActivity({
      action: 'SHIPPING_METHOD_CREATE',
      category: 'shipping',
      targetType: 'shipping_method',
      targetId: String(created._id),
      description: `Created shipping method "${name}"`,
    });

    return NextResponse.json({ success: true, method: serializeMethod(created) }, { status: 201 });
  } catch (error) {
    console.error('[Shipping] POST failed:', error);
    return NextResponse.json({ error: 'Could not create shipping entry' }, { status: 500 });
  }
}

// ── PUT /api/shipping?type=zone|method ──────────────────────────────────────
export async function PUT(request) {
  const admin = await requireAdmin();
  if (!admin.ok) return admin.response;

  try {
    await connectMongo();
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'method';
    const body = await request.json().catch(() => ({}));
    const id = String(body.id || body._id || '');

    if (!OBJECT_ID_RE.test(id)) {
      return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
    }

    if (type === 'zone') {
      const doc = await ShippingZone.findById(id);
      if (!doc) return NextResponse.json({ error: 'Zone not found' }, { status: 404 });

      const before = { name: doc.name, cost: doc.cost, isActive: doc.isActive };

      if (body.name !== undefined) {
        const name = cleanText(body.name, 80);
        if (!name) return NextResponse.json({ error: 'Zone name is required' }, { status: 400 });
        doc.name = name;
      }
      if (body.description !== undefined) doc.description = cleanText(body.description, 200);
      if (body.areas !== undefined) doc.areas = cleanAreas(body.areas);
      if (body.cost !== undefined) doc.cost = clampMoney(body.cost);
      if (body.estimatedDeliveryDays !== undefined) {
        doc.estimatedDeliveryDays = cleanText(body.estimatedDeliveryDays, 30);
      }
      if (body.isActive !== undefined) doc.isActive = Boolean(body.isActive);
      if (body.isDefault !== undefined) doc.isDefault = Boolean(body.isDefault);
      if (body.sortOrder !== undefined) doc.sortOrder = Number(body.sortOrder) || 0;

      await doc.save();

      if (doc.isDefault) {
        await ShippingZone.updateMany({ _id: { $ne: doc._id } }, { $set: { isDefault: false } });
      }

      await logActivity({
        action: 'SHIPPING_ZONE_UPDATE',
        category: 'shipping',
        targetType: 'shipping_zone',
        targetId: id,
        description: `Updated shipping zone "${doc.name}"`,
        beforeData: before,
        afterData: { name: doc.name, cost: doc.cost, isActive: doc.isActive },
      });

      return NextResponse.json({ success: true, zone: serializeZone(doc) });
    }

    const doc = await ShippingMethod.findById(id);
    if (!doc) return NextResponse.json({ error: 'Method not found' }, { status: 404 });

    if (body.name !== undefined) {
      const name = cleanText(body.name, 80);
      if (!name) return NextResponse.json({ error: 'Method name is required' }, { status: 400 });
      doc.name = name;
    }
    if (body.description !== undefined) doc.description = cleanText(body.description, 200);
    if (body.type !== undefined && METHOD_TYPES.includes(body.type)) doc.type = body.type;
    if (body.extraCharge !== undefined || body.cost !== undefined) {
      doc.extraCharge = clampMoney(body.extraCharge ?? body.cost);
    }
    if (body.minimumOrderAmount !== undefined) {
      doc.minimumOrderAmount = clampMoney(body.minimumOrderAmount);
    }
    if (body.estimatedDeliveryDays !== undefined) {
      doc.estimatedDeliveryDays = cleanText(body.estimatedDeliveryDays, 30);
    }
    if (body.isActive !== undefined) doc.isActive = Boolean(body.isActive);
    if (body.isDefault !== undefined) doc.isDefault = Boolean(body.isDefault);
    if (body.sortOrder !== undefined) doc.sortOrder = Number(body.sortOrder) || 0;

    await doc.save();

    if (doc.isDefault) {
      await ShippingMethod.updateMany({ _id: { $ne: doc._id } }, { $set: { isDefault: false } });
    }

    await logActivity({
      action: 'SHIPPING_METHOD_UPDATE',
      category: 'shipping',
      targetType: 'shipping_method',
      targetId: id,
      description: `Updated shipping method "${doc.name}"`,
    });

    return NextResponse.json({ success: true, method: serializeMethod(doc) });
  } catch (error) {
    console.error('[Shipping] PUT failed:', error);
    return NextResponse.json({ error: 'Could not update shipping entry' }, { status: 500 });
  }
}

// ── DELETE /api/shipping?type=zone|method&id=... ────────────────────────────
export async function DELETE(request) {
  const admin = await requireAdmin();
  if (!admin.ok) return admin.response;

  try {
    await connectMongo();
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'method';
    const id = searchParams.get('id') || '';

    if (!OBJECT_ID_RE.test(id)) {
      return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
    }

    if (type === 'zone') {
      const total = await ShippingZone.countDocuments({});
      if (total <= 1) {
        return NextResponse.json(
          { error: 'At least one shipping zone must exist — edit it instead.' },
          { status: 400 }
        );
      }

      const doc = await ShippingZone.findByIdAndDelete(id);
      if (!doc) return NextResponse.json({ error: 'Zone not found' }, { status: 404 });

      if (doc.isDefault) {
        const next = await ShippingZone.findOne({}).sort({ sortOrder: 1 });
        if (next) {
          next.isDefault = true;
          await next.save();
        }
      }

      await logActivity({
        action: 'SHIPPING_ZONE_DELETE',
        category: 'shipping',
        targetType: 'shipping_zone',
        targetId: id,
        description: `Deleted shipping zone "${doc.name}"`,
        severity: 'warning',
      });

      return NextResponse.json({ success: true });
    }

    const total = await ShippingMethod.countDocuments({});
    if (total <= 1) {
      return NextResponse.json(
        { error: 'At least one shipping method must exist — edit it instead.' },
        { status: 400 }
      );
    }

    const doc = await ShippingMethod.findByIdAndDelete(id);
    if (!doc) return NextResponse.json({ error: 'Method not found' }, { status: 404 });

    if (doc.isDefault) {
      const next = await ShippingMethod.findOne({}).sort({ sortOrder: 1 });
      if (next) {
        next.isDefault = true;
        await next.save();
      }
    }

    await logActivity({
      action: 'SHIPPING_METHOD_DELETE',
      category: 'shipping',
      targetType: 'shipping_method',
      targetId: id,
      description: `Deleted shipping method "${doc.name}"`,
      severity: 'warning',
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Shipping] DELETE failed:', error);
    return NextResponse.json({ error: 'Could not delete shipping entry' }, { status: 500 });
  }
}
