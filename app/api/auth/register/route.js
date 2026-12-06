import { NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { getSupabaseAdmin, supabase as fallbackSupabase } from '@/lib/supabase';
import { validate, registerSchema } from '@/lib/validation';
import { extractReferralCookieFromRequest, normalizeReferralCode, recordReferralSignup, REFERRAL_COOKIE_NAME } from '@/lib/referral';

function getSupabaseClient() {
  const admin = getSupabaseAdmin();
  if (admin) return admin;
  return fallbackSupabase;
}

function getJwtSecret() {
  return process.env.JWT_SECRET || '67ece564ef6430be1fe35a05e49d050a0978d05f26db5240c5ef328f69c99811';
}

export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'সঠিক ফরম্যাটে তথ্য প্রদান করুন' }, { status: 400 });
    }

    const { success, data, error: validationError } = validate(registerSchema, body);
    if (!success) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const { name, email, password, phone } = data;
    const supabase = getSupabaseClient();

    if (!supabase) {
      console.error('[Register] Supabase client is null');
      return NextResponse.json(
        { error: 'সার্ভার কনফিগারেশনে সমস্যা হয়েছে। অনুগ্রহ করে পরে আবার চেষ্টা করুন।' },
        { status: 500 }
      );
    }

    // 1. Check if email already registered
    const { data: existingUser, error: lookupError } = await supabase
      .from('users')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    if (lookupError) {
      console.error('[Register] Email lookup error:', lookupError);
      return NextResponse.json(
        { error: 'সার্ভারে সমস্যা হয়েছে। অনুগ্রহ করে পরে আবার চেষ্টা করুন।' },
        { status: 500 }
      );
    }

    if (existingUser) {
      return NextResponse.json(
        { error: 'এই ইমেইল দিয়ে আগেই অ্যাকাউন্ট খোলা হয়েছে। অনুগ্রহ করে সাইন ইন করুন।' },
        { status: 400 }
      );
    }

    // 2. Hash password (10 rounds — fast on serverless, still secure)
    const hashedPassword = await bcrypt.hash(password, 10);

    // 3. Create user in Supabase
    const { data: rawUser, error: insertError } = await supabase
      .from('users')
      .insert([
        {
          name,
          email,
          password: hashedPassword,
          phone: phone || null,
          status: 'active',
          role: 'customer',
        },
      ])
      .select()
      .single();

    if (insertError) {
      console.error('[Register] Supabase insert error:', insertError);
      if (insertError.code === '23505') {
        return NextResponse.json(
          { error: 'ফোন নম্বর বা ইমেইল ইতিমধ্যে ব্যবহার করা হয়েছে' },
          { status: 400 }
        );
      }
      return NextResponse.json(
        { error: insertError.message || 'অ্যাকাউন্ট তৈরি করতে সমস্যা হয়েছে। অনুগ্রহ করে পরে আবার চেষ্টা করুন।' },
        { status: 500 }
      );
    }

    if (!rawUser) {
      console.error('[Register] Insert succeeded but no user data returned');
      return NextResponse.json(
        { error: 'অ্যাকাউন্ট তৈরি হয়েছে কিন্তু তথ্য পাওয়া যায়নি। অনুগ্রহ করে লগইন করুন।' },
        { status: 500 }
      );
    }

    // 4. Record referral signup if registered via a valid referral link/code
    const incomingReferralCode = normalizeReferralCode(
      body?.referralCode || extractReferralCookieFromRequest(request)
    );
    if (incomingReferralCode) {
      await recordReferralSignup({
        newUserId: rawUser.id,
        newUserName: rawUser.name,
        newUserEmail: rawUser.email,
        referralCode: incomingReferralCode,
        signupMethod: 'email',
      });
    }

    // 5. Issue JWT for session
    const jwtSecret = getJwtSecret();
    const token = jwt.sign(
      { id: rawUser.id, email: rawUser.email, role: rawUser.role },
      jwtSecret,
      { expiresIn: '7d' }
    );

    // 5. Send welcome email (fire-and-forget — do NOT await)
    import('@/lib/authUtils')
      .then(({ sendWelcomeEmail }) => sendWelcomeEmail(email, name))
      .catch((emailError) => {
        console.warn('[Register] Welcome email notice:', emailError?.message || emailError);
      });

    const response = NextResponse.json(
      {
        message: 'আপনার অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে!',
        user: {
          id: rawUser.id,
          _id: rawUser.id,
          name: rawUser.name,
          email: rawUser.email,
          phone: rawUser.phone,
          avatar: rawUser.avatar,
          role: rawUser.role,
          status: rawUser.status,
          emailVerified: true,
          address: rawUser.address,
          createdAt: rawUser.created_at,
        },
        token,
      },
      { status: 201 }
    );

    response.cookies.set('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 7,
      path: '/',
    });

    if (incomingReferralCode) {
      response.cookies.set(REFERRAL_COOKIE_NAME, '', { maxAge: 0, path: '/' });
    }

    return response;
  } catch (error) {
    console.error('[Register] Unexpected error:', error);
    return NextResponse.json(
      { error: 'সার্ভারে একটি সমস্যা হয়েছে। অনুগ্রহ করে পরে আবার চেষ্টা করুন।' },
      { status: 500 }
    );
  }
}
