import fs from 'fs';
import path from 'path';

const VERCEL_API_BASE = 'https://api.vercel.com';
const MAX_LOG_LINES = 2500;
const resolvedTeamCache = new Map();

export function getNextJsVersion() {
  try {
    const pkgPath = path.join(process.cwd(), 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const raw = pkg?.dependencies?.next || '';
    return raw.replace(/^[\^~>=< ]+/, '') || null;
  } catch {
    return null;
  }
}

export function getVercelConfig() {
  const token = String(process.env.VERCEL_API_TOKEN || process.env.VERCEL_TOKEN || '').trim();
  const projectId = String(process.env.VERCEL_PROJECT_ID || process.env.VERCEL_PROJECT || '').trim();
  const explicitTeamId = String(process.env.VERCEL_TEAM_ID || process.env.VERCEL_ORG_ID || '').trim();
  const teamId = explicitTeamId || resolvedTeamCache.get(projectId) || '';

  return {
    token,
    projectId,
    teamId,
    hasToken: Boolean(token),
    hasProjectId: Boolean(projectId),
    hasTeamId: Boolean(teamId),
  };
}

/**
 * If VERCEL_TEAM_ID is omitted and the project lives under a Vercel Team,
 * auto-discovers the owning teamId via GET /v2/teams and caches it in memory.
 */
async function resolveTeamForProject(cfg) {
  if (cfg.teamId || !cfg.token || !cfg.projectId) return cfg;
  try {
    const teamsRes = await vercelRequest('/v2/teams?limit=20', { token: cfg.token, teamId: '' });
    const teams = teamsRes?.data?.teams || [];
    for (const t of teams) {
      if (!t?.id) continue;
      try {
        await vercelRequest(`/v9/projects/${encodeURIComponent(cfg.projectId)}`, {
          token: cfg.token,
          teamId: t.id,
        });
        resolvedTeamCache.set(cfg.projectId, t.id);
        return { ...cfg, teamId: t.id, hasTeamId: true };
      } catch {
        // Not in this team
      }
    }
  } catch {
    // Ignore team lookup failures; surface original project error
  }
  return cfg;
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

export function isActiveBuildState(state) {
  return state === 'BUILDING' || state === 'QUEUED' || state === 'INITIALIZING';
}

/**
 * Redacts credentials, tokens, URIs, and env secrets on the server before logs leave the backend.
 */
export function maskLogSecrets(rawText) {
  if (!rawText) return '';
  let text = String(rawText);

  // Redact URIs with embedded credentials (e.g., mongodb+srv://user:pass@host)
  text = text.replace(/([a-z][a-z0-9+.-]*:\/\/)([^:\s/@]+):([^@\s/]+)@/gi, '$1[REDACTED_USER]:[REDACTED_PASS]@');

  // Redact Bearer / Basic Authorization tokens
  text = text.replace(/\b(Authorization\s*[:=]\s*(?:Bearer|Basic)\s+)[^\s'",;]+/gi, '$1[REDACTED]');
  text = text.replace(/\b(Bearer\s+)[A-Za-z0-9._-]{12,}/g, '$1[REDACTED]');

  // Redact JWTs
  text = text.replace(/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_JWT]');

  // Redact common API key prefixes
  text = text.replace(/\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|re_[A-Za-z0-9_]{16,}|AIza[0-9A-Za-z_-]{25,})\b/g, '[REDACTED_KEY]');

  // Redact ENV assignments & JSON key/value secrets
  text = text.replace(
    /\b([A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|SERVICE_ROLE_KEY|PRIVATE_KEY|ACCESS_KEY|AUTH_KEY|CLIENT_SECRET|ENCRYPTION_KEY|HASH_SALT)[A-Z0-9_]*)\s*=\s*([^\s"'`\r\n]+|["'][^"'\r\n]*["'])/gi,
    '$1=[REDACTED]'
  );
  text = text.replace(
    /("(?:[a-z0-9_]*(?:secret|token|password|apiKey|api_key|privateKey|serviceRoleKey|authorization)[a-z0-9_]*)")\s*:\s*"([^"]*)"/gi,
    '$1:"[REDACTED]"'
  );

  return text;
}

async function vercelRequest(pathWithQuery, { token, teamId }, { method = 'GET', body = null } = {}) {
  const fullUrl = appendTeamParam(`${VERCEL_API_BASE}${pathWithQuery}`, teamId);
  const res = await fetch(fullUrl, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  });

  const rateLimit = extractRateLimit(res.headers);
  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const errMsg = data?.error?.message || data?.message || `Vercel API returned HTTP ${res.status}`;
    const err = new Error(errMsg);
    err.status = res.status;
    err.code = data?.error?.code || null;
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

export async function fetchVercelOverview({ limit = 60 } = {}) {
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
    const safeLimit = Math.min(Math.max(Number(limit) || 60, 1), 100);
    let activeCfg = cfg;
    let projRes;
    try {
      projRes = await vercelRequest(`/v9/projects/${encodeURIComponent(activeCfg.projectId)}`, activeCfg);
    } catch (firstErr) {
      if (!activeCfg.teamId && (firstErr?.status === 403 || firstErr?.status === 404)) {
        activeCfg = await resolveTeamForProject(activeCfg);
        if (activeCfg.teamId) {
          projRes = await vercelRequest(`/v9/projects/${encodeURIComponent(activeCfg.projectId)}`, activeCfg);
        } else {
          throw firstErr;
        }
      } else {
        throw firstErr;
      }
    }

    const [depsRes, domainsRes] = await Promise.all([
      vercelRequest(`/v6/deployments?projectId=${encodeURIComponent(activeCfg.projectId)}&limit=${safeLimit}`, activeCfg),
      vercelRequest(`/v9/projects/${encodeURIComponent(activeCfg.projectId)}/domains?limit=20`, activeCfg).catch(() => ({
        data: { domains: [] },
      })),
    ]);

    const projData = projRes.data || {};
    const domainsList = domainsRes?.data?.domains || [];
    const primaryDomain = pickPrimaryDomain(projData, domainsList);
    const liveDeploymentId = projData?.targets?.production?.id || null;

    let consoleUrl = null;
    if (projData?.accountId && projData?.name) {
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
          ? new URL(deployments[0].inspectorUrl).origin +
          '/' +
          new URL(deployments[0].inspectorUrl).pathname.split('/').slice(1, 3).join('/')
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

/**
 * Fetches deployment build events/logs from Vercel /v3/deployments/{id}/events,
 * applies server-side secret masking, classifies log severity, and caps extreme payloads.
 */
export async function fetchDeploymentEvents(deploymentId) {
  const cfg = getVercelConfig();
  if (!cfg.hasToken || !cfg.hasProjectId) {
    const err = new Error('Vercel credentials are not configured on the server.');
    err.status = 400;
    throw err;
  }

  const cleanId = String(deploymentId || '').trim();
  if (!/^[A-Za-z0-9_.-]{6,128}$/.test(cleanId)) {
    const err = new Error('Invalid deployment ID format');
    err.status = 400;
    throw err;
  }

  const fullUrl = appendTeamParam(
    `${VERCEL_API_BASE}/v3/deployments/${encodeURIComponent(cleanId)}/events?direction=forward&limit=${MAX_LOG_LINES}`,
    cfg.teamId
  );

  const res = await fetch(fullUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  });

  const rateLimit = extractRateLimit(res.headers);
  const rawBody = await res.text();

  if (!res.ok) {
    let errMsg = `Vercel Events API returned HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(rawBody);
      if (parsed?.error?.message) errMsg = parsed.error.message;
    } catch { }
    const err = new Error(errMsg);
    err.status = res.status;
    err.rateLimit = rateLimit;
    throw err;
  }

  let events = [];
  try {
    const parsed = JSON.parse(rawBody);
    events = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.events) ? parsed.events : [];
  } catch {
    // Handle NDJSON response lines if Vercel returns streamed event lines
    events = rawBody
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return { text: line };
        }
      });
  }

  const truncated = events.length >= MAX_LOG_LINES;
  const sliced = events.slice(0, MAX_LOG_LINES);

  const lines = [];
  for (let i = 0; i < sliced.length; i++) {
    const ev = sliced[i] || {};
    const rawText = ev?.payload?.text ?? ev?.text ?? '';
    if (!rawText && !ev.type) continue;

    const splitLines = String(rawText || `[${ev.type}]`).split(/\r?\n/);
    for (const part of splitLines) {
      if (!part && splitLines.length > 1) continue;
      const safeText = maskLogSecrets(part);
      const isStdErr = ev.type === 'stderr' || ev?.payload?.statusCode >= 500;
      const isErrorText = /\b(error|failed|exception|fatal|unhandled|err!)\b/i.test(safeText);
      const isWarnText = /\b(warn(?:ing)?|deprecated|notice)\b/i.test(safeText);

      const level = isStdErr || isErrorText ? 'error' : isWarnText ? 'warn' : 'info';
      const ts = ev.created || ev?.payload?.date || null;

      lines.push({
        id: ev.id || `${i}-${lines.length}`,
        timestamp: ts ? new Date(ts).toISOString() : null,
        level,
        type: ev.type || 'log',
        text: safeText,
      });
    }
  }

  return {
    deploymentId: cleanId,
    lines,
    truncated,
    totalReturned: lines.length,
    rateLimit,
  };
}

export async function triggerVercelRedeploy({ deploymentId, target = 'production' }) {
  const cfg = getVercelConfig();
  if (!cfg.hasToken || !cfg.hasProjectId) {
    const err = new Error('Vercel credentials are not configured on the server.');
    err.status = 400;
    throw err;
  }

  const body = {
    deploymentId: String(deploymentId).trim(),
    ...(target === 'production' ? { target: 'production' } : {}),
  };

  const { data, rateLimit } = await vercelRequest('/v13/deployments', cfg, {
    method: 'POST',
    body,
  });

  return {
    deploymentId: data?.id || data?.uid || null,
    url: data?.url ? `https://${data.url}` : null,
    readyState: normalizeVercelState(data?.readyState || data?.status || 'QUEUED'),
    rateLimit,
  };
}

export async function triggerVercelRollback({ deploymentId }) {
  const cfg = getVercelConfig();
  if (!cfg.hasToken || !cfg.hasProjectId) {
    const err = new Error('Vercel credentials are not configured on the server.');
    err.status = 400;
    throw err;
  }

  try {
    const { data, rateLimit } = await vercelRequest(
      `/v9/projects/${encodeURIComponent(cfg.projectId)}/rollback/${encodeURIComponent(String(deploymentId).trim())}`,
      cfg,
      { method: 'POST', body: {} }
    );
    return {
      success: true,
      data,
      rateLimit,
    };
  } catch (err) {
    if (err?.status === 403 || /hobby|plan|previous/i.test(err?.message || '')) {
      const planErr = new Error(
        `Vercel Rollback rejected (${err.message}). Note: Vercel Hobby allows rolling back only to the immediately previous production deployment.`
      );
      planErr.status = err.status || 403;
      planErr.rateLimit = err.rateLimit;
      throw planErr;
    }
    throw err;
  }
}
