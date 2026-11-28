'use client';

import { useEffect } from 'react';

const MAX_CLIENT_REPORTS_PER_SESSION = 6;
const DEDUPE_WINDOW_MS = 30000;

/**
 * ChunkErrorHandler & Global Client Error Reporter
 * - Reloads once cleanly when stale Next.js chunks fail after deployment
 * - Reports unhandled JS runtime errors & promise rejections to /api/telemetry/page-error (source: 'client')
 */
export default function ChunkErrorHandler() {
  useEffect(() => {
    const reportedCache = new Map();
    let sessionReportCount = 0;

    const sendClientError = (errorType, errorMessage, stackTrace) => {
      try {
        if (typeof window === 'undefined') return;
        const fullPath = `${window.location.pathname}${window.location.search || ''}`;
        if (!fullPath || fullPath.startsWith('/api/telemetry') || fullPath.startsWith('/api/admin/page-logs')) {
          return;
        }
        if (sessionReportCount >= MAX_CLIENT_REPORTS_PER_SESSION) return;

        // Ignore aborted fetches / benign ResizeObserver noise
        const msgStr = String(errorMessage || '');
        if (/AbortError|ResizeObserver loop|Script error\.?$/i.test(msgStr)) return;
        if (msgStr.includes('/api/telemetry/page-error')) return;

        const dedupeKey = `${fullPath}|${errorType}|${msgStr.slice(0, 120)}`;
        const now = Date.now();
        const prev = reportedCache.get(dedupeKey) || 0;
        if (now - prev < DEDUPE_WINDOW_MS) return;
        reportedCache.set(dedupeKey, now);
        sessionReportCount += 1;

        fetch('/api/telemetry/page-error', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: 'client',
            status_code: 500,
            method: 'GET',
            path: fullPath,
            error_type: String(errorType || 'ClientRuntimeError').slice(0, 80),
            error_message: msgStr.slice(0, 800),
            stack_trace: stackTrace ? String(stackTrace).slice(0, 3000) : null,
            referrer: document.referrer || null,
          }),
          keepalive: true,
        }).catch(() => {});
      } catch {
        // Never throw inside error reporter
      }
    };

    const handleError = (event) => {
      const error = event?.error || event?.reason;
      const fallbackMsg = event?.message || (typeof event?.reason === 'string' ? event.reason : '');
      const message = error?.message || fallbackMsg || 'Unhandled client error';
      const errorType = error?.name || (event?.type === 'unhandledrejection' ? 'UnhandledRejection' : 'RuntimeError');

      const isChunkError =
        error?.name === 'ChunkLoadError' ||
        message.includes('Loading chunk') ||
        message.includes('Failed to fetch dynamically imported module');

      sendClientError(isChunkError ? 'ChunkLoadError' : errorType, message, error?.stack || null);

      if (isChunkError) {
        const reloadKey = 'chunkErrorReload';
        const lastReload = sessionStorage.getItem(reloadKey);
        const now = Date.now();

        if (!lastReload || now - parseInt(lastReload, 10) > 30000) {
          sessionStorage.setItem(reloadKey, String(now));
          console.warn('[ChunkErrorHandler] Stale chunk detected — reloading for fresh build.');
          window.location.reload();
        }
      }
    };

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleError);

    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleError);
    };
  }, []);

  return null;
}
