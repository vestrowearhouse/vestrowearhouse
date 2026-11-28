import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { checkAdminAccess, ROLES } from '@/lib/auth';
import { adminSupabase } from '@/lib/dbExplorer';
import { logActivity } from '@/lib/logger';
import connectMongo from '@/lib/mongodb';
import { Campaign, Subscriber } from '@/lib/models';

export const dynamic = 'force-dynamic';

const VALID_CHANNELS = ['email', 'sms', 'both'];
const VALID_AUDIENCES = ['subscribers', 'registered_users', 'all'];
const VALID_STATUSES = ['draft', 'active', 'paused', 'scheduled', 'completed'];
const OBJECT_ID_RE = /^[0-9a-f]{24}$/i;

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializeCampaign(doc) {
  return {
    id: String(doc._id),
    name: doc.name || '',
    channel: doc.channel || 'email',
    subject: doc.subject || '',
    message: doc.message || '',
    audience_type: doc.audience_type || 'subscribers',
    status: doc.status || 'draft',
    budget: Number(doc.budget || 0),
    spent: Number(doc.spent || 0),
    conversions: Number(doc.conversions || 0),
    scheduled_at: doc.scheduled_at ? new Date(doc.scheduled_at).toISOString() : null,
    created_by: doc.created_by || '',
    created_at: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    updated_at: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

async function getAudiencePreviewCounts() {
  const emailSubscribersCount = await Subscriber.countDocuments({ is_subscribed: true });

  let smsUsersCount = 0;
  let smsCountError = false;
  try {
    const { count, error } = await adminSupabase
      .from('users')
      .select('id', { count: 'exact', head: true });
    if (error) {
      smsCountError = true;
    } else {
      smsUsersCount = Number(count || 0);
    }
  } catch {
    smsCountError = true;
  }

  return {
    emailSubscribersCount: Number(emailSubscribersCount || 0),
    smsUsersCount,
    smsCountError,
  };
}

export async function GET(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR, ROLES.MODERATOR]);
    if (!auth.authorized) {
      return NextResponse.json(
        { error: auth.error || 'Unauthorized' },
        { status: auth.error === 'No token found' ? 401 : 403 }
      );
    }

    await connectMongo();

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || 'all';
    const channel = searchParams.get('channel') || 'all';
    const q = (searchParams.get('q') || '').trim();
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '20', 10) || 20, 1), 100);
    const skip = (page - 1) * limit;

    const filter = {};
    if (VALID_STATUSES.includes(status)) filter.status = status;
    if (VALID_CHANNELS.includes(channel)) filter.channel = channel;
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ name: rx }, { subject: rx }, { message: rx }];
    }

    const [docs, total, statusAgg, audience] = await Promise.all([
      Campaign.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Campaign.countDocuments(filter),
      Campaign.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            budgetSum: { $sum: '$budget' },
          },
        },
      ]),
      getAudiencePreviewCounts(),
    ]);

    const summary = {
      all: 0,
      draft: 0,
      active: 0,
      paused: 0,
      scheduled: 0,
      completed: 0,
      totalBudget: 0,
    };

    for (const row of statusAgg || []) {
      if (row._id && row._id in summary) {
        summary[row._id] = row.count;
        summary.all += row.count;
      }
      summary.totalBudget += Number(row.budgetSum || 0);
    }

    return NextResponse.json({
      success: true,
      campaigns: (docs || []).map(serializeCampaign),
      summary,
      audience,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error('[Admin Campaigns GET] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load campaigns' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR]);
    if (!auth.authorized) {
      return NextResponse.json(
        { error: auth.error || 'Unauthorized' },
        { status: auth.error === 'No token found' ? 401 : 403 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
    }

    const name = String(body.name || '').trim();
    if (!name) {
      return NextResponse.json({ success: false, error: 'Campaign name is required' }, { status: 400 });
    }

    const channel = VALID_CHANNELS.includes(body.channel) ? body.channel : 'email';
    const audienceType = VALID_AUDIENCES.includes(body.audience_type)
      ? body.audience_type
      : channel === 'sms'
      ? 'registered_users'
      : channel === 'both'
      ? 'all'
      : 'subscribers';
    const status = VALID_STATUSES.includes(body.status) ? body.status : 'draft';
    const scheduledAt = body.scheduled_at ? new Date(body.scheduled_at) : null;
    if (scheduledAt && Number.isNaN(scheduledAt.getTime())) {
      return NextResponse.json({ success: false, error: 'Invalid scheduled_at date' }, { status: 400 });
    }

    await connectMongo();
    const actor = auth.user?.username || auth.user?.email || String(auth.user?.id || 'admin');

    const created = await Campaign.create({
      name: name.slice(0, 160),
      channel,
      subject: String(body.subject || '').trim().slice(0, 220),
      message: String(body.message || '').trim().slice(0, 5000),
      audience_type: audienceType,
      status,
      budget: Math.max(0, Number(body.budget || 0) || 0),
      spent: Math.max(0, Number(body.spent || 0) || 0),
      conversions: Math.max(0, parseInt(body.conversions || 0, 10) || 0),
      scheduled_at: scheduledAt,
      created_by: actor,
    });

    try {
      revalidatePath('/admin/campaigns');
    } catch {}

    const serialized = serializeCampaign(created);

    await logActivity({
      action: 'CAMPAIGN_CREATE',
      category: 'marketing',
      severity: 'info',
      targetType: 'campaign',
      targetId: serialized.id,
      description: `Created ${serialized.channel} campaign "${serialized.name}" (${serialized.status})`,
      afterData: { name: serialized.name, channel: serialized.channel, status: serialized.status, budget: serialized.budget },
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, campaign: serialized }, { status: 201 });
  } catch (error) {
    console.error('[Admin Campaigns POST] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create campaign' }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR]);
    if (!auth.authorized) {
      return NextResponse.json(
        { error: auth.error || 'Unauthorized' },
        { status: auth.error === 'No token found' ? 401 : 403 }
      );
    }

    const body = await request.json().catch(() => null);
    const id = body?.id;
    if (!id || !OBJECT_ID_RE.test(String(id))) {
      return NextResponse.json({ success: false, error: 'Valid campaign id is required' }, { status: 400 });
    }

    await connectMongo();
    const doc = await Campaign.findById(id);
    if (!doc) {
      return NextResponse.json({ success: false, error: 'Campaign not found' }, { status: 404 });
    }

    const beforeStatus = doc.status;

    if (body.action === 'toggle_pause') {
      doc.status = doc.status === 'active' ? 'paused' : 'active';
    } else {
      if (body.name !== undefined) {
        const cleanName = String(body.name).trim();
        if (!cleanName) {
          return NextResponse.json({ success: false, error: 'Campaign name cannot be empty' }, { status: 400 });
        }
        doc.name = cleanName.slice(0, 160);
      }
      if (body.channel !== undefined && VALID_CHANNELS.includes(body.channel)) doc.channel = body.channel;
      if (body.subject !== undefined) doc.subject = String(body.subject).trim().slice(0, 220);
      if (body.message !== undefined) doc.message = String(body.message).trim().slice(0, 5000);
      if (body.audience_type !== undefined && VALID_AUDIENCES.includes(body.audience_type)) {
        doc.audience_type = body.audience_type;
      }
      if (body.status !== undefined) {
        if (!VALID_STATUSES.includes(body.status)) {
          return NextResponse.json({ success: false, error: 'Invalid campaign status' }, { status: 400 });
        }
        doc.status = body.status;
      }
      if (body.budget !== undefined && body.budget !== '') doc.budget = Math.max(0, Number(body.budget) || 0);
      if (body.spent !== undefined && body.spent !== '') doc.spent = Math.max(0, Number(body.spent) || 0);
      if (body.conversions !== undefined && body.conversions !== '') {
        doc.conversions = Math.max(0, parseInt(body.conversions, 10) || 0);
      }
      if (body.scheduled_at !== undefined) {
        if (!body.scheduled_at) {
          doc.scheduled_at = null;
        } else {
          const dt = new Date(body.scheduled_at);
          if (Number.isNaN(dt.getTime())) {
            return NextResponse.json({ success: false, error: 'Invalid scheduled_at date' }, { status: 400 });
          }
          doc.scheduled_at = dt;
        }
      }
    }

    await doc.save();

    try {
      revalidatePath('/admin/campaigns');
    } catch {}

    const serialized = serializeCampaign(doc);

    await logActivity({
      action: 'CAMPAIGN_UPDATE',
      category: 'marketing',
      severity: 'info',
      targetType: 'campaign',
      targetId: serialized.id,
      description: `Updated campaign "${serialized.name}" (${beforeStatus} -> ${serialized.status})`,
      beforeData: { status: beforeStatus },
      afterData: { status: serialized.status, channel: serialized.channel, budget: serialized.budget },
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, campaign: serialized });
  } catch (error) {
    console.error('[Admin Campaigns PATCH] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update campaign' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR]);
    if (!auth.authorized) {
      return NextResponse.json(
        { error: auth.error || 'Unauthorized' },
        { status: auth.error === 'No token found' ? 401 : 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    let id = searchParams.get('id');
    if (!id) {
      const body = await request.json().catch(() => null);
      id = body?.id;
    }

    if (!id || !OBJECT_ID_RE.test(String(id))) {
      return NextResponse.json({ success: false, error: 'Valid campaign id is required' }, { status: 400 });
    }

    await connectMongo();
    const deleted = await Campaign.findByIdAndDelete(id).lean();
    if (!deleted) {
      return NextResponse.json({ success: false, error: 'Campaign not found' }, { status: 404 });
    }

    try {
      revalidatePath('/admin/campaigns');
    } catch {}

    await logActivity({
      action: 'CAMPAIGN_DELETE',
      category: 'marketing',
      severity: 'warning',
      targetType: 'campaign',
      targetId: String(deleted._id),
      description: `Deleted campaign "${deleted.name}"`,
      beforeData: { name: deleted.name, channel: deleted.channel, status: deleted.status },
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, deletedId: String(deleted._id) });
  } catch (error) {
    console.error('[Admin Campaigns DELETE] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete campaign' }, { status: 500 });
  }
}
