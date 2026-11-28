import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import { logActivity } from '@/lib/logger';

export async function POST(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (admin) {
      await logActivity({
        action: 'ADMIN_LOGOUT',
        category: 'auth',
        severity: 'info',
        status: 'success',
        actorId: admin.id ? String(admin.id) : null,
        actorName: admin.username || admin.email || 'Admin',
        actorRole: admin.role || 'admin',
        targetType: 'admin',
        targetId: admin.id ? String(admin.id) : null,
        description: `Admin "${admin.username || admin.email || 'Admin'}" signed out`,
        req: request,
      }).catch(() => {});
    }

    const response = NextResponse.json(
      { message: 'Admin logout successful' },
      { status: 200 }
    );
    
    // Clear the admin token cookie
    response.cookies.set('adminToken', '', {
      httpOnly: true,
      maxAge: 0,
      path: '/',
    });
    
    return response;
  } catch (error) {
    console.error('Admin logout error:', error);
    return NextResponse.json(
      { error: 'Logout failed' },
      { status: 500 }
    );
  }
}
