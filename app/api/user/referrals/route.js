import { NextResponse } from 'next/server';
import { verifyUserToken } from '@/lib/secureJwt';
import { getSupabaseAdmin } from '@/lib/supabase';
import connectMongo from '@/lib/mongodb';
import { Referral } from '@/lib/models';
import { ensureUserReferralProfile } from '@/lib/referral';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const userId = String(tokenData.id);
    let userName = tokenData.name || '';

    if (!userName) {
      try {
        const supabase = getSupabaseAdmin();
        if (supabase) {
          const { data: user } = await supabase
            .from('users')
            .select('name')
            .eq('id', userId)
            .maybeSingle();
          if (user?.name) userName = user.name;
        }
      } catch (_) {}
    }

    await connectMongo();
    const [{ referralCode, referralCount, referredByCode }, referralDocs] = await Promise.all([
      ensureUserReferralProfile(userId, userName),
      Referral.find({ referrerUserId: userId })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
    ]);

    const referrals = (referralDocs || []).map((r) => ({
      id: String(r._id),
      name: r.referredName || 'Member',
      emailMasked: r.referredEmailMasked || '',
      signupMethod: r.signupMethod || 'email',
      status: r.status || 'joined',
      createdAt: r.createdAt || null,
    }));

    return NextResponse.json(
      {
        success: true,
        referralCode,
        referralCount: Math.max(Number(referralCount || 0), referrals.length),
        referredByCode,
        referrals,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
      }
    );
  } catch (error) {
    console.error('[UserReferrals] GET error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to load referral details' },
      { status: 500 }
    );
  }
}
