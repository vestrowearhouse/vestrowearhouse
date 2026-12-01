import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { CustomerProfile, SupportTicket } from '@/lib/models';
import { logActivity } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const ACTIVE_ORDER_STATUSES = ['pending', 'confirmed', 'processing', 'shipped'];

function hashOtp(otp) {
  return crypto.createHash('sha256').update(String(otp)).digest('hex');
}

export async function POST(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ error: 'Unauthorized. Please log in again.' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const otp = body?.otp;

    if (!otp || typeof otp !== 'string' || !/^\d{6}$/.test(otp.trim())) {
      return NextResponse.json({ error: 'Please enter the valid 6-digit verification code.' }, { status: 400 });
    }

    const userId = String(tokenData.id);
    const supabase = getSupabaseAdmin();

    const [{ data: user, error: userError }, { data: activeOrders, error: ordersErr }] = await Promise.all([
      supabase.from('users').select('id, email').eq('id', userId).maybeSingle(),
      supabase
        .from('orders')
        .select('id, order_number, status')
        .eq('user_id', userId)
        .in('status', ACTIVE_ORDER_STATUSES),
    ]);

    if (userError) {
      console.error('[DeleteAccount] Lookup error:', userError);
      return NextResponse.json(
        { error: 'Unable to verify your account right now.' },
        { status: 500 }
      );
    }

    if (!user) {
      return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
    }

    if (ordersErr) {
      return NextResponse.json({ error: 'Unable to check active orders.' }, { status: 500 });
    }

    if (Array.isArray(activeOrders) && activeOrders.length > 0) {
      return NextResponse.json(
        {
          error: `Account deletion is blocked while ${activeOrders.length} active order(s) remain in progress.`,
        },
        { status: 409 }
      );
    }

    await connectMongo();
    const prof = await CustomerProfile.findOne({ userId });
    const stored = prof?.deleteOtp;

    if (!stored?.codeHash || !stored?.expiresAt) {
      return NextResponse.json({ error: 'Please request a verification code first.' }, { status: 400 });
    }
    if (new Date(stored.expiresAt).getTime() < Date.now()) {
      return NextResponse.json({ error: 'Verification code has expired. Please request a new code.' }, { status: 400 });
    }
    if (stored.codeHash !== hashOtp(otp.trim())) {
      return NextResponse.json({ error: 'Invalid verification code. Please check and try again.' }, { status: 400 });
    }

    // Retain historical completed/cancelled order records while scrubbing customer PII
    const { data: historicalOrders } = await supabase
      .from('orders')
      .select('id, shipping_address')
      .eq('user_id', userId);

    for (const ord of historicalOrders || []) {
      const addr = ord.shipping_address && typeof ord.shipping_address === 'object' ? ord.shipping_address : {};
      await supabase
        .from('orders')
        .update({
          user_id: null,
          shipping_address: {
            ...addr,
            fullName: 'Deleted Customer',
            recipientName: 'Deleted Customer',
            email: 'redacted@deleted.local',
            phone: 'Redacted',
            address: 'Redacted',
            street: 'Redacted',
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', ord.id);
    }

    // Clean personal cart & personal notifications
    await Promise.all([
      supabase.from('carts').delete().eq('session_id', `user_${userId}`),
      supabase.from('notifications').delete().eq('recipient_id', userId),
      SupportTicket.updateMany(
        { userId },
        { $set: { userName: 'Deleted Customer', userEmail: '' } }
      ),
      CustomerProfile.deleteOne({ userId }),
    ]);

    // Remove the user login row from users
    const { error: deleteError } = await supabase
      .from('users')
      .delete()
      .eq('id', user.id);

    if (deleteError) {
      console.error('[DeleteAccount] Delete error:', deleteError);
      return NextResponse.json({ error: 'Failed to delete account. Please try again later.' }, { status: 500 });
    }

    await logActivity({
      action: 'ACCOUNT_DELETED',
      category: 'auth',
      targetType: 'user',
      targetId: userId,
      actorId: userId,
      actorRole: 'customer',
      description: 'Customer deleted account (historical orders anonymized and retained)',
      req: request,
    }).catch(() => {});

    const response = NextResponse.json({
      success: true,
      message: 'Your account has been permanently deleted.',
    });

    response.cookies.set('token', '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });

    return response;
  } catch (error) {
    console.error('[DeleteAccount] Error:', error);
    return NextResponse.json({ error: 'An unexpected error occurred while deleting your account.' }, { status: 500 });
  }
}
