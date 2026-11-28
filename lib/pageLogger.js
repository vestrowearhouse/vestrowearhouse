/**
 * Centralized Route & Page Error Logger (MongoDB: route_error_logs)
 * - Captures 404 & 500 events across 'page', 'api', and 'client' sources
 * - Sanitizes paths, referrers, messages & stack traces (strips tokens/cookies/secrets/PII)
 * - Masks IP addresses before persistence
 * - Non-blocking with timeout & loop prevention so storefront never breaks
 */
import crypto from 'crypto';
import { UAParser } from 'ua-parser-js';
import connectMongo from '@/lib/mongodb';
import { RouteErrorLog } from '@/lib/models';

const LOOP_BLOCKED_PREFIXES = [
  '/api/telemetry/page-error',
  '/api/admin/page-logs',
  '/_next/',
];

const SENSITIVE_QUERY_KEYS = new Set([
  'token',
  'access_token',
  'refresh_token',
  'id_token',
  'auth',
  'authorization',
  'password',
  'passwd',
  'pwd',
  'otp',
  'code',
  'secret',
  'api_key',
  'apikey',
  'key',
  'session',
  'sessionid',
  'sid',
  'cookie',
  'jwt',
  'signature',
  'sig',
  'reset',
  'reset_token',
  'verify',
  'verify_token',
  'email',
  'phone',
  'mobile',
  'trxid',
  'transaction_id',
]);

const BOT_UA_REGEX =
  /bot|crawler|spider|crawling|slurp|mediapartners|bingpreview|facebookexternalhit|whatsapp|telegrambot|discordbot|headlesschrome|lighthouse|puppeteer|playwright|selenium|webdriver|curl|wget|python-requests|httpclient|axios|got|node-fetch|postman|insomnia|ahrefs|semrush|mj12bot|dotbot|bytespider|gptbot|claudebot|bingbot|googlebot|yandex/i;

export function getDeploymentVersion() {
  const raw =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.VERCEL_DEPLOYMENT_ID ||
    process.env.NEXT_PUBLIC_APP_VERSION ||
    'local';
  const str = String(raw).trim();
  return str.length > 16 ? str.slice(0, 7) : str;
}

export function extractRawIp(req) {
  if (!req?.headers) return '';
  const forwarded = req.headers.get?.('x-forwarded-for') || req.headers['x-forwarded-for'] || '';
  if (forwarded) {
    return String(forwarded).split(',')[0].trim();
  }
  const realIp = req.headers.get?.('x-real-ip') || req.headers['x-real-ip'] || '';
  return String(realIp).trim();
}

export function maskIpAddress(rawIp) {
  if (!rawIp || typeof rawIp !== 'string') return 'unknown';
  let ip = rawIp.split(',')[0].trim().replace(/^::ffff:/i, '');
  if (!ip || ip === 'unknown') return 'unknown';
  if (ip === '::1') return '127.0.0.xxx';

  // IPv4
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    const parts = ip.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.xxx`;
  }

  // IPv6
  if (ip.includes(':')) {
    const hextets = ip.split(':').filter(Boolean);
    const prefix = hextets.slice(0, 3).join(':');
    return prefix ? `${prefix}::****` : '****';
  }

  return 'unknown';
}

export function sanitizeUrlPath(rawInput, { allowFullUrl = false } = {}) {
  if (!rawInput || typeof rawInput !== 'string') return allowFullUrl ? null : '/';

  let input = rawInput.trim().slice(0, 1200);
  if (!input) return allowFullUrl ? null : '/';

  // Strip hash fragments completely (prevent #access_token=... leaks)
  const hashIdx = input.indexOf('#');
  if (hashIdx !== -1) {
    input = input.slice(0, hashIdx);
  }

  try {
    const isAbsolute = /^https?:\/\//i.test(input);
    const parsed = new URL(input, 'https://vestro.local');

    const redactedParams = new URLSearchParams();
    for (const [k, v] of parsed.searchParams.entries()) {
      const lowerKey = k.toLowerCase();
      if (
        SENSITIVE_QUERY_KEYS.has(lowerKey) ||
        lowerKey.includes('token') ||
        lowerKey.includes('secret') ||
        lowerKey.includes('pass') ||
        lowerKey.includes('cookie') ||
        lowerKey.includes('auth') ||
        lowerKey.includes('otp')
      ) {
        redactedParams.set(k, '[REDACTED]');
      } else {
        redactedParams.set(k, String(v).slice(0, 120));
      }
    }

    const qs = redactedParams.toString();
    if (allowFullUrl && isAbsolute) {
      const base = `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
      return (qs ? `${base}?${qs}` : base).slice(0, 500);
    }

    const pathOnly = parsed.pathname.startsWith('/') ? parsed.pathname : `/${parsed.pathname}`;
    return (qs ? `${pathOnly}?${qs}` : pathOnly).slice(0, 500);
  } catch {
    const clean = input.split('#')[0].split('?')[0];
    if (!allowFullUrl) {
      return (clean.startsWith('/') ? clean : `/${clean}`).slice(0, 500);
    }
    return clean.slice(0, 500) || null;
  }
}

