import { NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import { verifyAdminToken } from '@/lib/secureJwt';
import { getSupabaseAdmin } from '@/lib/supabase';

// Force dynamic rendering - this route uses cookies
export const dynamic = 'force-dynamic';

const getSupabaseClient = () => {
  return getSupabaseAdmin();
};

export async function GET(request) {
  try {
    
    // Get token from cookie
    const token = request.cookies.get('token')?.value;
    
    if (!token) {
      console.log('[Auth/Me] No token found in cookies - not authenticated');
      return NextResponse.json(
        { user: null, message: 'Not authenticated' },
        { status: 200 }
      );
    }
    
    // Verify token
    let decoded;
    try {
      const jwtSecret = process.env.JWT_SECRET || '67ece564ef6430be1fe35a05e49d050a0978d05f26db5240c5ef328f69c99811';
      decoded = jwt.verify(token, jwtSecret);
      console.log('[Auth/Me] Token verified for user:', decoded.email);
    } catch (err) {
      console.error('[Auth/Me] Token verification failed:', err.message);
      return NextResponse.json(
        { user: null, message: 'Invalid token' },
        { status: 200 }
      );
    }

    const supabase = getSupabaseClient();

    // Try to find user by ID first (most reliable) - select only needed fields
    let user = null;
    let role = 'customer';

    if (decoded.id) {
      const { data: foundUser, error: idError } = await supabase
        .from('users')
        .select('id, name, email, phone, avatar, role, status, address, created_at, last_login')
        .eq('id', decoded.id)
        .single();

      if (foundUser && !idError) {
        user = foundUser;
        role = foundUser.role || 'customer';
        console.log('[Auth/Me] User found by ID:', user.email);
      }
    }

    // Fallback: search by email if ID lookup failed
    if (!user && decoded.email) {
      const { data: foundUser, error: emailError } = await supabase
        .from('users')
        .select('id, name, email, phone, avatar, role, status, address, created_at, last_login')
        .eq('email', decoded.email.toLowerCase())
        .single();

      if (foundUser && !emailError) {
        user = foundUser;
        role = foundUser.role || 'customer';
        console.log('[Auth/Me] User found by email:', user.email);
      }
    }

    // If still not found in users, check in 'admins' table (by ID or email)
    if (!user) {
      if (decoded.id) {
        const { data: admin, error: adminIdError } = await supabase
          .from('admins')
          .select('id, name, email, phone, avatar, role, status, address, created_at, last_login')
          .eq('id', decoded.id)
          .single();
          
        if (admin && !adminIdError) {
          user = admin;
          role = 'admin';
          console.log('[Auth/Me] Admin found by ID:', user.email);
        }
      }

      // Fallback to email search for admins
      if (!user && decoded.email) {
        const { data: admin, error: adminEmailError } = await supabase
          .from('admins')
          .select('id, name, email, phone, avatar, role, status, address, created_at, last_login')
          .eq('email', decoded.email.toLowerCase())
          .single();
          
        if (admin && !adminEmailError) {
          user = admin;
          role = 'admin';
        }
      }
    }
    
    if (!user) {
      console.warn('[Auth/Me] User not found for token:', { userId: decoded.id, email: decoded.email });
      return NextResponse.json(
        { user: null, message: 'User not found' },
        { status: 200 }
      );
    }

    if (user.status !== 'active') {
      console.warn('[Auth/Me] User account inactive:', user.email);
      return NextResponse.json(
        { user: null, message: 'Account inactive' },
        { status: 200 }
      );
    }

    // Enforce global session revocation ("Log out from all devices")
    try {
      if (decoded?.iat) {
        const [{ default: connectMongo }, { CustomerProfile }] = await Promise.all([
          import('@/lib/mongodb'),
          import('@/lib/models'),
        ]);
        await connectMongo();
        const prof = await CustomerProfile.findOne({ userId: String(user.id) })
          .select('tokenInvalidBefore')
          .lean();
        if (prof?.tokenInvalidBefore && Number(decoded.iat) < Number(prof.tokenInvalidBefore)) {
          return NextResponse.json(
            { user: null, message: 'Session revoked' },
            { status: 200 }
          );
        }
      }
    } catch (_) {}
    
    return NextResponse.json({
      user: {
        id: user.id,
        _id: user.id, // For frontend compatibility
        name: user.name,
        email: user.email,
        phone: user.phone,
        avatar: user.avatar,
        role: role,
        status: user.status,
        address: user.address,
        createdAt: user.created_at,
        lastLogin: user.last_login,
      }
    });
  } catch (error) {
    console.error('[Auth/Me] Unexpected error:', error);
    return NextResponse.json(
      { user: null, message: 'Auth check error' },
      { status: 200 }
    );
  }
}