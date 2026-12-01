import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { CustomerProfile } from '@/lib/models';
import {
  getOrSeedCustomerProfile,
  serializeAddress,
  syncDefaultAddressToSupabase,
} from '@/lib/customerProfileServer';
import { BD_DIVISIONS, ADDRESS_LABELS, formatAddressLine } from '@/lib/bangladeshLocations';

export const dynamic = 'force-dynamic';

const PHONE_RE = /^[+0-9\s()-]{7,20}$/;
const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const VALID_DIVISIONS = new Set(BD_DIVISIONS);
const VALID_LABELS = new Set(ADDRESS_LABELS);

function validateStructuredAddress(payload, { partial = false, fallbackPhone = '', fallbackName = '' } = {}) {
  const street = typeof payload.street === 'string' ? payload.street.trim() : '';
  const division = typeof payload.division === 'string' ? payload.division.trim() : 'Dhaka';
  const district = typeof (payload.district ?? payload.city) === 'string'
    ? String(payload.district ?? payload.city).trim()
    : '';
  const thana = typeof payload.thana === 'string' ? payload.thana.trim() : '';
  const label = VALID_LABELS.has(payload.label) ? payload.label : 'Home';
  const recipientName =
    typeof payload.recipientName === 'string' && payload.recipientName.trim()
      ? payload.recipientName.trim()
      : fallbackName;
  const rawPhone = typeof payload.phone === 'string' ? payload.phone.trim() : fallbackPhone;

  if (!partial || payload.street !== undefined) {
    if (!street || street.length < 3) {
      return { ok: false, error: 'Please enter a valid street address (at least 3 characters).' };
    }
    if (street.length > 250) {
      return { ok: false, error: 'Street address must be 250 characters or fewer.' };
    }
  }

  if (division && !VALID_DIVISIONS.has(division)) {
    return { ok: false, error: 'Please select a valid Bangladesh division.' };
  }

  if (!partial && !district) {
    return { ok: false, error: 'Please select a district.' };
  }
  if (district.length > 80) {
    return { ok: false, error: 'District name is too long.' };
  }

  if (!partial && !thana) {
    return { ok: false, error: 'Please select or enter a thana / area.' };
  }
  if (thana.length > 80) {
    return { ok: false, error: 'Thana / area must be 80 characters or fewer.' };
  }

  if (recipientName && (recipientName.length < 2 || recipientName.length > 80)) {
    return { ok: false, error: 'Recipient name must be between 2 and 80 characters.' };
  }

  if (!rawPhone || !PHONE_RE.test(rawPhone)) {
    return { ok: false, error: 'Please enter a valid phone number for delivery.' };
  }

  return {
    ok: true,
    value: {
      label,
      recipientName: recipientName || '',
      phone: rawPhone,
      division: division || 'Dhaka',
      district,
      thana,
      street,
      postalCode: typeof payload.postalCode === 'string' ? payload.postalCode.trim().slice(0, 20) : '',
      isDefault: Boolean(payload.isDefault),
    },
  };
}

// GET - List user's saved addresses & default address
export async function GET(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = getSupabaseAdmin();
    const userId = tokenData.id;

    const { data: user, error } = await supabase
      .from('users')
      .select('id, name, phone, address')
      .eq('id', userId)
      .maybeSingle();

    if (error) throw error;
    if (!user) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
    }

    const profile = await getOrSeedCustomerProfile(userId, user);
    const addresses = profile.addresses || [];
    const defaultAddress = addresses.find((a) => a.isDefault) || addresses[0] || null;

    return NextResponse.json(
      {
        success: true,
        addresses,
        defaultAddress,
        address: defaultAddress ? defaultAddress.full : formatAddressLine(user.address),
        phone: defaultAddress?.phone || user.phone || '',
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  } catch (error) {
    console.error('[UserAddress] GET error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch addresses' }, { status: 500 });
  }
}

