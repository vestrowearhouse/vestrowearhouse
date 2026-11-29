import { NextResponse } from 'next/server';
import { checkAdminAccess, ROLES } from '@/lib/auth';
import { adminSupabase } from '@/lib/dbExplorer';
import connectMongo from '@/lib/mongodb';
import { ActivityLog } from '@/lib/models';
import { logActivity } from '@/lib/logger';
import {
  fetchVercelOverview,
  triggerVercelRedeploy,
  triggerVercelRollback,
} from '@/lib/vercelClient';

export const dynamic = 'force-dynamic';

const VIEW_ALLOWED_ROLES = [ROLES.SUPER_ADMIN, ROLES.EDITOR, ROLES.ORDER_MANAGER, ROLES.MODERATOR];
const MUTATE_ALLOWED_ROLES = [ROLES.SUPER_ADMIN];

// In-flight & rapid duplicate-click guard for redeploy/rollback actions
const actionLocks = new Map();
const ACTION_LOCK_MS = 15000;

function computeFinishedStats(deployments, project) {
  if (!deployments || deployments.length === 0) return null;

  const latestProd = deployments.find((d) => d.target === 'production') || deployments[0];

  // Last 10 finished builds: READY + ERROR + CANCELED (explicitly excluding active BUILDING/QUEUED/INITIALIZING)
  const finished10 = deployments
    .filter((d) => d.state === 'READY' || d.state === 'ERROR' || d.state === 'CANCELED')
    .slice(0, 10);

  const readyCount = finished10.filter((d) => d.state === 'READY').length;
  const errorCount = finished10.filter((d) => d.state === 'ERROR').length;
  const canceledCount = finished10.filter((d) => d.state === 'CANCELED').length;

  const withDurations = finished10
    .filter((d) => typeof d.duration_sec === 'number')
    .map((d) => d.duration_sec);

  const avgBuildTimeSec =
    withDurations.length > 0
      ? Math.round(withDurations.reduce((acc, s) => acc + s, 0) / withDurations.length)
      : null;

  const successRate =
    finished10.length > 0 ? Math.round((readyCount / finished10.length) * 100) : null;

  return {
    totalBuilds: deployments.length,
    latestState: latestProd?.state || null,
    latestTarget: latestProd?.target || null,
    avgBuildTimeSec,
    successRate,
    finishedSampleSize: finished10.length,
    readyCount,
    errorCount,
    canceledCount,
    canceledRule: 'Canceled builds are included in the 10-build denominator as unsuccessful.',
    primaryDomain: project?.primaryDomain || null,
    region: project?.region || null,
  };
}

/**
 * Deduplicated admin notification when the latest production build fails (state === 'ERROR').
 */
