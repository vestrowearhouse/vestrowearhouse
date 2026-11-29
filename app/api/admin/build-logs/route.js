import { NextResponse } from 'next/server';
import { checkAdminAccess, ROLES } from '@/lib/auth';
import { fetchVercelOverview } from '@/lib/vercelClient';

export const dynamic = 'force-dynamic';

const VIEW_ALLOWED_ROLES = [ROLES.SUPER_ADMIN, ROLES.EDITOR, ROLES.ORDER_MANAGER, ROLES.MODERATOR];

function computePhase1Stats(deployments, project) {
  if (!deployments || deployments.length === 0) return null;

  const latestProd = deployments.find((d) => d.target === 'production') || deployments[0];
  const finishedDurations = deployments
    .filter((d) => (d.state === 'READY' || d.state === 'ERROR') && typeof d.duration_sec === 'number')
    .slice(0, 10)
    .map((d) => d.duration_sec);

  const avgBuildTimeSec =
    finishedDurations.length > 0
      ? Math.round(finishedDurations.reduce((acc, s) => acc + s, 0) / finishedDurations.length)
      : null;

  const finishedOutcomeBuilds = deployments
    .filter((d) => d.state === 'READY' || d.state === 'ERROR')
    .slice(0, 10);

  const readyCount = finishedOutcomeBuilds.filter((d) => d.state === 'READY').length;
  const successRate =
    finishedOutcomeBuilds.length > 0
      ? Math.round((readyCount / finishedOutcomeBuilds.length) * 100)
      : null;

  return {
    totalBuilds: deployments.length,
    latestState: latestProd?.state || null,
    latestTarget: latestProd?.target || null,
    avgBuildTimeSec,
    successRate,
    primaryDomain: project?.primaryDomain || null,
    region: project?.region || null,
  };
}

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
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '20', 10) || 20, 1), 100);

    const overview = await fetchVercelOverview({ limit });
    const effectiveRole = auth.user?.adminRole || auth.user?.role || 'unknown';
    const syncedAt =
      overview.connectionState === 'connected' || overview.connectionState === 'no_builds'
        ? new Date().toISOString()
        : null;

    if (overview.connectionState === 'api_error') {
      const httpStatus = overview.errorStatus === 429 ? 429 : 502;
      return NextResponse.json(
        {
          success: false,
          connectionState: 'api_error',
          configured: overview.configured,
          error: overview.errorMessage,
          errorStatus: overview.errorStatus,
          rateLimit: overview.rateLimit,
          project: null,
          deployments: [],
          stats: null,
          nextVersion: overview.nextVersion,
          syncedAt: null,
          permissions: { role: effectiveRole },
        },
        { status: httpStatus }
      );
    }

    const stats = computePhase1Stats(overview.deployments, overview.project);

    return NextResponse.json({
      success: true,
      connectionState: overview.connectionState,
      configured: overview.configured,
      missingEnv: overview.missingEnv,
      project: overview.project,
      deployments: overview.deployments,
      stats,
      nextVersion: overview.nextVersion,
      rateLimit: overview.rateLimit,
      syncedAt,
      permissions: {
        role: effectiveRole,
        canMutate: effectiveRole === 'admin' || effectiveRole === ROLES.SUPER_ADMIN,
      },
    });
  } catch (error) {
    console.error('[Admin Build Logs GET] Error:', error);
    return NextResponse.json(
      { success: false, connectionState: 'api_error', error: 'Failed to fetch deployment telemetry' },
      { status: 500 }
    );
  }
}
