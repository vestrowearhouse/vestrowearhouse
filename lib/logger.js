/**
 * Centralized Server-Side Activity Logger
 * Writes structured, sanitized, append-only audit events to MongoDB (activity_logs collection).
 */
import crypto from 'crypto';
import { verifyAdminToken, verifyUserToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { ActivityLog } from '@/lib/models';

// Sensitive key detection (credentials, secrets, payment data)
const SENSITIVE_WORDS = new Set([
  'password',
  'passwd',
  'pwd',
  'hash',
  'token',
  'otp',
  'secret',
  'cookie',
  'cvv',
  'pin',
  'authorization',
  'apikey',
  'credential',
  'credentials',
  'transactionid',
  'paymentdetails',
  'cardnumber',
  'cardno',
  'iban',
  'routingnumber',
]);

const KEY_PREFIXES = new Set([
  'api', 'secret', 'private', 'access', 'service', 'encryption',
  'auth', 'reset', 'refresh', 'verify', 'verification', 'csrf',
  'bkash', 'nagad', 'rocket', 'payment',
]);
const CARD_SUFFIXES = new Set(['number', 'no', 'num']);

export function isSensitiveKey(key) {
  if (typeof key !== 'string') return false;

  const compact = key.replace(/[_\-\.\s]+/g, '').toLowerCase();
  if (SENSITIVE_WORDS.has(compact)) return true;

  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-\.]+/g, ' ')
    .trim()
    .toLowerCase()
    .split(/\s+/);

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (SENSITIVE_WORDS.has(w)) return true;
    if (w === 'key' && i > 0 && KEY_PREFIXES.has(words[i - 1])) return true;
    if (w === 'card' && i + 1 < words.length && CARD_SUFFIXES.has(words[i + 1])) return true;
    if (w === 'payment' && i + 1 < words.length && ['details', 'token', 'method_details', 'info', 'secret'].includes(words[i + 1])) return true;
  }

  return false;
}

