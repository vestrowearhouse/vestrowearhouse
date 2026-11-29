import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { verifyUserToken } from '@/lib/secureJwt';
import { ensureCloudinaryImageUrl } from '@/lib/cloudinary';

// Mark this route as dynamic since it reads request.cookies
export const dynamic = 'force-dynamic';

const getSupabaseClient = () => {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
};

// GET - Get current user's profile
export async function GET(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = getSupabaseClient();
    const userId = tokenData.id;

    // Get user data
    const { data: user, error } = await supabase
      .from('users')
      .select('id, name, email, phone, avatar, status, address, created_at, last_login')
      .eq('id', userId)
      .single();

    if (error) {
      console.error('[UserProfile] User fetch error:', error);
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Get user's orders
    const { data: ordersData, error: ordersError } = await supabase
      .from('orders')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (ordersError) {
      console.error('[UserProfile] Orders fetch error:', ordersError);
    }

    const formattedOrders = (ordersData || []).map(order => ({
      ...order,
      _id: order.id,
      orderNumber: order.order_number,
      createdAt: order.created_at,
      amounts: { total: order.total }
    }));

    return NextResponse.json({
      success: true,
      user: {
        ...user,
        _id: user.id,
        createdAt: user.created_at,
        lastLogin: user.last_login,
      },
      orders: formattedOrders,
    }, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      }
    });
  } catch (error) {
    console.error('[UserProfile] GET error:', error);
    return NextResponse.json({ error: 'Failed to fetch profile' }, { status: 500 });
  }
}

// PUT - Update user profile
export async function PUT(request) {
  try {
    const tokenData = await verifyUserToken(request);
    if (!tokenData || !tokenData.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { name, phone, avatar, address } = body;
    const userId = tokenData.id;

    const supabase = getSupabaseClient();

    // Update user
    const updateData = {};
    if (name !== undefined) updateData.name = typeof name === 'string' ? name.trim() : name;
    if (phone !== undefined) updateData.phone = typeof phone === 'string' ? phone.trim() : phone;
    if (avatar !== undefined) {
      updateData.avatar = avatar
        ? await ensureCloudinaryImageUrl(avatar, { folder: 'vestro-wear/avatars' })
        : avatar;
    }
    if (address !== undefined) {
      if (typeof address === 'object' && address !== null) {
        updateData.address = address.street ? `${address.street}${address.city ? ', ' + address.city : ''}` : JSON.stringify(address);
      } else {
        updateData.address = typeof address === 'string' ? address.trim() : address;
      }
    }
    updateData.updated_at = new Date().toISOString();

    const { data: user, error } = await supabase
      .from('users')
      .update(updateData)
      .eq('id', userId)
      .select('id, name, email, phone, avatar, status, address, created_at, last_login')
      .single();

    if (error) {
      console.error('[UserProfile] Update error:', error);
      return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      user: {
        ...user,
        _id: user.id,
      },
    }, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      }
    });
  } catch (error) {
    console.error('[UserProfile] PUT error:', error);
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 });
  }
}