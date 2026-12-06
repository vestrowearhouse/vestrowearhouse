import { NextResponse } from 'next/server';
import connectMongo from '@/lib/mongodb';
import { ContactMessage } from '@/lib/models';

export const dynamic = 'force-dynamic';

function stripHtmlToText(input) {
  if (!input || typeof input !== 'string') return '';
  return input
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function parseDisplayNameAndEmail(rawFrom) {
  const raw = String(rawFrom || '').trim();
  const angleMatch = raw.match(/^(.*?)<([^>]+)>/);
  if (angleMatch) {
    return {
      name: angleMatch[1].replace(/["']/g, '').trim(),
      email: angleMatch[2].trim().toLowerCase(),
    };
  }
  return {
    name: raw.includes('@') ? raw.split('@')[0] : '',
    email: raw.toLowerCase(),
  };
}

async function fetchResendReceivedEmailBody(emailId) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !emailId) return null;
  try {
    const res = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.warn('[InboundEmail] Resend receiving lookup warning:', err?.message || err);
    return null;
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: 'Vestro Wear House Inbound Email Webhook',
    accepts: ['Resend email.received', 'Cloudflare Email Worker', 'Generic JSON / Form'],
  });
}

/**
 * Inbound Email Webhook
 * Receives incoming emails from Resend Inbound (`email.received`),
 * Cloudflare Email Routing Workers, or forwarding bridges and stores
 * them directly into the Admin Webmail Inbox (`/admin/webmail`).
 */
export async function POST(request) {
  try {
    const expectedSecret = process.env.INBOUND_EMAIL_SECRET;
    if (expectedSecret) {
      const providedSecret =
        request.headers.get('x-webhook-secret') ||
        new URL(request.url).searchParams.get('secret') ||
        '';
      if (providedSecret !== expectedSecret) {
        return NextResponse.json({ error: 'Unauthorized webhook secret' }, { status: 401 });
      }
    }

    const contentType = request.headers.get('content-type') || '';
    let payload = {};

    if (contentType.includes('application/json')) {
      payload = await request.json().catch(() => ({}));
    } else if (contentType.includes('application/x-www-form-urlencoded') || contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      formData.forEach((value, key) => {
        payload[key] = value;
      });
    } else {
      payload = await request.json().catch(() => ({}));
    }

    // Ignore non-received Resend lifecycle events gracefully if pointed to same URL
    if (payload?.type && typeof payload.type === 'string' && payload.type.startsWith('email.') && payload.type !== 'email.received') {
      return NextResponse.json({ ok: true, ignoredEvent: payload.type }, { status: 200 });
    }

    // Unwrap Resend `email.received` envelope (`payload.data`)
    const data = payload?.type === 'email.received' && payload?.data ? payload.data : payload;
    const resendEmailId = data?.email_id || data?.id || null;

    let rawText =
      data.text ||
      data.stripped_text ||
      data.body ||
      data.message ||
      data.TextBody ||
      '';
    let rawHtml = data.html || data.HtmlBody || '';

    // Resend Inbound webhooks send metadata; fetch full text/html via Resend Receiving API when needed
    if (resendEmailId && !rawText && !rawHtml) {
      const fullEmail = await fetchResendReceivedEmailBody(resendEmailId);
      if (fullEmail) {
        rawText = fullEmail.text || '';
        rawHtml = fullEmail.html || '';
      }
    }

    const rawSender =
      data.from ||
      data.sender ||
      data.sender_email ||
      data.envelope?.from ||
      data.headers?.from ||
      data.From ||
      '';

    const parsedFrom = parseDisplayNameAndEmail(rawSender);
    const senderEmail = parsedFrom.email;
    const senderName =
      data.from_name ||
      data.sender_name ||
      data.FromName ||
      parsedFrom.name ||
      'Customer';

    const subject =
      data.subject ||
      data.Subject ||
      data.headers?.subject ||
      'Incoming Email';

    const cleanMessage =
      (typeof rawText === 'string' && rawText.trim() ? rawText.trim() : '') ||
      stripHtmlToText(typeof rawHtml === 'string' ? rawHtml : String(rawHtml || ''));

    if (!senderEmail && !cleanMessage) {
      return NextResponse.json({ error: 'Missing email content or sender.' }, { status: 400 });
    }

    await connectMongo();

    const created = await ContactMessage.create({
      name: String(senderName || 'Customer').trim().slice(0, 120) || 'Customer',
      email: String(senderEmail || '').trim().toLowerCase().slice(0, 254),
      phone: String(data.phone || '').trim().slice(0, 40),
      subject: String(subject || '(No Subject)').trim().slice(0, 200),
      message: String(cleanMessage || 'No message body provided.').slice(0, 20000),
      status: 'unread',
      source: 'inbound_email',
      meta: {
        receivedAt: new Date().toISOString(),
        to: Array.isArray(data.to) ? data.to.join(', ') : (data.to || data.To || data.recipient || null),
        emailId: resendEmailId,
        provider: payload?.type === 'email.received' ? 'resend_inbound' : 'webhook',
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Inbound email received and saved to Vestro Webmail Inbox.',
        id: String(created._id),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[InboundEmail] Webhook error:', err);
    return NextResponse.json({ error: err.message || 'Webhook processing failed.' }, { status: 500 });
  }
}