export function maskEmail(email) {
  if (!email || typeof email !== 'string') return email;
  const parts = email.trim().split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(2, Math.min(5, local.length - visible.length)))}@${domain}`;
}

export function maskPhone(phone) {
  if (!phone || typeof phone !== 'string') return phone;
  const clean = phone.trim();
  if (clean.length <= 4) return '****';
  return `${clean.slice(0, 3)}****${clean.slice(-3)}`;
}

export function maskName(name) {
  if (!name || typeof name !== 'string') return name;
  return name
    .trim()
    .split(/\s+/)
    .map((part) => (part.length <= 1 ? '*' : `${part[0]}${'*'.repeat(Math.min(4, part.length - 1))}`))
    .join(' ');
}

function maskAddress(addr) {
  if (!addr) return addr;
  if (typeof addr === 'string') return addr.length > 0 ? '[Masked Address]' : '';
  if (typeof addr === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(addr)) {
      const lower = k.toLowerCase();
      if (isSensitiveKey(k)) {
        out[k] = '[REDACTED]';
      } else if (lower.includes('email')) {
        out[k] = maskEmail(String(v || ''));
      } else if (lower.includes('phone') || lower.includes('mobile')) {
        out[k] = maskPhone(String(v || ''));
      } else if (lower.includes('name') || lower.includes('fullname')) {
        out[k] = maskName(String(v || ''));
      } else if (lower.includes('address') || lower.includes('street') || lower.includes('house') || lower.includes('road')) {
        out[k] = '[Masked]';
      } else if (['city', 'district', 'division', 'area', 'country', 'postalcode', 'zip'].includes(lower)) {
        out[k] = v;
      } else {
        out[k] = '[Masked]';
      }
    }
    return out;
  }
  return '[Masked]';
}

const CUSTOMER_EMAIL_KEYS = new Set(['email', 'customer_email', 'user_email', 'billing_email']);
const CUSTOMER_PHONE_KEYS = new Set(['phone', 'mobile', 'customer_phone', 'billing_phone', 'whatsapp', 'contact_number']);
const CUSTOMER_NAME_KEYS = new Set(['fullname', 'full_name', 'customer_name', 'billing_name', 'recipient_name']);
const CUSTOMER_ADDRESS_KEYS = new Set(['address', 'shipping_address', 'billing_address', 'street', 'shipping']);

export function sanitizeDetails(val, depth = 0, options = { maskCustomerPII: true }) {
  if (depth > 4) return '[Max Depth Exceeded]';
  if (val === null || val === undefined) return val;

  if (typeof val === 'string') {
    if (val.startsWith('data:image/')) return '[Base64 Image Omitted]';
    if (val.length > 500) return `${val.slice(0, 500)}... [truncated]`;
    return val;
  }

  if (typeof val === 'number' || typeof val === 'boolean') return val;
  if (val instanceof Date) return val.toISOString();

  if (Array.isArray(val)) {
    const maxItems = 25;
    const truncated = val.slice(0, maxItems).map((item) => sanitizeDetails(item, depth + 1, options));
    if (val.length > maxItems) truncated.push(`... [${val.length - maxItems} more items]`);
    return truncated;
  }

  if (typeof val === 'object') {
    const sanitized = {};
    for (const [k, v] of Object.entries(val)) {
      if (k === 'embedding') continue;
      if (isSensitiveKey(k)) {
        sanitized[k] = '[REDACTED]';
        continue;
      }
      if (options.maskCustomerPII) {
        const lower = k.toLowerCase();
        if (CUSTOMER_ADDRESS_KEYS.has(lower)) {
          sanitized[k] = maskAddress(v);
          continue;
        }
        if (CUSTOMER_EMAIL_KEYS.has(lower) && typeof v === 'string') {
          sanitized[k] = maskEmail(v);
          continue;
        }
        if (CUSTOMER_PHONE_KEYS.has(lower) && typeof v === 'string') {
          sanitized[k] = maskPhone(v);
          continue;
        }
        if (CUSTOMER_NAME_KEYS.has(lower) && typeof v === 'string') {
          sanitized[k] = maskName(v);
          continue;
        }
      }
      sanitized[k] = sanitizeDetails(v, depth + 1, options);
    }
    return sanitized;
  }

  return String(val);
}

export function extractRequestMetadata(req) {
  let ipAddress = 'unknown';
  let userAgent = 'unknown';
  let requestId = null;

  if (req?.headers?.get) {
    ipAddress =
      req.headers.get('cf-connecting-ip') ||
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      'unknown';
    userAgent = (req.headers.get('user-agent') || 'unknown').slice(0, 300);
    requestId = req.headers.get('x-request-id') || req.headers.get('x-vercel-id') || null;
  }

  return {
    ipAddress,
    userAgent,
    requestId: requestId || crypto.randomUUID(),
  };
}

async function resolveActor(req, overrides = {}) {
  if (overrides.actorId || overrides.actorName || overrides.actorRole) {
    return {
      actorId: overrides.actorId ? String(overrides.actorId) : null,
      actorName: overrides.actorName || 'System',
      actorRole: overrides.actorRole || 'system',
    };
  }

  try {
    const adminDecoded = await verifyAdminToken(req);
    if (adminDecoded) {
      return {
        actorId: adminDecoded.id ? String(adminDecoded.id) : null,
        actorName: adminDecoded.username || adminDecoded.name || adminDecoded.email || 'Admin',
        actorRole: adminDecoded.role || 'admin',
      };
    }
  } catch {}

  try {
    const userDecoded = await verifyUserToken(req);
    if (userDecoded) {
      return {
        actorId: userDecoded.id ? String(userDecoded.id) : null,
        actorName: userDecoded.email ? maskEmail(userDecoded.email) : `User #${String(userDecoded.id || '').slice(0, 8)}`,
        actorRole: userDecoded.role || 'customer',
      };
    }
  } catch {}

  return {
    actorId: null,
    actorName: 'System',
    actorRole: 'system',
  };
}

