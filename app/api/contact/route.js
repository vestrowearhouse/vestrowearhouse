import { NextResponse } from 'next/server';
import connectMongo from '@/lib/mongodb';
import { ContactMessage } from '@/lib/models';
import { sendContactConfirmationEmail } from '@/lib/email';

export const dynamic = 'force-dynamic';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid request payload.' }, { status: 400 });
    }

    const name = String(body.name || '').trim().slice(0, 120);
    const email = String(body.email || '').trim().toLowerCase().slice(0, 180);
    const phone = String(body.phone || '').trim().slice(0, 30);
    const subject = String(body.subject || 'Website Contact Inquiry').trim().slice(0, 200);
    const message = String(body.message || '').trim().slice(0, 4000);

    if (!name) {
      return NextResponse.json({ success: false, error: 'Please enter your name.' }, { status: 400 });
    }
    if (!email && !phone) {
      return NextResponse.json({ success: false, error: 'Please provide an email address or phone number.' }, { status: 400 });
    }
    if (email && !EMAIL_RE.test(email)) {
      return NextResponse.json({ success: false, error: 'Please enter a valid email address.' }, { status: 400 });
    }
    if (message.length < 5) {
      return NextResponse.json({ success: false, error: 'Please write a message (at least 5 characters).' }, { status: 400 });
    }

    await connectMongo();
    const created = await ContactMessage.create({
      name,
      email,
      phone,
      subject,
      message,
      status: 'unread',
      source: 'contact_form',
    });

    if (email) {
      sendContactConfirmationEmail(email, { name, subject }).catch((emailErr) =>
        console.warn('[Contact] Confirmation email warning:', emailErr?.message || emailErr)
      );
    }

    return NextResponse.json(
      {
        success: true,
        id: String(created._id),
        message: 'Thank you! Your message has been received. Our team will contact you shortly.',
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[Contact] POST error:', error);
    return NextResponse.json(
      { success: false, error: 'Could not send your message right now. Please try again.' },
      { status: 500 }
    );
  }
}