export function normalizeRoutePath(cleanPath) {
  if (!cleanPath || typeof cleanPath !== 'string') return '/';
  const pathnameOnly = cleanPath.split('?')[0].split('#')[0] || '/';
  const normalized = pathnameOnly
    // Mongo ObjectIds
    .replace(/\/[0-9a-f]{24}(?=\/|$)/gi, '/:id')
    // UUIDs
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi, '/:id')
    // Pure numeric segments
    .replace(/\/\d+(?=\/|$)/g, '/:id');

  return normalized.slice(0, 260) || '/';
}

export function sanitizeErrorText(rawText, maxLen = 1000) {
  if (rawText === null || rawText === undefined) return '';
  let text = String(rawText);

  // Redact database/connection strings with credentials
  text = text.replace(/((?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis):\/\/)[^\s@]+@/gi, '$1[REDACTED]@');
  // Redact Bearer / Authorization tokens
  text = text.replace(/(bearer\s+)[a-z0-9\-_.~+/=]{8,}/gi, '$1[REDACTED]');
  // Redact JWT tokens
  text = text.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g, '[JWT_REDACTED]');
  // Redact Supabase / API key patterns
  text = text.replace(/\b(sb_(?:secret|publishable)_[A-Za-z0-9_-]+|sk_(?:live|test)_[A-Za-z0-9]+|AIza[A-Za-z0-9_-]{20,})\b/g, '[KEY_REDACTED]');
  // Redact cookie headers
  text = text.replace(/((?:set-)?cookie\s*:\s*)[^\r\n;]+/gi, '$1[REDACTED]');
  // Redact key=value / key: value secrets
  text = text.replace(/\b(password|passwd|pwd|token|secret|otp|api_?key|authorization|session_?id|csrf_?token)\s*([=:])\s*([^\s,;'"&]+)/gi, '$1$2[REDACTED]');
  // Mask email addresses
  text = text.replace(/\b([a-zA-Z0-9._%+-]{1,2})[a-zA-Z0-9._%+-]*@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g, '$1***@$2');
  // Mask BD phone numbers
  text = text.replace(/\b(?:\+?88)?(01[3-9])\d{5}(\d{3})\b/g, '$1*****$2');

  return text.trim().slice(0, maxLen);
}

export function detectDeviceAndBot(userAgent = '') {
  const ua = String(userAgent || '').trim();
  if (!ua) {
    return { deviceType: 'unknown', isBotEstimated: false };
  }

  const isBotEstimated = BOT_UA_REGEX.test(ua);
  if (isBotEstimated) {
    return { deviceType: 'bot', isBotEstimated: true };
  }

  try {
    const parser = new UAParser(ua);
    const parsedType = parser.getDevice()?.type;
    if (parsedType === 'mobile') return { deviceType: 'mobile', isBotEstimated: false };
    if (parsedType === 'tablet') return { deviceType: 'tablet', isBotEstimated: false };
    if (parsedType === 'wearable' || parsedType === 'embedded') {
      return { deviceType: 'mobile', isBotEstimated: false };
    }
    return { deviceType: 'desktop', isBotEstimated: false };
  } catch {
    return { deviceType: 'unknown', isBotEstimated: false };
  }
}

export function buildErrorGroupKey({ statusCode, method, normalizedPath, errorType }) {
  return `${statusCode}|${String(method || 'GET').toUpperCase()}|${normalizedPath || '/'}|${errorType || 'Error'}`;
}

export function isLoopPath(pathStr) {
  if (!pathStr || typeof pathStr !== 'string') return false;
  return LOOP_BLOCKED_PREFIXES.some((p) => pathStr.startsWith(p));
}

export async function logPageError({
  source = 'page',
  statusCode = 500,
  method = 'GET',
  path = '/',
  errorType = null,
  errorMessage = '',
  stackTrace = null,
  referrer = null,
  userAgent = '',
  ip = '',
  requestId = null,
  req = null,
} = {}) {
  try {
    const headerMethod = method || req?.method || 'GET';
    const rawPath = path || (req?.url ? new URL(req.url).pathname + new URL(req.url).search : '/');
    const cleanPath = sanitizeUrlPath(rawPath, { allowFullUrl: false });

    // Prevent infinite self-logging loops
    if (isLoopPath(cleanPath)) {
      return { skipped: 'loop_guard' };
    }

    const codeNum = parseInt(statusCode, 10);
    const safeStatus = Number.isFinite(codeNum) && codeNum >= 400 && codeNum <= 599 ? codeNum : 500;
    const safeSource = ['page', 'api', 'client'].includes(source) ? source : 'page';
    const safeMethod = String(headerMethod).toUpperCase().slice(0, 12) || 'GET';

    const hdrUa = req?.headers?.get?.('user-agent') || userAgent || '';
    const hdrRef = req?.headers?.get?.('referer') || referrer || null;
    const hdrReqId = req?.headers?.get?.('x-request-id') || requestId || crypto.randomUUID();
    const rawIp = ip || extractRawIp(req);

    const { deviceType, isBotEstimated } = detectDeviceAndBot(hdrUa);
    const normalizedPath = normalizeRoutePath(cleanPath);
    const resolvedType =
      (errorType && String(errorType).trim().slice(0, 80)) ||
      (safeStatus === 404 ? 'NotFound' : safeStatus >= 500 ? 'ServerError' : `Http${safeStatus}`);

    const cleanMessage = sanitizeErrorText(
      errorMessage || (safeStatus === 404 ? 'Requested route or resource not found' : 'Unhandled error'),
      1000
    );
    const cleanStack = stackTrace ? sanitizeErrorText(stackTrace, 4000) : null;
    const cleanReferrer = sanitizeUrlPath(hdrRef, { allowFullUrl: true });
    const maskedIp = maskIpAddress(rawIp);
    const groupKey = buildErrorGroupKey({
      statusCode: safeStatus,
      method: safeMethod,
      normalizedPath,
      errorType: resolvedType,
    });

    const writeTask = async () => {
      await connectMongo();

      // Deduplicate rapid double-capture (e.g., SSR notFound + client NotFound useEffect within 1.5s)
      if (safeStatus === 404 && safeSource === 'page') {
        const recent = await RouteErrorLog.findOne({
          path: cleanPath,
          status_code: 404,
          source: 'page',
          masked_ip: maskedIp,
          createdAt: { $gte: new Date(Date.now() - 1500) },
        })
          .select('_id request_id')
          .lean();
        if (recent) {
          return { _id: recent._id, request_id: recent.request_id, deduped: true };
        }
      }

      // Check latest active resolution status for this group:
      // - If previously 'resolved', reopen both prior docs and this new event to 'open'.
      // - If previously 'ignored', keep new event 'ignored'.
      let initialResolution = 'open';
      const priorGroupDoc = await RouteErrorLog.findOne({
        group_key: groupKey,
        archived: { $ne: true },
      })
        .sort({ createdAt: -1 })
        .select('resolution_status')
        .lean();

      if (priorGroupDoc?.resolution_status === 'resolved') {
        await RouteErrorLog.updateMany(
          { group_key: groupKey, archived: { $ne: true }, resolution_status: 'resolved' },
          { $set: { resolution_status: 'open', resolved_at: null, resolved_by: null } }
        );
        initialResolution = 'open';
      } else if (priorGroupDoc?.resolution_status === 'ignored') {
        initialResolution = 'ignored';
      }

      const doc = await RouteErrorLog.create({
        source: safeSource,
        status_code: safeStatus,
        method: safeMethod,
        path: cleanPath,
        normalized_path: normalizedPath,
        error_type: resolvedType,
        error_message: cleanMessage,
        stack_trace: cleanStack,
        referrer: cleanReferrer,
        user_agent: String(hdrUa || '').slice(0, 500),
        device_type: deviceType,
        is_bot_estimated: isBotEstimated,
        masked_ip: maskedIp,
        request_id: String(hdrReqId).slice(0, 100),
        deployment_version: getDeploymentVersion(),
        group_key: groupKey,
        resolution_status: initialResolution,
        archived: false,
      });

      return doc;
    };

    const timeoutMs = global?.mongoose?.conn ? 2500 : 7000;
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('logPageError timed out')), timeoutMs)
    );

    const created = await Promise.race([writeTask(), timeoutPromise]);
    return { success: true, id: String(created._id), requestId: String(hdrReqId) };
  } catch (err) {
    // Storefront and APIs must NEVER crash due to telemetry failures
    console.warn('[PageLogger] Non-blocking write skipped:', err?.message);
    return { success: false, error: err?.message };
  }
}

