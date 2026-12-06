import connectMongo from '@/lib/mongodb';
import { SiteConfig } from '@/lib/models';
import { SITE_URL } from '@/lib/siteSettings';

export const revalidate = 3600;

function parseRobotsRules(rawText) {
  const lines = String(rawText || '').split(/\r?\n/);
  const disallow = [];
  const allow = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const [keyPart, ...valParts] = line.split(':');
    const key = keyPart?.trim().toLowerCase();
    const val = valParts.join(':').trim();
    if (!val) continue;
    if (key === 'disallow') disallow.push(val);
    if (key === 'allow') allow.push(val);
  }

  return {
    allow: allow.length ? allow : ['/'],
    disallow: disallow.length
      ? disallow
      : ['/admin', '/admin/', '/api/', '/checkout', '/cart', '/profile', '/orders', '/settings', '/wishlist'],
  };
}

/**
 * Next.js App Router robots.txt generator
 * Automatically served at /robots.txt, backed by Admin SEO Manager directives.
 */
export default async function robots() {
  let savedText = '';
  if (process.env.NEXT_PHASE !== 'phase-production-build') {
    try {
      await connectMongo();
      const cfg = await SiteConfig.findOne({ key: 'default' }).lean();
      savedText = cfg?.robots_txt || '';
    } catch { }
  }

  const { allow, disallow } = parseRobotsRules(savedText);

  return {
    rules: [
      {
        userAgent: '*',
        allow,
        disallow,
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
