import { NextResponse } from 'next/server';
import { getJwtSecret } from '@/lib/secureJwt';
import { sendWelcomeEmail } from '@/lib/email';
import { getSupabaseAdmin } from '@/lib/supabase';
import crypto from 'crypto';
import { verifyFirebaseToken } from '@/lib/firebaseAdmin';
import { ensureCloudinaryImageUrl, CLOUDINARY_FOLDERS } from '@/lib/cloudinary';
import { logActivity, maskEmail } from '@/lib/logger';
import { extractReferralCookieFromRequest, normalizeReferralCode, recordReferralSignup, REFERRAL_COOKIE_NAME } from '@/lib/referral';
import jwt from 'jsonwebtoken';

export const dynamic = 'force-dynamic';

const getSupabaseClient = () => {
  return getSupabaseAdmin();
};

export async function POST(request) {
  try {
    const { idToken, uid, email, name, photoURL, referralCode: bodyReferralCode } = await request.json();
    
    // Validate email
    if (!email || !idToken) {
      return NextResponse.json(
        { 
          error: 'Email and idToken are required',
          code: 'INVALID_INPUT'
        }, 
        { status: 400 }
      );
    }

    // Firebase token verification (with fallback for missing credentials)
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseToken(idToken);
    } catch (tokenError) {
      console.error('[Google Login] Token verification error:', tokenError.message);
      // Return specific error message for debugging
      return NextResponse.json(
        { 
          error: `Token verification failed: ${tokenError.message}`,
          code: 'TOKEN_VERIFICATION_FAILED',
          details: process.env.NODE_ENV === 'development' ? tokenError.message : undefined
        },
        { status: 401 }
      );
    }

    // Validate token data
    if (!decodedToken) {
      return NextResponse.json(
        { 
          error: 'Failed to decode token',
          code: 'INVALID_TOKEN'
        }, 
        { status: 401 }
      );
    }

    // Get email from token (Firebase uses 'email' claim)
    const tokenEmail = decodedToken.email || decodedToken.preferred_username;
    
    if (!tokenEmail) {
      return NextResponse.json(
        { 
          error: 'Token does not contain email information',
          code: 'NO_EMAIL_IN_TOKEN'
        }, 
        { status: 401 }
      );
    }

    // Check that email matches (case-insensitive)
    if (tokenEmail.toLowerCase() !== email.toLowerCase()) {
      console.warn('[Google Login] Email mismatch:', { tokenEmail, loginEmail: email });
      return NextResponse.json(
        { 
          error: 'Token email does not match login email',
          code: 'EMAIL_MISMATCH'
        }, 
        { status: 401 }
      );
    }

    // Check if user exists
    const supabase = getSupabaseClient();
    const normalizedEmail = email.toLowerCase().trim();
    const { data: existingUser, error: lookupError } = await supabase
      .from('users')
      .select('id, name, email, phone, avatar, role, status, address, created_at, last_login')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (lookupError) throw lookupError;

    const normalizedAvatar = photoURL
      ? await ensureCloudinaryImageUrl(photoURL, {
          folder: CLOUDINARY_FOLDERS.AVATARS,
          mirrorExternal: true,
        }).catch(() => photoURL)
      : null;

    let user = existingUser;
    let isNewUser = false;

    if (!user) {
      // Create new user from Google data
      isNewUser = true;
      const insertData = {
        name: name || decodedToken.name || 'Google User',
        email: normalizedEmail,
        password: crypto.randomBytes(32).toString('hex'), // Dummy password for OAuth users
        avatar: normalizedAvatar || null,
        status: 'active',
        role: 'customer',
        last_login: new Date().toISOString()
      };

      const { data: newUser, error: insertError } = await supabase
        .from('users')
        .insert([insertData])
        .select('id, name, email, phone, avatar, role, status, address, created_at, last_login')
        .single();
      if (insertError) throw insertError;
      user = newUser;

      const incomingReferralCode = normalizeReferralCode(
        bodyReferralCode || extractReferralCookieFromRequest(request)
      );
      if (incomingReferralCode && user?.id) {
        await recordReferralSignup({
          newUserId: user.id,
          newUserName: user.name,
          newUserEmail: user.email,
          referralCode: incomingReferralCode,
          signupMethod: 'google',
        });
      }

      try {
        await sendWelcomeEmail(normalizedEmail, user.name);
      } catch (emailError) {
        console.error('Welcome email failed:', emailError);
      }
    } else {
      if (user.status && user.status !== 'active') {
        return NextResponse.json(
          { error: 'অ্যাকাউন্টটি স্থগিত বা নিষ্ক্রিয় করা হয়েছে।' },
          { status: 403 }
        );
      }

      const updateData = { last_login: new Date().toISOString(), updated_at: new Date().toISOString() };
      if (normalizedAvatar && !user.avatar) updateData.avatar = normalizedAvatar;

      const { data: updatedUser, error: updateError } = await supabase
        .from('users')
        .update(updateData)
        .eq('id', user.id)
        .select('id, name, email, phone, avatar, role, status, address, created_at, last_login')
        .single();
      if (updateError) throw updateError;
      user = updatedUser;
    }

    // Generate JWT token using the centralized secret
    const jwtSecret = new TextDecoder().decode(getJwtSecret());
    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role || 'customer' },
      jwtSecret,
      { expiresIn: process.env.JWT_EXPIRE || '7d' }
    );

    await logActivity({
      action: isNewUser ? 'GOOGLE_REGISTER' : 'GOOGLE_LOGIN',
      category: 'auth',
      severity: 'info',
      status: 'success',
      actorId: String(user.id),
      actorName: maskEmail(user.email),
      actorRole: user.role || 'customer',
      targetType: 'user',
      targetId: String(user.id),
      description: isNewUser ? 'New customer registered via Firebase Google Sign-In' : 'Customer signed in via Firebase Google Sign-In',
      req: request,
    }).catch(() => {});

    const response = NextResponse.json(
      {
        message: 'Login successful',
        user: {
          id: user.id,
          _id: user.id, // For frontend compatibility
          name: user.name,
          email: user.email,
          phone: user.phone,
          avatar: user.avatar,
          role: user.role,
          status: user.status,
          emailVerified: Boolean(decodedToken.email_verified),
          address: user.address,
          createdAt: user.created_at,
          lastLogin: user.last_login,
        },
        isNewUser,
        token
      },
      { status: 200 }
    );

    // Set cookie
    const isProduction = process.env.NODE_ENV === 'production';
    response.cookies.set('token', token, {
      httpOnly: true,
      maxAge: 60 * 60 * 24 * 7, // 7 days
      path: '/',
      sameSite: 'lax',
      secure: isProduction,
    });

    if (isNewUser) {
      response.cookies.set(REFERRAL_COOKIE_NAME, '', { maxAge: 0, path: '/' });
    }

    return response;
  } catch (error) {
    console.error('[Google Login] Unexpected error:', {
      message: 'An error occurred',
      code: error.code,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
    
    // Provide user-friendly error message
    let errorMessage = 'An error occurred during login. Please try again.';
    if (error?.message?.includes('Supabase')) {
      errorMessage = 'Database error. Please try again later.';
    }
    
    return NextResponse.json(
      { 
        error: errorMessage,
        code: 'INTERNAL_SERVER_ERROR',
        details: process.env.NODE_ENV === 'development' ? error.message : undefined
      },
      { status: 500 }
    );
  }
}