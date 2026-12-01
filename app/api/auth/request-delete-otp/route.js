import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import { sendEmail } from '@/lib/email';
import connectMongo from '@/lib/mongodb';
import { CustomerProfile } from '@/lib/models';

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
    const userId = String(tokenData.id);
    const supabase = getSupabaseAdmin();

    const [{ data: user, error: userError }, { data: activeOrders, error: ordersErr }] = await Promise.all([
      supabase.from('users').select('id, name, email, password').eq('id', userId).maybeSingle(),
      supabase
        .from('orders')
        .select('id, order_number, status')
        .eq('user_id', userId)
        .in('status', ACTIVE_ORDER_STATUSES),
    ]);

    if (userError || !user) {
      return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
    }
    if (ordersErr) {
      console.error('[DeleteAccount] Active order check error:', ordersErr);
      return NextResponse.json({ error: 'Unable to verify active orders right now.' }, { status: 500 });
    }

    if (Array.isArray(activeOrders) && activeOrders.length > 0) {
      return NextResponse.json(
        {
          error: `You currently have ${activeOrders.length} active order(s) (${activeOrders
            .map((o) => o.order_number)
            .slice(0, 3)
            .join(', ')}). Accounts can only be deleted once active orders are delivered or cancelled.`,
        },
        { status: 409 }
      );
    }

    // Re-authentication check
    const hasBcryptPwd = Boolean(user.password && /^\$2[aby]\$/.test(user.password));
    if (hasBcryptPwd) {
      if (!body?.currentPassword) {
        return NextResponse.json(
          { error: 'Please enter your current password to confirm account deletion.' },
          { status: 400 }
        );
      }
      const match = await bcrypt.compare(String(body.currentPassword), user.password);
      if (!match) {
        return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 400 });
      }
    } else {
      if (String(body?.confirmPhrase || '').trim().toUpperCase() !== 'DELETE MY ACCOUNT') {
        return NextResponse.json(
          { error: 'Please type DELETE MY ACCOUNT to verify deletion for your social login account.' },
          { status: 400 }
        );
      }
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await connectMongo();
    await CustomerProfile.findOneAndUpdate(
      { userId },
      {
        $set: {
          deleteOtp: {
            codeHash: hashOtp(otp),
            expiresAt,
          },
        },
      },
      { upsert: true }
    );

    const html = `
      <div style="font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; max-width: 580px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e5e5e5;">
        <div style="background: #000000; padding: 32px 24px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 22px; font-weight: 800; letter-spacing: 0.15em; text-transform: uppercase;">Vestro Wear House</h1>
          <p style="color: #a3a3a3; margin: 6px 0 0 0; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase;">Account Deletion Confirmation</p>
        </div>
        <div style="padding: 32px 24px;">
          <h2 style="color: #171717; font-size: 18px; font-weight: 700; margin-top: 0;">Confirm Account Deletion</h2>
          <p style="color: #525252; font-size: 14px; line-height: 1.6;">Hello <strong>${user.name || 'Customer'}</strong>,</p>
          <p style="color: #525252; font-size: 14px; line-height: 1.6;">Enter this 6-digit verification code to permanently delete your Vestro Wear House account. Past invoice records required for accounting will be retained with your personal details anonymized.</p>
          <div style="background-color: #fafafa; border: 1px dashed #d4d4d4; border-radius: 8px; padding: 20px; text-align: center; margin: 24px 0;">
            <span style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #dc2626; font-family: monospace;">${otp}</span>
            <p style="color: #737373; font-size: 12px; margin: 8px 0 0 0;">Valid for 10 minutes only</p>
          </div>
          <p style="color: #737373; font-size: 13px; line-height: 1.5;">If you did not request this, change your password immediately or contact support.</p>
        </div>
      </div>
    `;

    await sendEmail(user.email, `Account Deletion Code: ${otp} - Vestro Wear House`, html);

    return NextResponse.json({
      success: true,
      message: `A 6-digit confirmation code has been sent to ${user.email}.`,
    });
  } catch (error) {
    console.error('[DeleteAccount] OTP send error:', error);
    return NextResponse.json(
      { error: 'Failed to send verification code. Please try again.' },
      { status: 500 }
    );
  }
}
