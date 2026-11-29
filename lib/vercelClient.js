import pkg from '../package.json';

const VERCEL_API_BASE = 'https://api.vercel.com';

export function getNextJsVersion() {
  const raw = pkg?.dependencies?.next || '';
  return raw.replace(/^[\^~>=< ]+/, '') || null;
}

export function getVercelConfig() {
  const token = String(process.env.VERCEL_API_TOKEN || process.env.VERCEL_TOKEN || '').trim();
  const projectId = String(process.env.VERCEL_PROJECT_ID || process.env.VERCEL_PROJECT || '').trim();
  const teamId = String(process.env.VERCEL_TEAM_ID || process.env.VERCEL_ORG_ID || '').trim();

  return {
    token,
    projectId,
    teamId,
    hasToken: Boolean(token),
    hasProjectId: Boolean(projectId),
    hasTeamId: Boolean(teamId),
  };
}

function appendTeamParam(urlStr, teamId) {
  if (!teamId) return urlStr;
  const sep = urlStr.includes('?') ? '&' : '?';
  return `${urlStr}${sep}teamId=${encodeURIComponent(teamId)}`;
}

function extractRateLimit(headers) {
  const limit = headers.get('x-ratelimit-limit');
  const remaining = headers.get('x-ratelimit-remaining');
  const reset = headers.get('x-ratelimit-reset');
  if (!limit && !remaining && !reset) return null;
  return {
    limit: limit !== null ? Number(limit) : null,
    remaining: remaining !== null ? Number(remaining) : null,
    resetAt: reset !== null ? new Date(Number(reset) * 1000).toISOString() : null,
  };
}

export function normalizeVercelState(readyState) {
  const s = String(readyState || '').toUpperCase();
  if (s === 'READY') return 'READY';
  if (s === 'ERROR') return 'ERROR';
  if (s === 'CANCELED') return 'CANCELED';
  if (s === 'BUILDING' || s === 'QUEUED' || s === 'INITIALIZING') return s;
  return s || 'UNKNOWN';
}

async function vercelGet(pathWithQuery, { token, teamId }) {
  const fullUrl = appendTeamParam(`${VERCEL_API_BASE}${pathWithQuery}`, teamId);
  const res = await fetch(fullUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });

  const rateLimit = extractRateLimit(res.headers);
  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const errMsg = data?.error?.message || data?.message || `Vercel API returned HTTP ${res.status}`;
    const err = new Error(errMsg);
    err.status = res.status;
    err.rateLimit = rateLimit;
    throw err;
  }

  return { data, rateLimit };
}

function pickPrimaryDomain(projectData, domainsList = []) {
  const verifiedCustom = (domainsList || []).find((d) => d?.verified && d?.name && !d.redirect);
  if (verifiedCustom?.name) return verifiedCustom.name;

  const aliases = projectData?.targets?.production?.alias;
  if (Array.isArray(aliases) && aliases.length > 0) {
    const nonVercel = aliases.find((a) => a && !a.endsWith('.vercel.app'));
    return nonVercel || aliases[0];
  }

  const latestAlias = projectData?.latestDeployments?.[0]?.alias;
  if (Array.isArray(latestAlias) && latestAlias.length > 0) {
    const nonVercel = latestAlias.find((a) => a && !a.endsWith('.vercel.app'));
    return nonVercel || latestAlias[0];
  }

  return projectData?.targets?.production?.url || null;
}

/**
 * Fetches real project metadata and deployments from Vercel REST API.
 * Never returns fake or hardcoded fallback domains, regions, or build stats.
 */