// POST - Add a new saved address
export async function POST(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const userId = tokenData.id;

    const { data: user, error: userErr } = await supabase
      .from('users')
      .select('id, name, phone, address')
      .eq('id', userId)
      .maybeSingle();

    if (userErr) throw userErr;
    if (!user) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
    }

    const validation = validateStructuredAddress(body, {
      fallbackPhone: user.phone || '',
      fallbackName: user.name || '',
    });
    if (!validation.ok) {
      return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
    }

    await connectMongo();
    let doc = await CustomerProfile.findOne({ userId: String(userId) });
    if (!doc) {
      doc = await CustomerProfile.create({ userId: String(userId), addresses: [] });
    }

    if (doc.addresses.length >= 10) {
      return NextResponse.json(
        { success: false, error: 'You can save up to 10 delivery addresses.' },
        { status: 400 }
      );
    }

    const makeDefault = validation.value.isDefault || doc.addresses.length === 0;
    if (makeDefault) {
      doc.addresses.forEach((a) => {
        a.isDefault = false;
      });
    }

    doc.addresses.push({
      ...validation.value,
      isDefault: makeDefault,
    });
    await doc.save();

    const serialized = doc.addresses.map(serializeAddress);
    await syncDefaultAddressToSupabase(supabase, userId, serialized);

    return NextResponse.json({
      success: true,
      addresses: serialized,
      defaultAddress: serialized.find((a) => a.isDefault) || serialized[0] || null,
    });
  } catch (error) {
    console.error('[UserAddress] POST error:', error);
    return NextResponse.json({ success: false, error: 'Failed to save address' }, { status: 500 });
  }
}

// PATCH - Update an existing address or set default address
export async function PATCH(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 });
    }

    const addressId = String(body.addressId || body.id || '').trim();
    if (!OBJECT_ID_RE.test(addressId)) {
      return NextResponse.json({ success: false, error: 'Invalid address identifier' }, { status: 400 });
    }

    const userId = tokenData.id;
    await connectMongo();
    const doc = await CustomerProfile.findOne({ userId: String(userId) });
    if (!doc) {
      return NextResponse.json({ success: false, error: 'Address book not found' }, { status: 404 });
    }

    const target = doc.addresses.id(addressId);
    if (!target) {
      return NextResponse.json({ success: false, error: 'Address not found' }, { status: 404 });
    }

    if (body.setDefault === true && Object.keys(body).length <= 3) {
      doc.addresses.forEach((a) => {
        a.isDefault = String(a._id) === addressId;
      });
    } else {
      const validation = validateStructuredAddress(body, {
        fallbackPhone: target.phone || '',
        fallbackName: target.recipientName || '',
      });
      if (!validation.ok) {
        return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
      }

      if (validation.value.isDefault) {
        doc.addresses.forEach((a) => {
          a.isDefault = String(a._id) === addressId;
        });
      }

      target.label = validation.value.label;
      target.recipientName = validation.value.recipientName;
      target.phone = validation.value.phone;
      target.division = validation.value.division;
      target.district = validation.value.district;
      target.thana = validation.value.thana;
      target.street = validation.value.street;
      target.postalCode = validation.value.postalCode;
      if (validation.value.isDefault) {
        target.isDefault = true;
      }
    }

    await doc.save();

    const serialized = doc.addresses.map(serializeAddress);
    const supabase = getSupabaseAdmin();
    await syncDefaultAddressToSupabase(supabase, userId, serialized);

    return NextResponse.json({
      success: true,
      addresses: serialized,
      defaultAddress: serialized.find((a) => a.isDefault) || serialized[0] || null,
    });
  } catch (error) {
    console.error('[UserAddress] PATCH error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update address' }, { status: 500 });
  }
}

// DELETE - Remove a saved address by addressId
export async function DELETE(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    let addressId = String(searchParams.get('id') || '').trim();
    if (!addressId) {
      const body = await request.json().catch(() => null);
      addressId = String(body?.addressId || body?.id || '').trim();
    }

    if (!OBJECT_ID_RE.test(addressId)) {
      return NextResponse.json({ success: false, error: 'Invalid address identifier' }, { status: 400 });
    }

    const userId = tokenData.id;
    await connectMongo();
    const doc = await CustomerProfile.findOne({ userId: String(userId) });
    if (!doc) {
      return NextResponse.json({ success: false, error: 'Address book not found' }, { status: 404 });
    }

    const target = doc.addresses.id(addressId);
    if (!target) {
      return NextResponse.json({ success: false, error: 'Address not found' }, { status: 404 });
    }

    const wasDefault = Boolean(target.isDefault);
    doc.addresses.pull({ _id: addressId });

    if (wasDefault && doc.addresses.length > 0) {
      doc.addresses[0].isDefault = true;
    }

    await doc.save();

    const serialized = doc.addresses.map(serializeAddress);
    const supabase = getSupabaseAdmin();
    await syncDefaultAddressToSupabase(supabase, userId, serialized);

    return NextResponse.json({
      success: true,
      addresses: serialized,
      defaultAddress: serialized.find((a) => a.isDefault) || serialized[0] || null,
    });
  } catch (error) {
    console.error('[UserAddress] DELETE error:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete address' }, { status: 500 });
  }
}
