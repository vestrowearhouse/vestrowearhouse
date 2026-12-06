import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import { sendAdminWebmailEmail } from '@/lib/email';
import connectMongo from '@/lib/mongodb';
import { SentEmail } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized. Admin access required.' }, { status: 401 });
    }

    const data = await request.json().catch(() => ({}));
    const { to, subject, message, plainText, relatedMessageId } = data;

    if (!to || !subject || !message) {
      return NextResponse.json({ error: 'Missing required fields: to, subject, message.' }, { status: 400 });
    }

    const cleanTo = String(to).trim();
    const cleanSubject = String(subject).trim();

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanTo)) {
      return NextResponse.json({ error: 'Invalid recipient email address format.' }, { status: 400 });
    }

    const result = await sendAdminWebmailEmail({
      to: cleanTo,
      subject: cleanSubject,
      message,
      plainText,
    });

    let savedRecord = null;
    try {
      await connectMongo();
      const strippedText =
        typeof plainText === 'string' && plainText.trim()
          ? plainText.trim()
          : String(message || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const created = await SentEmail.create({
        to: cleanTo.toLowerCase(),
        from: result.from || 'support@vestrowearhouse.shop',
        subject: cleanSubject.slice(0, 240),
        text: strippedText.slice(0, 20000),
        html: String(message || '').slice(0, 40000),
        messageId: result.messageId || '',
        relatedMessageId: String(relatedMessageId || ''),
        sentBy: admin.username || admin.email || 'admin',
        status: 'sent',
      });
      savedRecord = {
        id: String(created._id),
        to: created.to,
        from: created.from,
        subject: created.subject,
        text: created.text,
        messageId: created.messageId,
        sentBy: created.sentBy,
        status: created.status,
        created_at: created.createdAt ? new Date(created.createdAt).toISOString() : new Date().toISOString(),
      };
    } catch (dbErr) {
      console.warn('[Webmail] SentEmail log warning:', dbErr?.message || dbErr);
    }

    return NextResponse.json({
      success: true,
      messageId: result.messageId,
      from: result.from,
      sentEmail: savedRecord,
      message: `Email dispatched successfully to ${cleanTo} via Vestro Mail (Resend).`,
    });
  } catch (error) {
    console.error('[Webmail] Send error:', error);

    let clientMessage = error.message || 'Failed to send email. Please check your Resend configuration.';
    if (error.message?.includes('RESEND_API_KEY')) {
      clientMessage = 'Resend API key is missing. Set RESEND_API_KEY in environment variables.';
    }

    return NextResponse.json(
      {
        error: clientMessage,
        raw: error.message,
      },
      { status: 500 }
    );
  }
}
