import { NextResponse } from 'next/server';
import { UAParser } from 'ua-parser-js';
import { verifyUserToken } from '@/lib/secureJwt';
import { getSupabaseAdmin } from '@/lib/supabase';
import connectMongo from '@/lib/mongodb';
import { ActivityLog, CustomerProfile } from '@/lib/models';
import { logActivity } from '@/lib/logger';

export const dynamic = 'force-dynamic';

function maskIpAddress(ip) {
  if (!ip || ip === 'unknown') return 'Unavailable';
  const clean = String(ip).trim();
  if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
  }
  if (clean.includes(':')) {
    return `${clean.split(':').slice(0, 3).join(':')}:*`;
  }
  return 'Recorded';
}

function summarizeUserAgent(uaString) {
  if (!uaString) return 'Web Browser';
  try {
    const parsed = new UAParser(uaString).getResult();
    const browser = parsed.browser?.name || 'Browser';
    const os = parsed.os?.name || '';
    const device = parsed.device?.type === 'mobile' ? 'Mobile' : parsed.device?.type === 'tablet' ? 'Tablet' : 'Desktop';
    return [browser, os, device].filter(Boolean).join(' · ');
  } catch (_) {
    return 'Web Browser';
  }
}

// GET /api/auth/sessions — Recent login activity & session revocation info for authenticated user
export async function GET(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const userId = String(tokenData.id);
    const supabase = getSupabaseAdmin();
    await connectMongo();

    const [{ data: user }, logs, prof] = await Promise.all([
      supabase.from('users').select('id, last_login, created_at').eq('id', userId).maybeSingle(),
      ActivityLog.find({
        actor_id: userId,
        action: { $in: ['USER_LOGIN', 'ADMIN_LOGIN', 'GOOGLE_LOGIN', 'GOOGLE_REGISTER', 'LOGOUT_ALL_DEVICES'] },
      })
        .sort({ createdAt: -1 })
        .limit(12)
        .select('action status description ip_address user_agent createdAt')
        .lean(),
      CustomerProfile.findOne({ userId }).select('tokenInvalidBefore').lean(),
    ]);

    const activity = (logs || []).map((entry) => ({
      id: String(entry._id),
      action: entry.action,
      status: entry.status || 'success',
      device: summarizeUserAgent(entry.user_agent),
      ip: maskIpAddress(entry.ip_address),
      timestamp: entry.createdAt ? new Date(entry.createdAt).toISOString() : null,
      method:
        entry.action === 'GOOGLE_LOGIN' || entry.action === 'GOOGLE_REGISTER'
          ? 'Google Sign-In'
          : entry.action === 'LOGOUT_ALL_DEVICES'
          ? 'Global Sign-Out'
          : 'Email / Password',
    }));

    return NextResponse.json(
      {
        success: true,
        lastLogin: user?.last_login || null,
        tokenInvalidBefore: prof?.tokenInvalidBefore || 0,
        activity,
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (error) {
    console.error('[Auth/Sessions] GET error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load login activity' }, { status: 500 });
  }
}

// POST /api/auth/sessions — "Log out from all devices"
export async function POST(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const userId = String(tokenData.id);
    await connectMongo();

    const revokeAt = Math.floor(Date.now() / 1000) + 1;
    await CustomerProfile.findOneAndUpdate(
      { userId },
      { $set: { tokenInvalidBefore: revokeAt } },
      { upsert: true }
    );

    await logActivity({
      action: 'LOGOUT_ALL_DEVICES',
      category: 'auth',
      targetType: 'user',
      targetId: userId,
      actorId: userId,
      actorRole: 'customer',
      description: 'Customer logged out from all devices',
      req: request,
    }).catch(() => {});

    const response = NextResponse.json({
      success: true,
      message: 'All active sessions have been signed out.',
    });

    response.cookies.set('token', '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
    response.cookies.set('adminToken', '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });

    return response;
  } catch (error) {
    console.error('[Auth/Sessions] POST error:', error);
    return NextResponse.json({ success: false, error: 'Failed to revoke sessions' }, { status: 500 });
  }
}