export async function reportApiError({ req, err, routePath, statusCode = 500, errorType = null } = {}) {
  return logPageError({
    source: 'api',
    statusCode,
    method: req?.method || 'GET',
    path: routePath || (req?.url ? new URL(req.url).pathname + new URL(req.url).search : '/api'),
    errorType: errorType || err?.name || (statusCode === 404 ? 'ApiNotFound' : 'ApiServerError'),
    errorMessage: err?.message || (statusCode === 404 ? 'API resource not found' : 'Internal API error'),
    stackTrace: statusCode >= 500 ? err?.stack || null : null,
    req,
  });
}

// Sliding-window IP rate limiter for public telemetry endpoints: max 25 events / 60s / IP
const TELEMETRY_RATE_MAP = new Map();
const TELEMETRY_RATE_LIMIT = 25;
const TELEMETRY_RATE_WINDOW_MS = 60 * 1000;

function isTelemetryRateLimited(ipKey) {
  const now = Date.now();
  if (TELEMETRY_RATE_MAP.size > 500) {
    for (const [k, rec] of TELEMETRY_RATE_MAP.entries()) {
      if (now > rec.resetAt) TELEMETRY_RATE_MAP.delete(k);
    }
  }
  const existing = TELEMETRY_RATE_MAP.get(ipKey);
  if (!existing || now > existing.resetAt) {
    TELEMETRY_RATE_MAP.set(ipKey, { count: 1, resetAt: now + TELEMETRY_RATE_WINDOW_MS });
    return false;
  }
  if (existing.count >= TELEMETRY_RATE_LIMIT) return true;
  existing.count += 1;
  return false;
}

