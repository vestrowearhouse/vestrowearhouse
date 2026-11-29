import { NextResponse } from 'next/server';
import { verifyAdminToken, signToken } from '@/lib/secureJwt';
import { getSupabaseAdmin } from '@/lib/supabase';
import { logActivity } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const SESSION_WINDOW_SECONDS = 10 * 60; // Matches admin UI 10-minute session window

export async function POST(request) {
  try {
    const decoded = await verifyAdminToken(request);
    if (!decoded || !decoded.id) {
      return NextResponse.json(
        { success: false, error: 'Session invalid or expired. Please sign in again.' },
        { status: 401 }
      );
    }

    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return NextResponse.json(
        { success: false, error: 'Database unavailable to verify admin status' },
        { status: 500 }
      );
    }

    const { data: admin, error } = await supabase
      .from('admins')
      .select('id, name, email, status')
      .eq('id', decoded.id)
      .maybeSingle();

    if (error || !admin || admin.status !== 'active') {
      return NextResponse.json(
        { success: false, error: 'Admin account is no longer active or authorized.' },
        { status: 401 }
      );
    }

    const freshToken = await signToken(
      {
        id: admin.id,
        username: admin.name,
        email: admin.email,
        role: decoded.role || 'admin',
        ...(decoded.adminRole ? { adminRole: decoded.adminRole } : {}),
      },
      '8h'
    );

    const expiresAt = Date.now() + SESSION_WINDOW_SECONDS * 1000;

    await logActivity({
      action: 'ADMIN_SESSION_EXTEND',
      category: 'auth',
      severity: 'info',
      status: 'success',
      actorId: String(admin.id),
      actorName: admin.name || admin.email,
      actorRole: decoded.role || 'admin',
      targetType: 'admin_session',
      targetId: String(admin.id),
      description: `Admin "${admin.name || admin.email}" extended active session`,
      req: request,
    }).catch(() => {});

    const response = NextResponse.json({
      success: true,
      expiresAt,
      windowSeconds: SESSION_WINDOW_SECONDS,
    });

    response.cookies.set('adminToken', freshToken, {
      httpOnly: true,
      maxAge: 60 * 60 * 8,
      path: '/',
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    });

    return response;
  } catch (error) {
    console.error('[AdminExtend] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to extend admin session' },
      { status: 500 }
    );
  }
}
