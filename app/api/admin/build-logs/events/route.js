import { NextResponse } from 'next/server';
import { checkAdminAccess, ROLES } from '@/lib/auth';
import { fetchDeploymentEvents } from '@/lib/vercelClient';

export const dynamic = 'force-dynamic';

const VIEW_ALLOWED_ROLES = [ROLES.SUPER_ADMIN, ROLES.EDITOR, ROLES.ORDER_MANAGER, ROLES.MODERATOR];

export async function GET(request) {
  try {
    const auth = await checkAdminAccess(VIEW_ALLOWED_ROLES);
    if (!auth.authorized) {
      return NextResponse.json(
        { success: false, error: auth.error || 'Unauthorized' },
        { status: auth.error === 'No token found' ? 401 : 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const deploymentId = (searchParams.get('deploymentId') || '').trim();
    if (!deploymentId) {
      return NextResponse.json({ success: false, error: 'deploymentId query parameter is required' }, { status: 400 });
    }

    const payload = await fetchDeploymentEvents(deploymentId);

    return NextResponse.json({
      success: true,
      ...payload,
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    const status = error?.status === 400 ? 400 : error?.status === 429 ? 429 : 502;
    return NextResponse.json(
      {
        success: false,
        error: error?.message || 'Failed to fetch deployment log events',
        rateLimit: error?.rateLimit || null,
      },
      { status }
    );
  }
}
