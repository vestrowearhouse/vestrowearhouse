/**
 * Validation & Graph Safety Helpers for Admin-Managed 301/302 Redirects
 * - Enforces internal-only destinations
 * - Protects /admin, /admin-login, /api, /_next routes
 * - Blocks direct self-loops and multi-hop redirect chains/cycles
 */

const PROTECTED_PREFIXES = ['/admin', '/admin-login', '/api', '/_next', '/_not-found'];

export function normalizeRedirectPath(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let trimmed = raw.trim();
  if (!trimmed) return '';
  // Strip query/hash for redirect matching/destination canonical comparison when checking loops
  const qIdx = trimmed.indexOf('?');
  const hIdx = trimmed.indexOf('#');
  if (hIdx !== -1) trimmed = trimmed.slice(0, hIdx);

  // Split path and optional query string for destination
  const pathPart = (qIdx !== -1 ? trimmed.slice(0, qIdx) : trimmed).replace(/\/{2,}/g, '/');
  const queryPart = qIdx !== -1 ? trimmed.slice(qIdx) : '';

  const normalizedPath = pathPart.length > 1 && pathPart.endsWith('/') ? pathPart.slice(0, -1) : pathPart;
  return `${normalizedPath}${queryPart}`;
}

export function isProtectedRoutePath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return true;
  const pathOnly = rawPath.split('?')[0].split('#')[0].toLowerCase();
  if (pathOnly === '/') return false;
  return PROTECTED_PREFIXES.some((prefix) => pathOnly === prefix || pathOnly.startsWith(`${prefix}/`));
}

export function validateInternalPath(rawPath, { allowQuery = false, fieldName = 'path' } = {}) {
  if (!rawPath || typeof rawPath !== 'string') {
    return { valid: false, error: `${fieldName} is required` };
  }

  const trimmed = rawPath.trim();
  if (trimmed.length > 500) {
    return { valid: false, error: `${fieldName} exceeds 500 characters` };
  }

  // Reject external protocols, protocol-relative //, backslashes, or whitespace/control chars
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ||
    trimmed.includes('\\') ||
    /[\r\n\t\0]/.test(trimmed)
  ) {
    return { valid: false, error: `${fieldName} must be a valid internal relative path starting with /` };
  }

  if (!allowQuery && (trimmed.includes('?') || trimmed.includes('#'))) {
    return { valid: false, error: `${fieldName} cannot include query strings or hash fragments` };
  }

  const normalized = normalizeRedirectPath(trimmed);
  if (normalized === '/' && fieldName === 'source_path') {
    return { valid: false, error: 'Cannot redirect the homepage /' };
  }

  if (isProtectedRoutePath(normalized)) {
    return { valid: false, error: `${fieldName} cannot target protected admin, API, or internal Next.js routes` };
  }

  return { valid: true, value: normalized };
}

/**
 * Validates that adding or enabling (source -> dest) creates NO self-loop, NO chain, and NO cycle.
 */
export function detectLoopOrChain({ sourcePath, destPath, existingRedirects = [], ignoreId = null }) {
  const srcBase = sourcePath.split('?')[0];
  const destBase = destPath.split('?')[0];

  if (srcBase === destBase) {
    return { ok: false, error: `Loop blocked: source "${srcBase}" and destination "${destBase}" cannot be the same path.` };
  }

  const activeOthers = existingRedirects.filter(
    (r) => r.enabled !== false && (!ignoreId || String(r._id) !== String(ignoreId))
  );

  // Outgoing chain check: dest is already a source_path of another active redirect (source -> dest -> X)
  const outgoingHop = activeOthers.find((r) => r.source_path === destBase);
  if (outgoingHop) {
    return {
      ok: false,
      error: `Redirect chain blocked: destination "${destBase}" already redirects to "${outgoingHop.destination_path}". Point directly to the final destination instead.`,
    };
  }

  // Incoming chain check: another active redirect points TO sourcePath (X -> source -> dest)
  const incomingHop = activeOthers.find((r) => r.destination_path.split('?')[0] === srcBase);
  if (incomingHop) {
    return {
      ok: false,
      error: `Redirect chain blocked: "${incomingHop.source_path}" currently redirects to "${srcBase}". Update that rule instead of chaining.`,
    };
  }

  // Explicit graph cycle guard
  const map = new Map(activeOthers.map((r) => [r.source_path, r.destination_path.split('?')[0]]));
  map.set(srcBase, destBase);
  let cursor = destBase;
  const visited = new Set([srcBase]);
  while (cursor && map.has(cursor)) {
    if (visited.has(cursor)) {
      return { ok: false, error: 'Redirect cycle detected and blocked.' };
    }
    visited.add(cursor);
    cursor = map.get(cursor);
  }

  return { ok: true };
}
