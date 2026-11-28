import { NextResponse } from 'next/server';
import { checkAdminAccess, ROLES } from '@/lib/auth';
import { logActivity } from '@/lib/logger';
import connectMongo from '@/lib/mongodb';
import { Subscriber } from '@/lib/models';

export const dynamic = 'force-dynamic';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializeSubscriber(doc) {
  return {
    id: String(doc._id),
    email: doc.email,
    is_subscribed: doc.is_subscribed !== false,
    subscribed_at: doc.subscribed_at ? new Date(doc.subscribed_at).toISOString() : (doc.createdAt ? new Date(doc.createdAt).toISOString() : null),
    unsubscribed_at: doc.unsubscribed_at ? new Date(doc.unsubscribed_at).toISOString() : null,
    source: doc.source || 'manual',
    created_at: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
  };
}

export async function GET(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR, ROLES.ORDER_MANAGER, ROLES.MODERATOR]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.error === 'No token found' ? 401 : 403 });
    }

    await connectMongo();

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || 'all';
    const q = (searchParams.get('q') || '').trim();
    const sort = searchParams.get('sort') === 'oldest' ? 'oldest' : 'newest';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '25', 10) || 25, 1), 200);
    const skip = (page - 1) * limit;

    const filter = {};
    if (status === 'active') filter.is_subscribed = true;
    else if (status === 'unsubscribed') filter.is_subscribed = false;

    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ email: rx }, { source: rx }];
    }

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const sortSpec = sort === 'oldest' ? { subscribed_at: 1, createdAt: 1 } : { subscribed_at: -1, createdAt: -1 };

    const [docs, filteredTotal, totalAll, activeCount, unsubscribedCount, newLast30Days] = await Promise.all([
      Subscriber.find(filter).sort(sortSpec).skip(skip).limit(limit).lean(),
      Subscriber.countDocuments(filter),
      Subscriber.countDocuments({}),
      Subscriber.countDocuments({ is_subscribed: true }),
      Subscriber.countDocuments({ is_subscribed: false }),
      Subscriber.countDocuments({ subscribed_at: { $gte: thirtyDaysAgo } }),
    ]);

    return NextResponse.json({
      success: true,
      subscribers: (docs || []).map(serializeSubscriber),
      summary: {
        total: totalAll,
        active: activeCount,
        unsubscribed: unsubscribedCount,
        newLast30Days,
      },
      pagination: {
        page,
        limit,
        total: filteredTotal,
        totalPages: Math.max(1, Math.ceil(filteredTotal / limit)),
      },
    });
  } catch (error) {
    console.error('[Admin Subscribers GET] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load subscribers' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.error === 'No token found' ? 401 : 403 });
    }

    const body = await request.json().catch(() => null);
    const rawEmail = String(body?.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(rawEmail)) {
      return NextResponse.json({ success: false, error: 'Please enter a valid email address' }, { status: 400 });
    }

    await connectMongo();
    const existing = await Subscriber.findOne({ email: rawEmail }).lean();
    if (existing) {
      return NextResponse.json(
        {
          success: false,
          error: existing.is_subscribed
            ? 'This email is already subscribed.'
            : 'This email already exists as unsubscribed. Use Resubscribe instead.',
        },
        { status: 409 }
      );
    }

    const created = await Subscriber.create({
      email: rawEmail,
      is_subscribed: true,
      subscribed_at: new Date(),
      unsubscribed_at: null,
      source: typeof body?.source === 'string' && body.source.trim() ? body.source.trim().slice(0, 40) : 'manual',
    });

    const serialized = serializeSubscriber(created);

    await logActivity({
      action: 'SUBSCRIBER_ADD',
      category: 'users',
      severity: 'info',
      targetType: 'subscriber',
      targetId: serialized.id,
      description: `Added newsletter subscriber (${serialized.email})`,
      afterData: { source: serialized.source, is_subscribed: true },
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, subscriber: serialized }, { status: 201 });
  } catch (error) {
    console.error('[Admin Subscribers POST] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to add subscriber' }, { status: 500 });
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
    if (!id || !/^[0-9a-f]{24}$/i.test(String(id)) || typeof body?.is_subscribed !== 'boolean') {
      return NextResponse.json({ success: false, error: 'Valid id and boolean is_subscribed are required' }, { status: 400 });
    }

    await connectMongo();
    const doc = await Subscriber.findById(id);
    if (!doc) {
      return NextResponse.json({ success: false, error: 'Subscriber not found' }, { status: 404 });
    }

    const beforeStatus = doc.is_subscribed;
    doc.is_subscribed = body.is_subscribed;
    if (body.is_subscribed) {
      doc.subscribed_at = new Date();
      doc.unsubscribed_at = null;
    } else {
      doc.unsubscribed_at = new Date();
    }
    await doc.save();

    const serialized = serializeSubscriber(doc);

    await logActivity({
      action: 'SUBSCRIBER_UPDATE',
      category: 'users',
      severity: 'info',
      targetType: 'subscriber',
      targetId: serialized.id,
      description: `${serialized.is_subscribed ? 'Resubscribed' : 'Unsubscribed'} subscriber (${serialized.email})`,
      beforeData: { is_subscribed: beforeStatus },
      afterData: { is_subscribed: serialized.is_subscribed },
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, subscriber: serialized });
  } catch (error) {
    console.error('[Admin Subscribers PATCH] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update subscriber' }, { status: 500 });
  }
}
