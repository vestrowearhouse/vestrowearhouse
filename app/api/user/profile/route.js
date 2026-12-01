import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyUserToken } from '@/lib/secureJwt';
import { ensureCloudinaryImageUrl, CLOUDINARY_FOLDERS } from '@/lib/cloudinary';
import connectMongo from '@/lib/mongodb';
import { CustomerProfile } from '@/lib/models';
import { getOrSeedCustomerProfile, serializeCustomerProfile } from '@/lib/customerProfileServer';
import { CLOTHING_SIZE_OPTIONS } from '@/lib/bangladeshLocations';
import { computeProfileCompletion } from '@/lib/profileCompletion';

export const dynamic = 'force-dynamic';

const PHONE_RE = /^[+0-9\s()-]{7,20}$/;
const BIRTHDAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_GENDERS = new Set(['', 'male', 'female', 'non_binary', 'prefer_not_to_say']);
const VALID_TOP_SIZES = new Set(['', ...CLOTHING_SIZE_OPTIONS.topSizes]);
const VALID_BOTTOM_SIZES = new Set(['', ...CLOTHING_SIZE_OPTIONS.bottomSizes]);
const VALID_FITS = new Set(['', ...CLOTHING_SIZE_OPTIONS.fits]);

function validateOptionalBirthday(value) {
  if (value === undefined || value === null || value === '') return { ok: true, value: '' };
  if (typeof value !== 'string' || !BIRTHDAY_RE.test(value.trim())) {
    return { ok: false, error: 'Birthday must be in YYYY-MM-DD format.' };
  }
  const clean = value.trim();
  const parsed = new Date(`${clean}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== clean) {
    return { ok: false, error: 'Please provide a valid calendar date for birthday.' };
  }
  const now = new Date();
  const age = (now.getTime() - parsed.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
  if (parsed > now || age < 10 || age > 120) {
    return { ok: false, error: 'Birthday must reflect a realistic date.' };
  }
  return { ok: true, value: clean };
}

// GET - Get current user's profile, extended preferences, addresses, completion & orders
export async function GET(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = getSupabaseAdmin();
    const userId = tokenData.id;

    let { data: user, error } = await supabase
      .from('users')
      .select('id, name, email, password, phone, avatar, role, status, address, created_at, last_login')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.error('[UserProfile] User fetch error:', error);
      return NextResponse.json({ success: false, error: 'Unable to load profile.' }, { status: 500 });
    }

    let accountSource = 'users';
    if (!user) {
      const { data: adminUser, error: adminErr } = await supabase
        .from('admins')
        .select('id, name, email, password, phone, avatar, role, status, created_at, last_login')
        .eq('id', userId)
        .maybeSingle();

      if (adminErr) {
        console.error('[UserProfile] Admin fallback error:', adminErr);
      } else if (adminUser) {
        user = adminUser;
        accountSource = 'admins';
      }
    }

    if (!user) {
      return NextResponse.json({ success: false, error: 'User account not found.' }, { status: 404 });
    }

    const rawPassword = user.password || '';
    const hasPassword = Boolean(rawPassword && /^\$2[aby]\$/.test(rawPassword));
    const isSocialLogin = accountSource === 'users' && !hasPassword;
    const { password: _omittedPassword, ...safeUser } = user;
    user = safeUser;

    let customerProfile = {
      birthday: '',
      gender: '',
      sizePreferences: { topSize: '', bottomSize: '', fit: '' },
      addresses: [],
    };
    try {
      customerProfile = await getOrSeedCustomerProfile(userId, user);
    } catch (mongoErr) {
      console.error('[UserProfile] CustomerProfile fetch note:', mongoErr.message);
    }

    const { data: ordersData, error: ordersError } = await supabase
      .from('orders')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (ordersError) {
      console.error('[UserProfile] Orders fetch error:', ordersError);
    }

    const formattedOrders = (ordersData || []).map((order) => ({
      ...order,
      _id: order.id,
      orderNumber: order.order_number,
      createdAt: order.created_at,
      amounts: {
        subtotal: order.subtotal,
        shipping: order.shipping_cost,
        tax: order.tax,
        total: order.total,
      },
    }));

    const completion = computeProfileCompletion(user, customerProfile, customerProfile.addresses);

    return NextResponse.json(
      {
        success: true,
        user: {
          ...user,
          _id: user.id,
          accountSource,
          hasPassword,
          isSocialLogin,
          createdAt: user.created_at,
          lastLogin: user.last_login,
        },
        customerProfile,
        addresses: customerProfile.addresses,
        completion,
        orders: formattedOrders,
        ordersError: ordersError ? 'Failed to load orders.' : null,
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      }
    );
  } catch (error) {
    console.error('[UserProfile] GET error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch profile' }, { status: 500 });
  }
}

// PUT - Update user profile & extended fashion preferences
export async function PUT(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 });
    }

    const { name, phone, avatar, address, birthday, gender, sizePreferences } = body;
    const userId = tokenData.id;
    const supabaseUpdate = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
        return NextResponse.json(
          { success: false, error: 'Full name must be between 2 and 80 characters.' },
          { status: 400 }
        );
      }
      supabaseUpdate.name = name.trim();
    }

    if (phone !== undefined) {
      if (phone === null || phone === '') {
        supabaseUpdate.phone = null;
      } else if (typeof phone !== 'string' || !PHONE_RE.test(phone.trim())) {
        return NextResponse.json(
          { success: false, error: 'Please enter a valid phone number (7–20 digits).' },
          { status: 400 }
        );
      } else {
        supabaseUpdate.phone = phone.trim();
      }
    }

    if (avatar !== undefined) {
      if (avatar === null || avatar === '') {
        supabaseUpdate.avatar = null;
      } else if (typeof avatar !== 'string' || avatar.length > 5000000) {
        return NextResponse.json({ success: false, error: 'Invalid avatar value.' }, { status: 400 });
      } else {
        supabaseUpdate.avatar = await ensureCloudinaryImageUrl(avatar, {
          folder: CLOUDINARY_FOLDERS.AVATARS,
          mirrorExternal: true,
        });
      }
    }

    if (address !== undefined) {
      if (address === null || address === '') {
        supabaseUpdate.address = null;
      } else if (typeof address === 'object') {
        const street = typeof address.street === 'string' ? address.street.trim() : '';
        const city = typeof address.city === 'string' ? address.city.trim() : '';
        if (street.length > 250 || city.length > 80) {
          return NextResponse.json({ success: false, error: 'Address is too long.' }, { status: 400 });
        }
        supabaseUpdate.address = street ? `${street}${city ? ', ' + city : ''}` : JSON.stringify(address);
      } else if (typeof address === 'string') {
        const cleanAddr = address.trim();
        if (cleanAddr.length > 300) {
          return NextResponse.json({ success: false, error: 'Address must be 300 characters or fewer.' }, { status: 400 });
        }
        supabaseUpdate.address = cleanAddr;
      } else {
        return NextResponse.json({ success: false, error: 'Invalid address format.' }, { status: 400 });
      }
    }

    // Validate optional extended profile fields
    const mongoUpdate = {};
    let hasMongoUpdate = false;

    if (birthday !== undefined) {
      const bCheck = validateOptionalBirthday(birthday);
      if (!bCheck.ok) {
        return NextResponse.json({ success: false, error: bCheck.error }, { status: 400 });
      }
      mongoUpdate.birthday = bCheck.value;
      hasMongoUpdate = true;
    }

    if (gender !== undefined) {
      const cleanGender = typeof gender === 'string' ? gender.trim() : '';
      if (!VALID_GENDERS.has(cleanGender)) {
        return NextResponse.json({ success: false, error: 'Invalid gender selection.' }, { status: 400 });
      }
      mongoUpdate.gender = cleanGender;
      hasMongoUpdate = true;
    }

    if (sizePreferences !== undefined) {
      if (!sizePreferences || typeof sizePreferences !== 'object') {
        return NextResponse.json({ success: false, error: 'Invalid clothing size preferences.' }, { status: 400 });
      }
      const topSize = typeof sizePreferences.topSize === 'string' ? sizePreferences.topSize.trim() : '';
      const bottomSize = typeof sizePreferences.bottomSize === 'string' ? sizePreferences.bottomSize.trim() : '';
      const fit = typeof sizePreferences.fit === 'string' ? sizePreferences.fit.trim() : '';

      if (!VALID_TOP_SIZES.has(topSize) || !VALID_BOTTOM_SIZES.has(bottomSize) || !VALID_FITS.has(fit)) {
        return NextResponse.json({ success: false, error: 'Invalid clothing size or fit option selected.' }, { status: 400 });
      }
      mongoUpdate.sizePreferences = { topSize, bottomSize, fit };
      hasMongoUpdate = true;
    }

    if (Object.keys(supabaseUpdate).length === 0 && !hasMongoUpdate) {
      return NextResponse.json({ success: false, error: 'No valid profile fields to update.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    let user = null;

    if (Object.keys(supabaseUpdate).length > 0) {
      supabaseUpdate.updated_at = new Date().toISOString();
      const { data, error } = await supabase
        .from('users')
        .update(supabaseUpdate)
        .eq('id', userId)
        .select('id, name, email, phone, avatar, role, status, address, created_at, last_login')
        .maybeSingle();

      if (error) {
        console.error('[UserProfile] Update error:', error);
        return NextResponse.json({ success: false, error: 'Failed to update profile' }, { status: 500 });
      }
      user = data;

      // Fallback if signed-in user is in admins table
      if (!user) {
        const adminUpdate = { ...supabaseUpdate };
        delete adminUpdate.address;
        const { data: adminUser } = await supabase
          .from('admins')
          .update(adminUpdate)
          .eq('id', userId)
          .select('id, name, email, phone, avatar, role, status, created_at, last_login')
          .maybeSingle();
        user = adminUser;
      }
    } else {
      const { data } = await supabase
        .from('users')
        .select('id, name, email, phone, avatar, role, status, address, created_at, last_login')
        .eq('id', userId)
        .maybeSingle();
      user = data;
    }

    if (!user) {
      return NextResponse.json({ success: false, error: 'User account not found.' }, { status: 404 });
    }

    let customerProfile = null;
    if (hasMongoUpdate) {
      await connectMongo();
      const updatedDoc = await CustomerProfile.findOneAndUpdate(
        { userId: String(userId) },
        { $set: mongoUpdate },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      customerProfile = serializeCustomerProfile(updatedDoc);
    } else {
      customerProfile = await getOrSeedCustomerProfile(userId, user);
    }

    const completion = computeProfileCompletion(user, customerProfile, customerProfile.addresses);

    return NextResponse.json(
      {
        success: true,
        user: {
          ...user,
          _id: user.id,
        },
        customerProfile,
        completion,
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      }
    );
  } catch (error) {
    console.error('[UserProfile] PUT error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update profile' }, { status: 500 });
  }
}
