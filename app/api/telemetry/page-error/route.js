import { NextResponse } from 'next/server';
import { handlePublicPageErrorPost } from '@/lib/pageLogger';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const { status, body } = await handlePublicPageErrorPost(request);
  return NextResponse.json(body, { status });
}
