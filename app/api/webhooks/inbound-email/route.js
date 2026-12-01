import { NextResponse } from 'next/server';
import connectMongo from '@/lib/mongodb';
import { ContactMessage } from '@/lib/models';

export const dynamic = 'force-dynamic';

/**
 * Inbound Email Webhook
 * Receives incoming emails from email forwarding services, Cloudflare Email Routing,
 * Resend Inbound, or webhook bridges, and saves them to the Admin Webmail Inbox.
 */
export async function POST(request) {
  try {
    const contentType = request.headers.get('content-type') || '';
    let payload = {};

    if (contentType.includes('application/json')) {
      payload = await request.json();
    } else if (contentType.includes('application/x-www-form-urlencoded') || contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      formData.forEach((value, key) => {
        payload[key] = value;
      });
    } else {
      payload = await request.json().catch(() => ({}));
    }

    // Extract sender, subject, and message across various webhook payload standards
    const senderEmail = 
      payload.from || 
      payload.sender || 
      payload.sender_email || 
      payload.envelope?.from || 
      payload.headers?.from ||
      payload.From || 
      '';

    const senderName = 
      payload.from_name || 
      payload.sender_name || 
      payload.FromName || 
      (senderEmail ? senderEmail.split('@')[0] : 'Customer');

    const subject = 
      payload.subject || 
      payload.Subject || 
      payload.headers?.subject || 
      'Incoming Message via Webmail';

    const messageText = 
      payload.text || 
      payload.stripped_text || 
      payload.body || 
      payload.message || 
      payload.html || 
      payload.HtmlBody || 
      payload.TextBody || 
      '';

    if (!senderEmail && !messageText) {
      return NextResponse.json({ error: 'Missing email content or sender.' }, { status: 400 });
    }

    const cleanSender = String(senderEmail).replace(/.*<([^>]+)>.*/, '$1').trim();
    const cleanMessage = typeof messageText === 'string' 
      ? messageText.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() 
      : String(messageText);

    await connectMongo();

    const created = await ContactMessage.create({
      name: String(senderName || 'Customer').trim().slice(0, 120) || 'Customer',
      email: String(cleanSender || '').trim().toLowerCase().slice(0, 254),
      phone: String(payload.phone || '').trim().slice(0, 40),
      subject: String(subject || '(No Subject)').trim().slice(0, 200),
      message: String(cleanMessage || 'No message body provided.').slice(0, 20000),
      status: 'unread',
      source: 'inbound_email',
      meta: {
        receivedAt: new Date().toISOString(),
        to: payload.to || payload.To || payload.recipient || null,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Inbound email received and saved to Admin Webmail Inbox.',
      id: String(created._id)
    }, { status: 201 });

  } catch (err) {
    console.error('Inbound email webhook error:', err);
    return NextResponse.json({ error: err.message || 'Webhook processing failed.' }, { status: 500 });
  }
}