function normalizeCategory(category, resource, action) {
  const raw = String(category || resource || '').toLowerCase().trim();
  const act = String(action || '').toUpperCase();

  if (['products', 'product', 'categories', 'category', 'sku', 'flash-sale'].includes(raw) || act.includes('PRODUCT')) return 'products';
  if (['orders', 'order', 'shipping', 'coupons'].includes(raw) || act.includes('ORDER')) return 'orders';
  if (['settings', 'seo', 'pages', 'quick-channels'].includes(raw) || act.includes('SETTING')) return 'settings';
  if (['database', 'backup', 'cache', 'tables'].includes(raw) || act.includes('BACKUP') || act.includes('DB_') || act.includes('CACHE')) return 'database';
  if (['auth', 'admins', 'session'].includes(raw) || act.includes('LOGIN') || act.includes('LOGOUT') || act.includes('AUTH')) return 'auth';
  if (['users', 'customers', 'notifications'].includes(raw) || act.includes('USER')) return 'users';
  return raw || 'system';
}

function normalizeSeverity(severity, level, action, status) {
  const s = String(severity || level || '').toLowerCase();
  if (s === 'critical' || s === 'error') return 'critical';
  if (s === 'warning' || s === 'warn') return 'warning';
  if (status === 'failed' && String(action || '').toUpperCase().includes('LOCK')) return 'critical';
  if (status === 'failed' || String(action || '').toUpperCase().includes('DELETE')) return 'warning';
  return 'info';
}

/**
 * Write a structured, sanitized, append-only audit log entry to MongoDB (activity_logs).
 */
export async function logActivity({
  action,
  category,
  resource,
  targetType,
  targetId,
  resourceId,
  description,
  beforeData,
  afterData,
  details,
  req,
  request,
  level,
  severity,
  status = 'success',
  actorId,
  actorName,
  actorRole,
  requestId,
  maskCustomerPII = true,
} = {}) {
  try {
    await connectMongo();

    const activeReq = req || request || null;
    const meta = extractRequestMetadata(activeReq);
    const actor = await resolveActor(activeReq, { actorId, actorName, actorRole });

    const finalAction = String(action || 'SYSTEM_ACTION').toUpperCase();
    const finalCategory = normalizeCategory(category, resource, finalAction);
    const finalTargetType = targetType || resource || finalCategory;
    const finalTargetId = targetId !== undefined && targetId !== null
      ? String(targetId)
      : (resourceId !== undefined && resourceId !== null ? String(resourceId) : null);
    const finalStatus = status === 'failed' ? 'failed' : 'success';
    const finalSeverity = normalizeSeverity(severity, level, finalAction, finalStatus);
    const finalRequestId = requestId || meta.requestId;

    const sanitizeOpts = { maskCustomerPII };
    const cleanBefore = beforeData !== undefined && beforeData !== null
      ? sanitizeDetails(beforeData, 0, sanitizeOpts)
      : null;
    const cleanAfter = afterData !== undefined && afterData !== null
      ? sanitizeDetails(afterData, 0, sanitizeOpts)
      : null;
    const cleanDetails = sanitizeDetails(details || {}, 0, sanitizeOpts);

    const doc = await ActivityLog.create({
      actor_id: actor.actorId,
      actor_name: actor.actorName,
      actor_role: actor.actorRole,
      action: finalAction,
      category: finalCategory,
      severity: finalSeverity,
      status: finalStatus,
      description: description || cleanDetails?.description || `${finalAction} on ${finalTargetType}`,
      target_type: finalTargetType,
      target_id: finalTargetId,
      before_data: cleanBefore,
      after_data: cleanAfter,
      ip_address: meta.ipAddress,
      user_agent: meta.userAgent,
      request_id: finalRequestId,
      details: cleanDetails,
    });

    return {
      success: true,
      id: String(doc._id),
      created_at: doc.createdAt?.toISOString?.() || new Date().toISOString(),
    };
  } catch (error) {
    console.error('[ActivityLog] MongoDB write error:', error);
    return { success: false, error: error?.message || 'MongoDB logging error' };
  }
}

export { logActivity as default };
