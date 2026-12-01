import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import bcrypt from 'bcryptjs';
import { sendResetSuccessEmail } from '@/lib/email';
import { logActivity } from '@/lib/logger';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ error: 'Unauthorized. Please log in again.' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const { currentPassword, newPassword, confirmPassword, mode } = body;

    if (!newPassword || !confirmPassword) {
      return NextResponse.json({ error: 'New password and confirmation are required.' }, { status: 400 });
    }

    if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 128) {
      return NextResponse.json({ error: 'New password must be between 6 and 128 characters long.' }, { status: 400 });
    }

    if (newPassword !== confirmPassword) {
      return NextResponse.json({ error: 'New password and confirmation do not match.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: user, error: userError } = await supabase
      .from('users')
      .select('id, name, email, password')
      .eq('id', tokenData.id)
      .maybeSingle();

    if (userError || !user) {
      return NextResponse.json({ error: 'User account not found.' }, { status: 404 });
    }

    const isPasswordHashed = Boolean(
      user.password &&
        (user.password.startsWith('$2a$') || user.password.startsWith('$2b$') || user.password.startsWith('$2y$'))
    );

    if (isPasswordHashed) {
      // Standard password account: must verify current password
      if (!currentPassword) {
        return NextResponse.json({ error: 'Current password is required.' }, { status: 400 });
      }
      if (currentPassword === newPassword) {
        return NextResponse.json({ error: 'New password must be different from current password.' }, { status: 400 });
      }
      const isMatch = await bcrypt.compare(currentPassword, user.password);
      if (!isMatch) {
        return NextResponse.json({ error: 'Current password is incorrect. Please check and try again.' }, { status: 400 });
      }
    } else if (mode !== 'set') {
      return NextResponse.json(
        { error: 'This account signs in with Google. Use Set Password to add email password sign-in.' },
        { status: 400 }
      );
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    const { error: updateError } = await supabase
      .from('users')
      .update({
        password: hashedPassword,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id);

    if (updateError) {
      console.error('[ChangePassword] Update error:', updateError);
      return NextResponse.json({ error: 'Failed to update password. Please try again later.' }, { status: 500 });
    }

    await logActivity({
      action: isPasswordHashed ? 'PASSWORD_CHANGED' : 'SOCIAL_PASSWORD_SET',
      category: 'auth',
      targetType: 'user',
      targetId: String(user.id),
      actorId: String(user.id),
      actorRole: 'customer',
      description: isPasswordHashed ? 'Customer changed account password' : 'Social login user added password sign-in',
      req: request,
    }).catch(() => {});

    try {
      if (user.email) {
        await sendResetSuccessEmail(user.email, user.name);
      }
    } catch (emailErr) {
      console.warn('[ChangePassword] Notification email failed:', emailErr.message);
    }

    return NextResponse.json({
      success: true,
      hasPassword: true,
      message: isPasswordHashed
        ? 'Password updated successfully.'
        : 'Password set! You can now sign in with either Google or your email & password.',
    });
  } catch (error) {
    console.error('[ChangePassword] Error:', error);
    return NextResponse.json({ error: 'An unexpected server error occurred.' }, { status: 500 });
  }
}
