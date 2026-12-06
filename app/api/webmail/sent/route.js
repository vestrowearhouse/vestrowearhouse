import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { SentEmail } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Unauthorized. Admin access required.' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit'), 10) || 100, 1), 300);

    await connectMongo();
    const docs = await SentEmail.find({}).sort({ createdAt: -1 }).limit(limit).lean();

    const sent = (docs || []).map((doc) => ({
      id: String(doc._id),
      to: doc.to || '',
      from: doc.from || 'support@vestrowearhouse.shop',
      subject: doc.subject || '(No Subject)',
      text: doc.text || '',
      messageId: doc.messageId || '',
      sentBy: doc.sentBy || 'admin',
      status: doc.status || 'sent',
      created_at: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    }));

    return NextResponse.json({ success: true, sent }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    console.error('[Webmail/Sent] GET error:', error);
    return NextResponse.json({ error: 'Failed to load sent emails' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Unauthorized. Admin access required.' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'Missing email id' }, { status: 400 });
    }

    await connectMongo();
    await SentEmail.findByIdAndDelete(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Webmail/Sent] DELETE error:', error);
    return NextResponse.json({ error: 'Failed to delete sent email log' }, { status: 500 });
  }
}