export async function handlePublicPageErrorPost(request) {
  try {
    const rawIp = extractRawIp(request) || '127.0.0.1';
    if (isTelemetryRateLimited(rawIp)) {
      return { status: 429, body: { success: false, error: 'Too many requests' } };
    }

    const contentLength = parseInt(request.headers.get('content-length') || '0', 10);
    if (Number.isFinite(contentLength) && contentLength > 16384) {
      return { status: 413, body: { success: false, error: 'Payload too large' } };
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return { status: 400, body: { success: false, error: 'Invalid JSON body' } };
    }

    const rawPath = body.path ?? body.route_path;
    if (!rawPath || typeof rawPath !== 'string' || rawPath.length > 500) {
      return { status: 400, body: { success: false, error: 'Invalid path' } };
    }

    if (!rawPath.startsWith('/')) {
      return { status: 400, body: { success: false, error: 'Path must start with /' } };
    }

    if (isLoopPath(rawPath)) {
      return { status: 200, body: { success: true, skipped: 'loop_guard' } };
    }

    const rawStatus = body.status_code ?? body.error_code ?? 500;
    const statusCode = parseInt(rawStatus, 10);
    if (!Number.isFinite(statusCode) || statusCode < 400 || statusCode > 599) {
      return { status: 400, body: { success: false, error: 'Invalid status_code (400-599 required)' } };
    }

    const rawSource = typeof body.source === 'string' ? body.source.toLowerCase() : '';
    const source = ['page', 'client', 'api'].includes(rawSource)
      ? rawSource
      : statusCode === 404
        ? 'page'
        : 'client';

    const method = typeof body.method === 'string' ? body.method.toUpperCase().slice(0, 10) : 'GET';
    const errorType = typeof body.error_type === 'string' ? body.error_type.slice(0, 80) : null;
    const errorMessage = body.error_message ?? body.details ?? '';
    const stackTrace = typeof body.stack_trace === 'string' ? body.stack_trace : null;
    const referrer = typeof body.referrer === 'string' ? body.referrer : null;

    const result = await logPageError({
      source,
      statusCode,
      method,
      path: rawPath,
      errorType,
      errorMessage,
      stackTrace,
      referrer,
      ip: rawIp,
      req: request,
    });

    return {
      status: 200,
      body: {
        success: true,
        recorded: Boolean(result?.success),
        requestId: result?.requestId || null,
      },
    };
  } catch (err) {
    console.warn('[Telemetry/page-error] Swallowed error to protect storefront:', err?.message);
    return { status: 200, body: { success: true, recorded: false } };
  }
}
