import connectMongo from './mongodb';
import { CustomerProfile, Referral } from './models';
import { formatAddressLine } from './bangladeshLocations';
import { ensureDocHasReferralCode } from './referral';

export function serializeAddress(addr) {
  if (!addr) return null;
  const plain = typeof addr.toObject === 'function' ? addr.toObject() : addr;
  return {
    id: String(plain._id || plain.id || ''),
    label: plain.label || 'Home',
    recipientName: plain.recipientName || '',
    phone: plain.phone || '',
    division: plain.division || 'Dhaka',
    district: plain.district || plain.city || '',
    thana: plain.thana || '',
    street: plain.street || plain.address || '',
    postalCode: plain.postalCode || '',
    isDefault: Boolean(plain.isDefault),
    full: formatAddressLine(plain),
  };
}

export function serializeCustomerProfile(doc) {
  const addresses = Array.isArray(doc?.addresses) ? doc.addresses.map(serializeAddress).filter(Boolean) : [];
  return {
    birthday: doc?.birthday || '',
    gender: doc?.gender || '',
    sizePreferences: {
      topSize: doc?.sizePreferences?.topSize || '',
      bottomSize: doc?.sizePreferences?.bottomSize || '',
      fit: doc?.sizePreferences?.fit || '',
    },
    addresses,
    referralCode: doc?.referralCode || '',
    referralCount: Number(doc?.referralCount || 0),
    referredByCode: doc?.referredByCode || '',
  };
}

function extractLegacyAddressEntry(user) {
  const raw = user?.address;
  if (!raw) return null;

  if (typeof raw === 'object' && (raw.street || raw.full || raw.district || raw.city)) {
    const street = String(raw.street || raw.full || '').trim();
    if (!street) return null;
    return {
      label: ['Home', 'Office', 'Other'].includes(raw.label) ? raw.label : 'Home',
      recipientName: String(raw.recipientName || user?.name || '').trim(),
      phone: String(raw.phone || user?.phone || '').trim(),
      division: String(raw.division || 'Dhaka').trim(),
      district: String(raw.district || raw.city || '').trim(),
      thana: String(raw.thana || '').trim(),
      street,
      postalCode: String(raw.postalCode || '').trim(),
      isDefault: true,
    };
  }

  const text = formatAddressLine(raw).trim();
  if (!text) return null;

  return {
    label: 'Home',
    recipientName: String(user?.name || '').trim(),
    phone: String(user?.phone || '').trim(),
    division: 'Dhaka',
    district: '',
    thana: '',
    street: text,
    postalCode: '',
    isDefault: true,
  };
}

export async function getOrSeedCustomerProfile(userId, supabaseUser = null) {
  await connectMongo();
  let doc = await CustomerProfile.findOne({ userId: String(userId) });

  if (!doc) {
    const legacy = extractLegacyAddressEntry(supabaseUser);
    doc = await CustomerProfile.create({
      userId: String(userId),
      addresses: legacy ? [legacy] : [],
    });
  } else if ((!doc.addresses || doc.addresses.length === 0) && supabaseUser?.address) {
    const legacy = extractLegacyAddressEntry(supabaseUser);
    if (legacy) {
      doc.addresses.push(legacy);
      await doc.save();
    }
  }

  if (!doc.referralCode) {
    try {
      await ensureDocHasReferralCode(doc, supabaseUser?.name || '');
    } catch (_) {}
  }

  let referralCount = Number(doc.referralCount || 0);
  try {
    const exactCount = await Referral.countDocuments({ referrerUserId: String(userId) });
    if (exactCount !== referralCount) {
      referralCount = exactCount;
      await CustomerProfile.updateOne({ _id: doc._id }, { $set: { referralCount: exactCount } }).catch(() => {});
    }
  } catch (_) {}

  const serialized = serializeCustomerProfile(doc);
  serialized.referralCount = referralCount;
  return serialized;
}

export async function syncDefaultAddressToSupabase(supabase, userId, addresses = []) {
  const defaultAddr = addresses.find((a) => a.isDefault) || addresses[0] || null;
  const addressPayload = defaultAddr
    ? {
        id: defaultAddr.id,
        label: defaultAddr.label,
        recipientName: defaultAddr.recipientName,
        phone: defaultAddr.phone,
        division: defaultAddr.division,
        district: defaultAddr.district,
        thana: defaultAddr.thana,
        street: defaultAddr.street,
        full: defaultAddr.full || formatAddressLine(defaultAddr),
      }
    : null;

  const updateFields = {
    address: addressPayload,
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase.from('users').update(updateFields).eq('id', userId);
  if (error) {
    console.warn('[CustomerProfile] Supabase default address sync note:', error.message);
  }
}
