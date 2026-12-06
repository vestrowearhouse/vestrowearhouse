import crypto from 'crypto';
import connectMongo from './mongodb';
import { CustomerProfile, Referral } from './models';

export const REFERRAL_COOKIE_NAME = 'vestro_ref';
export const REFERRAL_STORAGE_KEY = 'vestro_referral_code';

export function normalizeReferralCode(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
}

export function extractReferralCookieFromRequest(request) {
  try {
    const cookieVal = request?.cookies?.get?.(REFERRAL_COOKIE_NAME)?.value;
    if (cookieVal) return normalizeReferralCode(decodeURIComponent(cookieVal));
    const header = request?.headers?.get?.('cookie') || '';
    const match = header.match(/(?:^|;\s*)vestro_ref=([^;]+)/);
    if (match?.[1]) return normalizeReferralCode(decodeURIComponent(match[1]));
  } catch (_) {}
  return '';
}

export function maskReferralEmail(email) {
  if (!email || typeof email !== 'string' || !email.includes('@')) return '';
  const [local, domain] = email.trim().split('@');
  if (!local) return `***@${domain}`;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

export function generateCandidateReferralCode(name = '', userId = '') {
  const prefixRaw = String(name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
  const prefix = prefixRaw.length >= 2 ? prefixRaw : 'VW';
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 4);
  const suffixFromId = String(userId || '').replace(/[^a-zA-Z0-9]/g, '').slice(-2).toUpperCase();
  return `${prefix}${suffixFromId}${rand}`.slice(0, 10);
}

/**
 * Ensure the given CustomerProfile Mongoose document has a unique referralCode persisted.
 */
export async function ensureDocHasReferralCode(doc, userName = '') {
  if (!doc) return '';
  if (doc.referralCode) return doc.referralCode;

  await connectMongo();
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = generateCandidateReferralCode(userName, doc.userId);
    const conflict = await CustomerProfile.findOne({ referralCode: candidate }).select('_id').lean();
    if (!conflict) {
      doc.referralCode = candidate;
      await doc.save();
      return candidate;
    }
  }
  const fallback = `VW${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  doc.referralCode = fallback;
  await doc.save();
  return fallback;
}

/**
 * Ensure user has a CustomerProfile with a unique referralCode and return referral stats.
 */
export async function ensureUserReferralProfile(userId, userName = '') {
  await connectMongo();
  let doc = await CustomerProfile.findOne({ userId: String(userId) });
  if (!doc) {
    doc = await CustomerProfile.create({ userId: String(userId) });
  }
  const referralCode = await ensureDocHasReferralCode(doc, userName);
  return {
    referralCode,
    referralCount: Number(doc.referralCount || 0),
    referredByCode: doc.referredByCode || '',
  };
}

/**
 * Record a referral signup cleanly and idempotently when a new customer registers via link/code.
 * Never throws to callers so authentication/signup is never blocked by analytics/referral issues.
 */
export async function recordReferralSignup({
  newUserId,
  newUserName = '',
  newUserEmail = '',
  referralCode = '',
  signupMethod = 'email',
}) {
  try {
    const cleanCode = normalizeReferralCode(referralCode);
    if (!newUserId || !cleanCode) return { recorded: false, reason: 'missing_params' };

    await connectMongo();

    const referrer = await CustomerProfile.findOne({ referralCode: cleanCode });
    if (!referrer || String(referrer.userId) === String(newUserId)) {
      return { recorded: false, reason: 'invalid_or_self_referral' };
    }

    const alreadyRecorded = await Referral.findOne({ referredUserId: String(newUserId) }).select('_id').lean();
    if (alreadyRecorded) {
      return { recorded: false, reason: 'already_referred' };
    }

    // Ensure the new user has a profile document + own referral code + referredBy metadata
    let newUserProfile = await CustomerProfile.findOne({ userId: String(newUserId) });
    if (!newUserProfile) {
      newUserProfile = await CustomerProfile.create({
        userId: String(newUserId),
        referredByUserId: String(referrer.userId),
        referredByCode: cleanCode,
        referredAt: new Date(),
      });
    } else if (!newUserProfile.referredByUserId) {
      newUserProfile.referredByUserId = String(referrer.userId);
      newUserProfile.referredByCode = cleanCode;
      newUserProfile.referredAt = new Date();
      await newUserProfile.save();
    }
    await ensureDocHasReferralCode(newUserProfile, newUserName);

    await Referral.create({
      referrerUserId: String(referrer.userId),
      referrerCode: cleanCode,
      referredUserId: String(newUserId),
      referredName: String(newUserName || 'New Member').trim().slice(0, 80) || 'New Member',
      referredEmailMasked: maskReferralEmail(newUserEmail),
      signupMethod: signupMethod === 'google' ? 'google' : 'email',
      status: 'joined',
    });

    await CustomerProfile.updateOne(
      { _id: referrer._id },
      { $inc: { referralCount: 1 } }
    );

    return {
      recorded: true,
      referrerUserId: String(referrer.userId),
      referrerCode: cleanCode,
    };
  } catch (err) {
    console.warn('[Referral] recordReferralSignup notice:', err?.message || err);
    return { recorded: false, reason: 'error' };
  }
}
