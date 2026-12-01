import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken, signToken } from '@/lib/secureJwt';
import { sendEmail } from '@/lib/email';
import connectMongo from '@/lib/mongodb';
import { CustomerProfile } from '@/lib/models';
import { logActivity } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;
const OTP_RE = /^\d{6}$/;

function hashOtp(otp) {
  return crypto.createHash('sha256').update(String(otp)).digest('hex');
}

// POST /api/auth/email-change — Verified 2-step email change with re-authentication
export async function POST(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized. Please log in again.' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 });
    }

    const action = body.action === 'confirm' ? 'confirm' : 'request';
    const userId = String(tokenData.id);
    const supabase = getSupabaseAdmin();

    const { data: user, error: userErr } = await supabase
      .from('users')
      .select('id, name, email, password, role')
      .eq('id', userId)
      .maybeSingle();

    if (userErr || !user) {
      return NextResponse.json({ success: false, error: 'User account not found.' }, { status: 404 });
    }

    await connectMongo();

    if (action === 'request') {
      const newEmail = String(body.newEmail || '').trim().toLowerCase();
      if (!EMAIL_RE.test(newEmail)) {
        return NextResponse.json({ success: false, error: 'Please enter a valid new email address.' }, { status: 400 });
      }
      if (newEmail === String(user.email || '').toLowerCase()) {
        return NextResponse.json({ success: false, error: 'New email must be different from your current email.' }, { status: 400 });
      }

      // Re-authentication check
      const hasBcryptPwd = Boolean(user.password && /^\$2[aby]\$/.test(user.password));
      if (hasBcryptPwd) {
        if (!body.currentPassword) {
          return NextResponse.json({ success: false, error: 'Enter your current password to verify identity.' }, { status: 400 });
        }
        const match = await bcrypt.compare(String(body.currentPassword), user.password);
        if (!match) {
          return NextResponse.json({ success: false, error: 'Current password is incorrect.' }, { status: 400 });
        }
      } else {
        if (String(body.confirmPhrase || '').trim().toUpperCase() !== 'CONFIRM') {
          return NextResponse.json(
            { success: false, error: 'Type CONFIRM to authorize email verification for your social account.' },
            { status: 400 }
          );
        }
      }

      // Check availability across users and admins
      const [{ data: existingUser }, { data: existingAdmin }] = await Promise.all([
        supabase.from('users').select('id').eq('email', newEmail).maybeSingle(),
        supabase.from('admins').select('id').eq('email', newEmail).maybeSingle(),
      ]);

      if (existingUser || existingAdmin) {
        return NextResponse.json({ success: false, error: 'This email address is already associated with another account.' }, { status: 409 });
      }

      const otp = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

      await CustomerProfile.findOneAndUpdate(
        { userId },
        {
          $set: {
            pendingEmailChange: {
              newEmail,
              otpHash: hashOtp(otp),
              expiresAt,
            },
          },
        },
        { upsert: true }
      );

      const html = `
        <div style="font-family: 'Helvetica Neue', Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e5e5e5; border-radius: 12px; overflow: hidden; background: #ffffff;">
          <div style="background: #000000; padding: 28px 24px; text-align: center;">
            <h1 style="color: #ffffff; margin: 0; font-size: 20px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase;">Vestro Wear House</h1>
            <p style="color: #a3a3a3; margin: 6px 0 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em;">Email Verification Code</p>
          </div>
          <div style="padding: 28px 24px; color: #171717;">
            <p style="font-size: 14px;">Hello <strong>${user.name || 'Customer'}</strong>,</p>
            <p style="font-size: 14px; color: #525252; line-height: 1.6;">Enter this 6-digit code to verify your new email address (<strong>${newEmail}</strong>):</p>
            <div style="background: #fafafa; border: 1px dashed #d4d4d4; border-radius: 8px; padding: 18px; text-align: center; margin: 20px 0;">
              <span style="font-size: 30px; font-weight: 800; letter-spacing: 8px; font-family: monospace; color: #000000;">${otp}</span>
              <p style="font-size: 11px; color: #737373; margin: 8px 0 0;">Valid for 10 minutes</p>
            </div>
            <p style="font-size: 12px; color: #737373;">If you did not request this email change, ignore this email.</p>
          </div>
        </div>
      `;

      await sendEmail(newEmail, `Verify Your New Email: ${otp} - Vestro Wear House`, html);

      return NextResponse.json({
        success: true,
        message: `A 6-digit verification code has been sent to ${newEmail}.`,
      });
    }

    // action === 'confirm'
    const otp = String(body.otp || '').trim();
    if (!OTP_RE.test(otp)) {
      return NextResponse.json({ success: false, error: 'Please enter the 6-digit verification code.' }, { status: 400 });
    }

    const prof = await CustomerProfile.findOne({ userId });
    const pending = prof?.pendingEmailChange;
    if (!pending?.newEmail || !pending?.otpHash || !pending?.expiresAt) {
      return NextResponse.json({ success: false, error: 'No pending email change request found. Start a new request.' }, { status: 400 });
    }
    if (new Date(pending.expiresAt).getTime() < Date.now()) {
      return NextResponse.json({ success: false, error: 'Verification code expired. Please request a new code.' }, { status: 400 });
    }
    if (pending.otpHash !== hashOtp(otp)) {
      return NextResponse.json({ success: false, error: 'Invalid verification code. Please check and try again.' }, { status: 400 });
    }

    const { data: conflict } = await supabase
      .from('users')
      .select('id')
      .eq('email', pending.newEmail)
      .neq('id', userId)
      .maybeSingle();

    if (conflict) {
      return NextResponse.json({ success: false, error: 'This email address is no longer available.' }, { status: 409 });
    }

    const { error: updateErr } = await supabase
      .from('users')
      .update({ email: pending.newEmail, updated_at: new Date().toISOString() })
      .eq('id', userId);

    if (updateErr) throw updateErr;

    prof.pendingEmailChange = { newEmail: '', otpHash: '', expiresAt: null };
    await prof.save();

    await logActivity({
      action: 'EMAIL_CHANGED',
      category: 'auth',
      targetType: 'user',
      targetId: userId,
      actorId: userId,
      actorRole: 'customer',
      description: 'Customer completed verified email change',
      req: request,
    }).catch(() => {});

    const freshToken = await signToken(
      { id: user.id, email: pending.newEmail, role: user.role || 'customer' },
      process.env.JWT_EXPIRE || '7d'
    );

    const response = NextResponse.json({
      success: true,
      email: pending.newEmail,
      message: 'Your account email has been updated successfully.',
    });

    response.cookies.set('token', freshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error) {
    console.error('[EmailChange] error:', error);
    return NextResponse.json({ success: false, error: 'Failed to process email change.' }, { status: 500 });
  }
}
