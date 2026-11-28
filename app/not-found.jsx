'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Home, ShoppingBag } from 'lucide-react';

export default function NotFound() {
  useEffect(() => {
    try {
      if (typeof window === 'undefined') return;
      const fullPath = `${window.location.pathname}${window.location.search || ''}`;
      if (!fullPath || fullPath.startsWith('/api/telemetry') || fullPath.startsWith('/api/admin/page-logs')) {
        return;
      }

      fetch('/api/telemetry/page-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'page',
          status_code: 404,
          method: 'GET',
          path: fullPath,
          error_type: 'NotFound',
          error_message: 'Requested page URL was not found',
          referrer: document.referrer || null,
        }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Never break 404 UI
    }
  }, []);

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-20 bg-white">
      <div className="max-w-md w-full text-center">
        <span className="text-[11px] font-semibold tracking-[0.25em] text-neutral-400 uppercase block mb-3">
          Vestro Wear House
        </span>
        <div className="font-mono text-7xl font-extrabold text-neutral-900 tracking-tighter mb-4">
          404
        </div>
        <h1 className="text-xl md:text-2xl font-bold uppercase tracking-wider text-neutral-900 mb-2">
          Page Not Found
        </h1>
        <p className="text-xs md:text-sm text-neutral-500 mb-8 max-w-sm mx-auto">
          The page you are looking for doesn&apos;t exist or has been relocated in our archive.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
          <Link
            href="/shop"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 bg-black hover:bg-neutral-800 text-white font-bold text-xs uppercase tracking-widest rounded-lg transition-colors"
          >
            <ShoppingBag className="w-4 h-4" />
            Explore Collection
          </Link>
          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 bg-white hover:bg-neutral-50 text-neutral-900 font-bold text-xs uppercase tracking-widest rounded-lg border border-neutral-300 transition-colors"
          >
            <Home className="w-4 h-4" />
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
