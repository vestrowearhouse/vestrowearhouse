import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { RouteRedirect, RouteErrorLog } from '@/lib/models';
import { validateInternalPath, detectLoopOrChain } from '@/lib/redirectHelpers';
import { clearCache } from '@/lib/api-cache';
import { logActivity } from '@/lib/logger';

export const dynamic = 'force-dynamic';

function serializeRedirect(doc) {
  return {
    id: String(doc._id),
    source_path: doc.source_path,
    destination_path: doc.destination_path,
    status_code: doc.status_code,
    enabled: doc.enabled !== false,
    hit_count: doc.hit_count || 0,
    last_hit_at: doc.last_hit_at ? new Date(doc.last_hit_at).toISOString() : null,
    note: doc.note || '',
    created_by: doc.created_by || null,
    updated_by: doc.updated_by || null,
    created_at: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    updated_at: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

export async function GET(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    await connectMongo();
    const docs = await RouteRedirect.find({}).sort({ createdAt: -1 }).limit(200).lean();

    return NextResponse.json({
      success: true,
      redirects: (docs || []).map(serializeRedirect),
    });
  } catch (error) {
    console.error('Redirects GET error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load redirects' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
    }

    const srcCheck = validateInternalPath(body.source_path, { allowQuery: false, fieldName: 'source_path' });
    if (!srcCheck.valid) {
      return NextResponse.json({ success: false, error: srcCheck.error }, { status: 400 });
    }

    const destCheck = validateInternalPath(body.destination_path, { allowQuery: true, fieldName: 'destination_path' });
    if (!destCheck.valid) {
      return NextResponse.json({ success: false, error: destCheck.error }, { status: 400 });
    }

    const statusCode = parseInt(body.status_code, 10);
    if (![301, 302].includes(statusCode)) {
      return NextResponse.json({ success: false, error: 'status_code must be 301 or 302' }, { status: 400 });
    }

    await connectMongo();
    const existingAll = await RouteRedirect.find({}).lean();
    const dup = existingAll.find((r) => r.source_path === srcCheck.value);
    if (dup) {
      return NextResponse.json(
        { success: false, error: `A redirect rule already exists for "${srcCheck.value}". Edit or enable/disable it instead.` },
        { status: 409 }
      );
    }

    const graphCheck = detectLoopOrChain({
      sourcePath: srcCheck.value,
      destPath: destCheck.value,
      existingRedirects: existingAll,
    });
    if (!graphCheck.ok) {
      return NextResponse.json({ success: false, error: graphCheck.error }, { status: 400 });
    }

    const actor = admin.email || admin.name || String(admin.id || 'admin');
    const created = await RouteRedirect.create({
      source_path: srcCheck.value,
      destination_path: destCheck.value,
      status_code: statusCode,
      enabled: true,
      note: typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '',
      created_by: actor,
      updated_by: actor,
    });

    // Optionally mark matching 404 logs as resolved when admin creates a redirect from a 404
    if (body.resolveMatching404 !== false) {
      await RouteErrorLog.updateMany(
        {
          archived: { $ne: true },
          status_code: 404,
          $or: [{ path: srcCheck.value }, { normalized_path: srcCheck.value }],
        },
        {
          $set: {
            resolution_status: 'resolved',
            resolved_at: new Date(),
            resolved_by: `${actor} (redirect ${statusCode})`,
          },
        }
      ).catch(() => {});
    }

    clearCache('telemetry:redirects:v1');

    await logActivity({
      action: 'PAGE_REDIRECT_CREATE',
      category: 'settings',
      severity: 'info',
      targetType: 'route_redirect',
      targetId: String(created._id),
      description: `Created HTTP ${statusCode} redirect: ${srcCheck.value} -> ${destCheck.value}`,
      afterData: {
        source_path: srcCheck.value,
        destination_path: destCheck.value,
        status_code: statusCode,
        enabled: true,
      },
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, redirect: serializeRedirect(created) }, { status: 201 });
  } catch (error) {
    console.error('Redirects POST error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create redirect' }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const admin = await verifyAdminToken(request);
    if (!admin) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || !body.id || !/^[0-9a-f]{24}$/i.test(String(body.id))) {
      return NextResponse.json({ success: false, error: 'Valid redirect id is required' }, { status: 400 });
    }

    await connectMongo();
    const existing = await RouteRedirect.findById(body.id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Redirect rule not found' }, { status: 404 });
    }

    const beforeData = {
      source_path: existing.source_path,
      destination_path: existing.destination_path,
      status_code: existing.status_code,
      enabled: existing.enabled,
    };

    const nextEnabled = typeof body.enabled === 'boolean' ? body.enabled : existing.enabled;
    const nextDest =
      body.destination_path !== undefined
        ? validateInternalPath(body.destination_path, { allowQuery: true, fieldName: 'destination_path' })
        : { valid: true, value: existing.destination_path };

    if (!nextDest.valid) {
      return NextResponse.json({ success: false, error: nextDest.error }, { status: 400 });
    }

    const nextCode =
      body.status_code !== undefined ? parseInt(body.status_code, 10) : existing.status_code;
    if (![301, 302].includes(nextCode)) {
      return NextResponse.json({ success: false, error: 'status_code must be 301 or 302' }, { status: 400 });
    }

    if (nextEnabled) {
      const allRules = await RouteRedirect.find({}).lean();
      const graphCheck = detectLoopOrChain({
        sourcePath: existing.source_path,
        destPath: nextDest.value,
        existingRedirects: allRules,
        ignoreId: existing._id,
      });
      if (!graphCheck.ok) {
        return NextResponse.json({ success: false, error: graphCheck.error }, { status: 400 });
      }
    }

    const actor = admin.email || admin.name || String(admin.id || 'admin');
    existing.destination_path = nextDest.value;
    existing.status_code = nextCode;
    existing.enabled = nextEnabled;
    if (typeof body.note === 'string') existing.note = body.note.trim().slice(0, 300);
    existing.updated_by = actor;
    await existing.save();

    clearCache('telemetry:redirects:v1');

    await logActivity({
      action: 'PAGE_REDIRECT_UPDATE',
      category: 'settings',
      severity: 'info',
      targetType: 'route_redirect',
      targetId: String(existing._id),
      description: `${nextEnabled ? 'Enabled/updated' : 'Disabled'} HTTP ${nextCode} redirect: ${existing.source_path} -> ${existing.destination_path}`,
      beforeData,
      afterData: {
        source_path: existing.source_path,
        destination_path: existing.destination_path,
        status_code: existing.status_code,
        enabled: existing.enabled,
      },
      req: request,
    }).catch(() => {});

    return NextResponse.json({ success: true, redirect: serializeRedirect(existing) });
  } catch (error) {
    console.error('Redirects PATCH error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update redirect' }, { status: 500 });
  }
}
