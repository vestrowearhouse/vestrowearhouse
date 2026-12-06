import { NextResponse } from 'next/server';
import { sendEmail } from '@/lib/email';
import { verifyAdminToken } from '@/lib/secureJwt';

export async function POST(request) {
  // 🔒 SECURITY: Disable test-email endpoint in production
  // This is a debug endpoint that should never be accessible publicly
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json(
      { error: 'This endpoint is disabled in production.' },
      { status: 403 }
    );
  }

  // Admin-only in development
  const adminPayload = await verifyAdminToken(request);
  if (!adminPayload) {
    return NextResponse.json({ error: 'Unauthorized. Admin access required.' }, { status: 401 });
  }

  try {
    const { email } = await request.json();

    if (!email) {
      return NextResponse.json(
        { error: 'Email is required' },
        { status: 400 }
      );
    }

    await sendEmail(
      email,
      'Vestro Wear House Email Test',
      `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <h1 style="color: #000;">Email Test Successful!</h1>
        <p>If you're seeing this email, your Vestro Wear House Resend email configuration is working correctly.</p>
        <div style="background: #fafafa; border: 1px solid #e5e5e5; padding: 15px; border-radius: 8px; margin: 20px 0;">
          <p><strong>Email Service:</strong> Resend API</p>
          <p><strong>Sent to:</strong> ${email}</p>
          <p><strong>Time:</strong> ${new Date().toLocaleString()}</p>
        </div>
        <p>Active automated emails:</p>
        <ul>
          <li>Welcome emails on registration &amp; Google sign-in</li>
          <li>Order confirmation &amp; status updates</li>
          <li>OTP codes for password reset, email change, and deletion</li>
          <li>Admin Webmail &amp; Support replies</li>
        </ul>
        <p style="color: #666; margin-top: 30px;">Vestro Wear House Team</p>
      </div>
      `
    );

    return NextResponse.json({
      success: true,
      message: `Test email sent to ${email}. Please check your inbox!`
    });

  } catch (error) {
    console.error('Test email error:', error);
    
    // Provide helpful error messages for common issues
    let errorMessage = 'Failed to send test email';
    
    if (error.message?.includes('RESEND_API_KEY')) {
      errorMessage = 'Resend API configuration missing. Please check RESEND_API_KEY and FROM_EMAIL in environment variables.';
    }
    
    return NextResponse.json(
      { error: errorMessage, details: error.message },
      { status: 500 }
    );
  }
}
