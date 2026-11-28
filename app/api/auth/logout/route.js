import { NextResponse } from 'next/server';
import { verifyAdminToken, verifyUserToken } from '@/lib/secureJwt';
import { logActivity, maskEmail } from '@/lib/logger';

// Force dynamic rendering
export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const admin = await verifyAdminToken(request);
    const user = !admin ? await verifyUserToken(request) : null;

    if (admin) {
      await logActivity({
        action: 'ADMIN_LOGOUT',
        category: 'auth',
        targetType: 'admin',
        targetId: admin.id ? String(admin.id) : null,
        actorId: admin.id ? String(admin.id) : null,
        actorName: admin.username || admin.email || 'Admin',
        actorRole: admin.role || 'admin',
        description: `Admin "${admin.username || admin.email || 'Admin'}" logged out`,
        req: request,
      }).catch(() => {});
    } else if (user) {
      await logActivity({
        action: 'USER_LOGOUT',
        category: 'auth',
        targetType: 'customer',
        targetId: user.id ? String(user.id) : null,
        actorId: user.id ? String(user.id) : null,
        actorName: user.email ? maskEmail(user.email) : `User #${String(user.id || '').slice(0, 8)}`,
        actorRole: user.role || 'customer',
        description: 'Customer logged out',
        req: request,
      }).catch(() => {});
    }

    const response = NextResponse.json(
      { message: 'Logout successful', success: true },
      { status: 200 }
    );
    
    // Clear token cookie - make sure it's completely deleted
    response.cookies.set('token', '', {
      httpOnly: true,
      maxAge: 0,  // Immediately expire
      path: '/',
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production'
    });

    // Also clear adminToken if exists
    response.cookies.set('adminToken', '', {
      httpOnly: true,
      maxAge: 0,  // Immediately expire
      path: '/',
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production'
    });
    
    return response;
  } catch (error) {
    console.error('[Logout] Error:', error);
    return NextResponse.json(
      { message: 'Logout error', error: 'Internal server error' },
      { status: 500 }
    );
  }
}
