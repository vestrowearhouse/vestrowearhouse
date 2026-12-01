import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { Page } from '@/lib/models';
import { serializePage, slugifyPage, PAGE_EDITABLE_FIELDS } from '@/lib/pageSerializer';
import { autoPurgeAffected } from '@/lib/cacheManager';

export const dynamic = 'force-dynamic';

const OBJECT_ID_RE = /^[0-9a-f]{24}$/i;

// GET /api/admin/pages/[id]
export async function GET(request, { params }) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { id } = params;
    if (!OBJECT_ID_RE.test(String(id || ''))) {
      return NextResponse.json({ error: 'Invalid page ID' }, { status: 400 });
    }

    await connectMongo();

    const doc = await Page.findById(id).lean();
    if (!doc) {
      return NextResponse.json({ error: 'Page not found' }, { status: 404 });
    }

    return NextResponse.json({ page: serializePage(doc) });
  } catch (error) {
    console.error('Fetch page error:', error);
    return NextResponse.json({ error: 'Failed to fetch page' }, { status: 500 });
  }
}

// PATCH /api/admin/pages/[id] — update page details or toggle status
export async function PATCH(request, { params }) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { id } = params;
    if (!OBJECT_ID_RE.test(String(id || ''))) {
      return NextResponse.json({ error: 'Invalid page ID' }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));

    const patch = {};
    for (const field of PAGE_EDITABLE_FIELDS) {
      if (body[field] !== undefined) patch[field] = body[field];
    }
    if (typeof patch.slug === 'string') patch.slug = slugifyPage(patch.slug);
    if (!Object.keys(patch).length) {
      return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
    }

    await connectMongo();

    // A slug change must not collide with another page.
    if (patch.slug) {
      const clash = await Page.findOne({ slug: patch.slug, _id: { $ne: id } }).lean();
      if (clash) {
        return NextResponse.json(
          { error: `The URL slug "${patch.slug}" is already used by another page.` },
          { status: 409 }
        );
      }
    }

    const updated = await Page.findByIdAndUpdate(
      id,
      { $set: patch },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) {
      return NextResponse.json({ error: 'Page not found' }, { status: 404 });
    }

    await autoPurgeAffected({
      entityType: 'page',
      pageSlug: updated.slug || '',
      reason: 'page_patch',
      request,
    }).catch(() => {});

    return NextResponse.json({ success: true, page: serializePage(updated) });
  } catch (error) {
    console.error('Update page error:', error);
    return NextResponse.json({ error: 'Failed to update page' }, { status: 500 });
  }
}

export async function PUT(request, context) {
  return PATCH(request, context);
}

// DELETE /api/admin/pages/[id]
export async function DELETE(request, { params }) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { id } = params;
    if (!OBJECT_ID_RE.test(String(id || ''))) {
      return NextResponse.json({ error: 'Invalid page ID' }, { status: 400 });
    }

    await connectMongo();

    const deleted = await Page.findByIdAndDelete(id).lean();
    if (!deleted) {
      return NextResponse.json({ error: 'Page not found' }, { status: 404 });
    }

    await autoPurgeAffected({
      entityType: 'page',
      pageSlug: deleted.slug || '',
      reason: 'page_delete',
      request,
    }).catch(() => {});

    return NextResponse.json({ success: true, message: 'Page deleted successfully' });
  } catch (error) {
    console.error('Delete page error:', error);
    return NextResponse.json({ error: 'Failed to delete page' }, { status: 500 });
  }
}
