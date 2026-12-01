import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { CustomerProfile } from '@/lib/models';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function classifyNotificationCategory(n) {
  const title = String(n.title || '').toLowerCase();
  const message = String(n.message || '').toLowerCase();
  if (n.type === 'event' || n.recipient_type === 'all' || n.recipient_type === 'all_users') {
    if (title.includes('order') || message.includes('ord-')) return 'order';
    return 'offer';
  }
  if (title.includes('offer') || title.includes('sale') || title.includes('coupon') || title.includes('drop') || title.includes('discount')) {
    return 'offer';
  }
  return 'order';
}

export async function GET(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Not authenticated' }, { status: 401 });
    }

    const userId = String(tokenData.id);
    if (!UUID_RE.test(userId)) {
      return NextResponse.json({ success: false, error: 'Invalid session user' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    await connectMongo();

    const [{ data: rawNotifs, error }, profileDoc] = await Promise.all([
      supabase
        .from('notifications')
        .select('*')
        .or(`recipient_id.eq.${userId},recipient_type.eq.all,recipient_type.eq.all_users`)
        .order('created_at', { ascending: false }),
      CustomerProfile.findOne({ userId }).select('notificationPrefs readBroadcastIds').lean(),
    ]);

    if (error) throw error;

    const readBroadcastSet = new Set(Array.isArray(profileDoc?.readBroadcastIds) ? profileDoc.readBroadcastIds : []);

    const notifications = (rawNotifs || []).map((n) => {
      const isBroadcast = n.recipient_id !== userId;
      return {
        ...n,
        category: classifyNotificationCategory(n),
        is_read: isBroadcast ? Boolean(n.is_read || readBroadcastSet.has(String(n.id))) : Boolean(n.is_read),
      };
    });

    const preferences = {
      orderUpdates: profileDoc?.notificationPrefs?.orderUpdates ?? true,
      promotions: profileDoc?.notificationPrefs?.promotions ?? true,
      priceDrops: profileDoc?.notificationPrefs?.priceDrops ?? true,
      backInStock: profileDoc?.notificationPrefs?.backInStock ?? true,
    };

    return NextResponse.json(
      { success: true, notifications, preferences },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (error) {
    console.error('Error fetching user notifications:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch notifications' }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Not authenticated' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 });
    }

    const userId = String(tokenData.id);
    const supabase = getSupabaseAdmin();

    // Update notification preferences
    if (body.preferences && typeof body.preferences === 'object') {
      const nextPrefs = {
        orderUpdates: Boolean(body.preferences.orderUpdates),
        promotions: Boolean(body.preferences.promotions),
        priceDrops: Boolean(body.preferences.priceDrops),
        backInStock: Boolean(body.preferences.backInStock),
      };
      await connectMongo();
      await CustomerProfile.findOneAndUpdate(
        { userId },
        { $set: { notificationPrefs: nextPrefs } },
        { upsert: true, new: true }
      );
      return NextResponse.json({ success: true, preferences: nextPrefs });
    }

    // Mark all personal + broadcast notifications read for this customer
    if (body.markAllRead === true) {
      const [{ error: markAllErr }, { data: broadcasts }] = await Promise.all([
        supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('recipient_id', userId)
          .eq('is_read', false),
        supabase
          .from('notifications')
          .select('id')
          .in('recipient_type', ['all', 'all_users']),
      ]);

      if (markAllErr) throw markAllErr;

      const broadcastIds = (broadcasts || []).map((b) => String(b.id));
      if (broadcastIds.length > 0) {
        await connectMongo();
        await CustomerProfile.findOneAndUpdate(
          { userId },
          { $addToSet: { readBroadcastIds: { $each: broadcastIds } } },
          { upsert: true }
        );
      }

      return NextResponse.json({ success: true });
    }

    const { notification_id } = body;
    if (!notification_id || !UUID_RE.test(String(notification_id))) {
      return NextResponse.json({ success: false, error: 'Valid notification_id is required' }, { status: 400 });
    }

    const { data: notification, error: fetchError } = await supabase
      .from('notifications')
      .select('id, recipient_id, recipient_type')
      .eq('id', notification_id)
      .maybeSingle();

    if (fetchError || !notification) {
      return NextResponse.json({ success: false, error: 'Notification not found' }, { status: 404 });
    }

    const canAccess =
      notification.recipient_id === userId ||
      notification.recipient_type === 'all' ||
      notification.recipient_type === 'all_users';

    if (!canAccess) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    if (notification.recipient_id === userId) {
      const { error: updateError } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', notification_id)
        .eq('recipient_id', userId);

      if (updateError) throw updateError;
    } else {
      await connectMongo();
      await CustomerProfile.findOneAndUpdate(
        { userId },
        { $addToSet: { readBroadcastIds: String(notification_id) } },
        { upsert: true }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error updating notification:', error);
    return NextResponse.json({ success: false, error: 'Failed to update notification' }, { status: 500 });
  }
}
