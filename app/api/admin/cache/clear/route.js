import { NextResponse } from 'next/server';
import { checkAdminAccess, ROLES } from '@/lib/auth';
import {
  checkPurgeCooldownAndRateLimit,
  executeCachePurge,
} from '@/lib/cacheManager';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const auth = await checkAdminAccess([ROLES.SUPER_ADMIN, ROLES.EDITOR]);
    if (!auth.authorized) {
      return NextResponse.json(
        { success: false, error: auth.error || 'Unauthorized' },
        { status: auth.error === 'No token found' ? 401 : 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawPath = String(body?.path || '/').trim() || '/';
    if (!rawPath.startsWith('/') || rawPath.startsWith('//')) {
      return NextResponse.json(
        { success: false, error: 'Path must be a valid relative route starting with /' },
        { status: 400 }
      );
    }

    const gate = await checkPurgeCooldownAndRateLimit('clear_path');
    if (!gate.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: gate.reason,
          retryAfter: gate.retryAfter,
          code: 'COOLDOWN_ACTIVE',
        },
        {
          status: 429,
          headers: { 'Retry-After': String(gate.retryAfter || 10) },
        }
      );
    }

    const scope = rawPath === '/' ? 'homepage' : 'path';
    const result = await executeCachePurge({
      action: 'clear_path',
      scope,
      target: rawPath,
      authUser: auth.user,
      request,
    });

    return NextResponse.json({
      success: true,
      message: `Cache cleared for path: ${rawPath}`,
      revalidated: true,
      event: result.event,
      now: Date.now(),
    });
  } catch (error) {
    console.error('[Admin Cache Clear] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to clear cache' },
      { status: 500 }
    );
  }
}