async function notifyFailedProductionBuild(deployments, project) {
  try {
    const latestProd = (deployments || []).find((d) => d.target === 'production');
    if (!latestProd || latestProd.state !== 'ERROR') return;

    await connectMongo();
    const alreadyNotified = await ActivityLog.exists({
      action: 'BUILD_FAILED_NOTIFY',
      target_id: latestProd.deployment_id,
    });
    if (alreadyNotified) return;

    await adminSupabase.from('notifications').insert([
      {
        sender_id: null,
        recipient_id: null,
        recipient_type: 'all',
        type: 'system_alert',
        title: `Production Build Failed (${project?.name || 'Vestro Wear House'})`,
        message: `Deployment ${latestProd.deployment_id} failed on branch "${latestProd.branch || 'main'}": ${latestProd.commit_message}`,
        created_at: new Date().toISOString(),
      },
    ]);

    await logActivity({
      action: 'BUILD_FAILED_NOTIFY',
      category: 'system',
      severity: 'critical',
      status: 'failed',
      actorName: 'Vercel Monitor',
      actorRole: 'system',
      targetType: 'deployment',
      targetId: latestProd.deployment_id,
      description: `Alert sent for failed production build ${latestProd.deployment_id} (${latestProd.commit_message})`,
      details: {
        deploymentId: latestProd.deployment_id,
        branch: latestProd.branch,
        domain: project?.primaryDomain || null,
      },
    });
  } catch (err) {
    console.warn('[Build Failure Notify] Warning:', err?.message || err);
  }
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
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const stateFilter = (searchParams.get('state') || 'ALL').toUpperCase();
    const targetFilter = (searchParams.get('target') || 'ALL').toLowerCase();
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.min(Math.max(parseInt(searchParams.get('pageSize') || '10', 10) || 10, 1), 50);

    const overview = await fetchVercelOverview({ limit: 60 });
    const effectiveRole = auth.user?.adminRole || auth.user?.role || 'unknown';
    const canMutate = effectiveRole === 'admin' || effectiveRole === ROLES.SUPER_ADMIN;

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
          pagination: { page: 1, pageSize, total: 0, totalPages: 1 },
          nextVersion: overview.nextVersion,
          syncedAt: null,
          permissions: { role: effectiveRole, canMutate },
        },
        { status: httpStatus }
      );
    }

    if (overview.deployments.length > 0) {
      notifyFailedProductionBuild(overview.deployments, overview.project).catch(() => {});
    }

    // Stats reflect overall latest 10 finished builds before search filters
    const stats = computeFinishedStats(overview.deployments, overview.project);

    // Filter + paginate deployments cleanly
    const filtered = overview.deployments.filter((d) => {
      if (stateFilter !== 'ALL') {
        if (stateFilter === 'ACTIVE') {
          if (!['BUILDING', 'QUEUED', 'INITIALIZING'].includes(d.state)) return false;
        } else if (d.state !== stateFilter) {
          return false;
        }
      }
      if (targetFilter === 'production' || targetFilter === 'preview') {
        if (d.target !== targetFilter) return false;
      }
      if (q) {
        const hay = `${d.commit_message || ''} ${d.deployment_id || ''} ${d.branch || ''} ${d.author || ''} ${d.commit_sha || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

    return NextResponse.json({
      success: true,
      connectionState: overview.connectionState,
      configured: overview.configured,
      missingEnv: overview.missingEnv,
      project: overview.project,
      deployments: paged,
      allCount: overview.deployments.length,
      pagination: {
        page: safePage,
        pageSize,
        total,
        totalPages,
      },
      stats,
      nextVersion: overview.nextVersion,
      rateLimit: overview.rateLimit,
      syncedAt,
      permissions: {
        role: effectiveRole,
        canMutate,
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

export async function POST(request) {
  let lockKey = null;
  try {
    const auth = await checkAdminAccess(MUTATE_ALLOWED_ROLES);
    if (!auth.authorized) {
      return NextResponse.json(
        { success: false, error: auth.error || 'Forbidden: Super Admin permission required for deployments' },
        { status: auth.error === 'No token found' ? 401 : 403 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON request body' }, { status: 400 });
    }

    const action = String(body.action || '').trim();
    const deploymentId = String(body.deploymentId || '').trim();
    const target = body.target === 'preview' ? 'preview' : 'production';

    if (action !== 'redeploy' && action !== 'rollback') {
      return NextResponse.json(
        { success: false, error: 'Action must be "redeploy" or "rollback"' },
        { status: 400 }
      );
    }

    if (!/^[A-Za-z0-9_.-]{6,128}$/.test(deploymentId)) {
      return NextResponse.json(
        { success: false, error: 'Valid deploymentId is required' },
        { status: 400 }
      );
    }

    lockKey = `${action}:${deploymentId}`;
    const lastLockTs = actionLocks.get(lockKey);
    if (lastLockTs && Date.now() - lastLockTs < ACTION_LOCK_MS) {
      return NextResponse.json(
        { success: false, error: `A ${action} for ${deploymentId} is already in progress. Please wait.` },
        { status: 409 }
      );
    }
    actionLocks.set(lockKey, Date.now());

    const actorName = auth.user?.username || auth.user?.name || auth.user?.email || 'Super Admin';
    const actorId = auth.user?.id ? String(auth.user.id) : null;
    const actorRole = auth.user?.adminRole || auth.user?.role || 'super_admin';

    try {
      let result;
      if (action === 'redeploy') {
        result = await triggerVercelRedeploy({ deploymentId, target });
      } else {
        result = await triggerVercelRollback({ deploymentId });
      }

      await logActivity({
        action: action === 'redeploy' ? 'DEPLOYMENT_REDEPLOY' : 'DEPLOYMENT_ROLLBACK',
        category: 'system',
        severity: action === 'rollback' ? 'warning' : 'info',
        status: 'success',
        actorId,
        actorName,
        actorRole,
        targetType: 'deployment',
        targetId: deploymentId,
        description:
          action === 'redeploy'
            ? `Triggered ${target} redeploy from ${deploymentId}`
            : `Triggered instant rollback to ${deploymentId}`,
        details: {
          action,
          sourceDeploymentId: deploymentId,
          target,
          newDeploymentId: result?.deploymentId || null,
        },
        req: request,
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        action,
        message:
          action === 'redeploy'
            ? `Redeploy queued (${result.deploymentId || deploymentId}).`
            : `Rollback triggered to deployment ${deploymentId}.`,
        result,
      });
    } catch (vercelErr) {
      await logActivity({
        action: action === 'redeploy' ? 'DEPLOYMENT_REDEPLOY' : 'DEPLOYMENT_ROLLBACK',
        category: 'system',
        severity: 'critical',
        status: 'failed',
        actorId,
        actorName,
        actorRole,
        targetType: 'deployment',
        targetId: deploymentId,
        description: `Failed ${action} on ${deploymentId}: ${vercelErr?.message || 'Vercel API error'}`,
        details: {
          action,
          deploymentId,
          error: vercelErr?.message || 'Failed',
          status: vercelErr?.status || 500,
        },
        req: request,
      }).catch(() => {});

      const status = vercelErr?.status === 429 ? 429 : vercelErr?.status >= 400 && vercelErr?.status < 500 ? vercelErr.status : 502;
      return NextResponse.json(
        {
          success: false,
          error: vercelErr?.message || `Failed to execute ${action}`,
          rateLimit: vercelErr?.rateLimit || null,
        },
        { status }
      );
    }
  } catch (error) {
    console.error('[Admin Build Logs POST] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to process deployment action' }, { status: 500 });
  }
}