export async function fetchVercelOverview({ limit = 20 } = {}) {
  const cfg = getVercelConfig();
  const nextVersion = getNextJsVersion();

  if (!cfg.hasToken || !cfg.hasProjectId) {
    const missing = [];
    if (!cfg.hasToken) missing.push('VERCEL_API_TOKEN');
    if (!cfg.hasProjectId) missing.push('VERCEL_PROJECT_ID');
    return {
      connectionState: 'not_connected',
      configured: {
        hasToken: cfg.hasToken,
        hasProjectId: cfg.hasProjectId,
        hasTeamId: cfg.hasTeamId,
      },
      missingEnv: missing,
      project: null,
      deployments: [],
      nextVersion,
      rateLimit: null,
    };
  }

  try {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const [projRes, depsRes, domainsRes] = await Promise.all([
      vercelGet(`/v9/projects/${encodeURIComponent(cfg.projectId)}`, cfg),
      vercelGet(`/v6/deployments?projectId=${encodeURIComponent(cfg.projectId)}&limit=${safeLimit}`, cfg),
      vercelGet(`/v9/projects/${encodeURIComponent(cfg.projectId)}/domains?limit=20`, cfg).catch(() => ({ data: { domains: [] } })),
    ]);

    const projData = projRes.data || {};
    const domainsList = domainsRes?.data?.domains || [];
    const primaryDomain = pickPrimaryDomain(projData, domainsList);
    const liveDeploymentId = projData?.targets?.production?.id || null;

    let consoleUrl = null;
    if (projData?.accountId && projData?.name) {
      // Exact team/project URL when team slug is available from link or alias; safe fallback to vercel.com/dashboard
      consoleUrl = projData?.link?.org
        ? `https://vercel.com/${encodeURIComponent(projData.name)}`
        : 'https://vercel.com/dashboard';
    }

    const rawDeployments = depsRes?.data?.deployments || [];
    const deployments = rawDeployments.map((d) => {
      const state = normalizeVercelState(d.readyState || d.state);
      const envTarget = d.target === 'production' ? 'production' : 'preview';
      const durationSec =
        d.buildingAt && d.ready && d.ready >= d.buildingAt
          ? Math.max(1, Math.round((d.ready - d.buildingAt) / 1000))
          : null;
      const meta = d.meta || {};
      const region = Array.isArray(d.regions) && d.regions.length > 0 ? d.regions[0] : null;

      return {
        id: d.uid,
        deployment_id: d.uid,
        name: d.name || projData.name || '',
        state,
        target: envTarget,
        isCurrent: Boolean(liveDeploymentId && d.uid === liveDeploymentId),
        url: d.url ? `https://${d.url}` : null,
        inspectorUrl: d.inspectorUrl || null,
        region,
        commit_message: meta.githubCommitMessage || meta.gitlabCommitMessage || 'Deployment',
        branch: meta.githubCommitRef || meta.gitlabCommitRef || null,
        author: meta.githubCommitAuthorName || d.creator?.username || d.creator?.email || null,
        commit_sha: meta.githubCommitSha ? String(meta.githubCommitSha).slice(0, 7) : null,
        duration_sec: durationSec,
        created_at: d.createdAt ? new Date(d.createdAt).toISOString() : null,
        building_at: d.buildingAt ? new Date(d.buildingAt).toISOString() : null,
        ready_at: d.ready ? new Date(d.ready).toISOString() : null,
      };
    });

    const latestRegion =
      deployments.find((d) => d.target === 'production' && d.region)?.region ||
      deployments.find((d) => d.region)?.region ||
      null;

    return {
      connectionState: deployments.length > 0 ? 'connected' : 'no_builds',
      configured: {
        hasToken: cfg.hasToken,
        hasProjectId: cfg.hasProjectId,
        hasTeamId: cfg.hasTeamId,
      },
      missingEnv: [],
      project: {
        id: projData.id || cfg.projectId,
        name: projData.name || null,
        framework: projData.framework || null,
        primaryDomain,
        liveDeploymentId,
        region: latestRegion,
        consoleUrl: deployments[0]?.inspectorUrl
          ? new URL(deployments[0].inspectorUrl).origin + '/' + new URL(deployments[0].inspectorUrl).pathname.split('/').slice(1, 3).join('/')
          : consoleUrl,
      },
      deployments,
      nextVersion,
      rateLimit: depsRes.rateLimit || projRes.rateLimit || null,
    };
  } catch (err) {
    return {
      connectionState: 'api_error',
      configured: {
        hasToken: cfg.hasToken,
        hasProjectId: cfg.hasProjectId,
        hasTeamId: cfg.hasTeamId,
      },
      missingEnv: [],
      errorStatus: err?.status || 502,
      errorMessage: err?.message || 'Failed to communicate with Vercel API',
      rateLimit: err?.rateLimit || null,
      project: null,
      deployments: [],
      nextVersion,
    };
  }
}
