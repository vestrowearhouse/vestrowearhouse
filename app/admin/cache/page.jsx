'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  FolderTree,
  Globe,
  HardDrive,
  History,
  Image as ImageIcon,
  Link2,
  Loader2,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  X,
  XCircle,
  Zap,
} from 'lucide-react';

const QUICK_SCOPE_CARDS = [
  { id: 'products', label: 'Products', desc: 'Shop, New Drops & Flash Sale', Icon: ShoppingBag },
  { id: 'categories', label: 'Categories', desc: 'Category tree, slugs & menus', Icon: FolderTree },
  { id: 'banners', label: 'Banners', desc: 'Hero sliders & homepage promos', Icon: ImageIcon },
  { id: 'pages', label: 'Pages', desc: 'About, Policy & CMS routes', Icon: FileText },
  { id: 'seo', label: 'SEO', desc: 'Sitemap, Robots & Redirects', Icon: Search },
  { id: 'settings', label: 'Settings', desc: 'Store metadata & global layout', Icon: Settings },
];

function formatDhakaTime(iso) {
  if (!iso) return 'Never cleared';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function CachePage() {
  const [statusData, setStatusData] = useState(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState('');

  // History filters
  const [historySearchInput, setHistorySearchInput] = useState('');
  const [historyQ, setHistoryQ] = useState('');
  const [historyStatus, setHistoryStatus] = useState('all');
  const [historyFrom, setHistoryFrom] = useState('');
  const [historyTo, setHistoryTo] = useState('');
  const [historyPage, setHistoryPage] = useState(1);

  // Active execution & cooldowns
  const [runningKey, setRunningKey] = useState(null); // e.g. 'clear_path', 'quick:products', 'purge_product', 'purge_urls', 'clear_all'
  const [cooldowns, setCooldowns] = useState({
    clear_all: 0,
    clear_path: 0,
    quick_purge: 0,
    purge_product: 0,
    purge_urls: 0,
  });

  // Single product search
  const [productQuery, setProductQuery] = useState('');
  const [productResults, setProductResults] = useState([]);
  const [productSearching, setProductSearching] = useState(false);
  const [productSearchError, setProductSearchError] = useState('');

  // Custom URLs
  const [customUrlsInput, setCustomUrlsInput] = useState('');
  const [customUrlsError, setCustomUrlsError] = useState('');

  // Auto-purge setting saving
  const [savingAutoPurge, setSavingAutoPurge] = useState(false);

  // Danger Zone confirmation modal & toast
  const [confirmPurgeAllOpen, setConfirmPurgeAllOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((type, text, retryPayload = null) => {
    setToast({ id: Date.now(), type, text, retryPayload });
  }, []);

  useEffect(() => {
    if (!toast || toast.type !== 'success') return;
    const t = setTimeout(() => {
      setToast((curr) => (curr?.id === toast.id ? null : curr));
    }, 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const fetchCacheStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError('');
    try {
      const qs = new URLSearchParams({
        historyQ,
        historyStatus,
        historyFrom,
        historyTo,
        historyPage: String(historyPage),
        historyLimit: '12',
      });
      const res = await fetch(`/api/admin/cache?${qs.toString()}`, { credentials: 'include' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Failed to load cache status (HTTP ${res.status})`);
      }
      setStatusData(data);
      setCooldowns((prev) => ({
        ...prev,
        ...(data.cooldown || {}),
      }));
    } catch (err) {
      setStatusError(err?.message || 'Unable to connect to cache status API.');
    } finally {
      setStatusLoading(false);
    }
  }, [historyQ, historyStatus, historyFrom, historyTo, historyPage]);

  useEffect(() => {
    fetchCacheStatus();
  }, [fetchCacheStatus]);

  // Cooldown ticker
  useEffect(() => {
    const anyActive = Object.values(cooldowns).some((v) => v > 0);
    if (!anyActive) return;
    const timer = setInterval(() => {
      setCooldowns((prev) => {
        const next = {};
        for (const [k, v] of Object.entries(prev)) {
          next[k] = Math.max(0, v - 1);
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldowns]);

  // Escape key closes Purge All modal
  useEffect(() => {
    if (!confirmPurgeAllOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && runningKey !== 'clear_all') {
        setConfirmPurgeAllOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmPurgeAllOpen, runningKey]);

  const executePurge = async (payload, keyLabel) => {
    if (runningKey) return;
    setRunningKey(keyLabel);

    try {
      const res = await fetch('/api/admin/cache', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        if (res.status === 429 && data?.retryAfter) {
          setCooldowns((prev) => ({
            ...prev,
            [payload.action]: Math.max(prev[payload.action] || 0, Number(data.retryAfter)),
          }));
        }
        const errMsg = data?.error || `Cache action failed (HTTP ${res.status}).`;
        if (payload.action === 'purge_urls') setCustomUrlsError(errMsg);
        showToast('error', errMsg, { payload, keyLabel });
        return;
      }

      if (data.cooldown) {
        setCooldowns((prev) => ({ ...prev, ...data.cooldown }));
      }
      if (payload.action === 'purge_urls') {
        setCustomUrlsInput('');
        setCustomUrlsError('');
      }
      setConfirmPurgeAllOpen(false);
      showToast('success', data.message || 'Cache refreshed successfully.');
      fetchCacheStatus();
    } catch {
      showToast(
        'error',
        'Network error while purging cache. Check your connection and retry.',
        { payload, keyLabel }
      );
    } finally {
      setRunningKey(null);
    }
  };

  const handleSearchProducts = async (e) => {
    e?.preventDefault?.();
    const q = productQuery.trim();
    if (!q) {
      setProductResults([]);
      setProductSearchError('Enter a product name or SKU to search.');
      return;
    }
    setProductSearching(true);
    setProductSearchError('');
    try {
      const res = await fetch(`/api/admin/cache?searchProduct=${encodeURIComponent(q)}`, {
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Product search failed');
      }
      setProductResults(data.products || []);
      if ((data.products || []).length === 0) {
        setProductSearchError(`No products found matching "${q}".`);
      }
    } catch (err) {
      setProductSearchError(err?.message || 'Failed to search products');
    } finally {
      setProductSearching(false);
    }
  };

  const handleCustomUrlsSubmit = (e) => {
    e.preventDefault();
    setCustomUrlsError('');
    const lines = customUrlsInput
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      setCustomUrlsError('Enter at least one path (e.g. /shop) or full URL from your domain.');
      return;
    }
    executePurge({ action: 'purge_urls', urls: lines }, 'purge_urls');
  };

  const handleToggleAutoPurge = async () => {
    if (savingAutoPurge || !canPurge) return;
    const nextVal = !(statusData?.settings?.autoPurgeEnabled !== false);
    setSavingAutoPurge(true);
    try {
      const res = await fetch('/api/admin/cache', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ autoPurgeEnabled: nextVal }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Failed to save auto-purge setting');
      }
      showToast('success', data.message);
      fetchCacheStatus();
    } catch (err) {
      showToast('error', err?.message || 'Could not update auto-purge setting');
    } finally {
      setSavingAutoPurge(false);
    }
  };

  const canPurge = statusData?.permissions?.canPurge ?? true;
  const lastCleared = statusData?.lastCleared || null;
  const stats24h = statusData?.stats24h || { total: 0, success: 0, failed: 0, totalAllTime: 0 };
  const mem = statusData?.memoryCache || null;
  const autoPurgeEnabled = statusData?.settings?.autoPurgeEnabled !== false;
  const historyItems = statusData?.history?.items || [];
  const historyPagination = statusData?.history?.pagination || {
    page: 1,
    limit: 12,
    total: 0,
    totalPages: 1,
  };

  const homepageDisabled = !canPurge || Boolean(runningKey) || cooldowns.clear_path > 0;
  const quickDisabled = !canPurge || Boolean(runningKey) || cooldowns.quick_purge > 0;
  const productPurgeDisabled = !canPurge || Boolean(runningKey) || cooldowns.purge_product > 0;
  const urlsPurgeDisabled = !canPurge || Boolean(runningKey) || cooldowns.purge_urls > 0;
  const purgeAllDisabled = !canPurge || Boolean(runningKey) || cooldowns.clear_all > 0;

  return (
    <div className="max-w-7xl mx-auto pt-6 space-y-6 pb-12">
      {/* Compact Heading */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black uppercase tracking-wider text-black">
            Cache Management
          </h1>
          <p className="text-sm text-neutral-600 mt-1">
            Control Next.js route revalidation, selective purges, automatic invalidation, and audit history.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchCacheStatus}
          disabled={statusLoading || Boolean(runningKey)}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-neutral-300 bg-white hover:border-black hover:bg-neutral-50 text-xs font-bold uppercase tracking-wider text-neutral-800 transition-all cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {/* Status Load Error Banner */}
      {statusError && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-rose-900">Could not load live cache status</p>
              <p className="text-xs text-rose-700 mt-0.5">{statusError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={fetchCacheStatus}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 focus-visible:ring-offset-2"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Read-only Role Notice */}
      {!statusLoading && statusData && !canPurge && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-3 text-sm text-amber-900">
          <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0" />
          <span>
            Your role (<strong className="uppercase">{statusData.permissions?.role}</strong>) has read-only access. Only Super Admins and Editors can purge caches or change settings.
          </span>
        </div>
      )}

      {/* 1. Status Cards */}
      <section aria-label="Cache status overview">
        {statusLoading && !statusData ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="bg-white rounded-2xl p-5 border border-neutral-200 shadow-sm animate-pulse space-y-3"
              >
                <div className="h-3 w-28 bg-neutral-200 rounded" />
                <div className="h-6 w-44 bg-neutral-200 rounded" />
                <div className="h-3 w-36 bg-neutral-100 rounded" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl p-5 border border-neutral-200 shadow-sm hover:border-black transition-all duration-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                  Last Cache Clear
                </span>
                <Clock className="w-4 h-4 text-neutral-700" />
              </div>
              <p className="text-base font-black text-black leading-snug">
                {lastCleared ? formatDhakaTime(lastCleared.timestamp) : 'No purges recorded yet'}
              </p>
              <p className="text-xs text-neutral-600 mt-1.5">
                {lastCleared ? (
                  <>
                    Cleared by <strong className="text-black">{lastCleared.actor_name}</strong> ·{' '}
                    <span className="font-medium text-neutral-700 truncate">
                      {lastCleared.target === '/*' ? 'Global Site' : lastCleared.target}
                    </span>
                  </>
                ) : (
                  'Run Refresh Homepage or a quick purge to record your first audit entry.'
                )}
              </p>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-neutral-200 shadow-sm hover:border-black transition-all duration-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                  Purge Activity (24h)
                </span>
                <Activity className="w-4 h-4 text-neutral-700" />
              </div>
              <div className="flex items-baseline gap-2">
                <p className="text-2xl font-black text-black">{stats24h.total}</p>
                <span className="text-xs font-semibold text-neutral-600">
                  ({stats24h.success} success · {stats24h.failed} failed)
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="text-neutral-600">{stats24h.totalAllTime} total recorded events</span>
                <Link
                  href="/admin/activity-logs?category=database"
                  className="font-bold text-black hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black rounded px-1 -mr-1"
                >
                  Activity Logs →
                </Link>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-neutral-200 shadow-sm hover:border-black transition-all duration-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                  Instance API Cache
                </span>
                <HardDrive className="w-4 h-4 text-neutral-700" />
              </div>
              <p className="text-2xl font-black text-black">
                {mem ? `${mem.entriesCount} / ${mem.maxEntries}` : '—'}
                <span className="text-xs font-bold text-neutral-600 ml-1.5">keys</span>
              </p>
              <p className="text-xs text-neutral-600 mt-1.5">
                {mem && (mem.hits > 0 || mem.misses > 0)
                  ? `Instance hits: ${mem.hits} · misses: ${mem.misses}${mem.hitRate !== null ? ` (${mem.hitRate}%)` : ''}`
                  : 'Live in-memory entries on current server instance'}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 2. Quick Actions & Single Product Refresh */}
      <section aria-label="Quick cache actions" className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm space-y-6">
        {/* Primary Homepage CTA */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-6 border-b border-neutral-200">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 bg-black text-white rounded-xl flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-black uppercase tracking-wider text-black text-sm">
                Quick Actions — Storefront Sections
              </h2>
              <p className="text-sm text-neutral-600 mt-1">
                Refresh the homepage first after banner or drop changes, or clear individual catalog and content scopes below.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => executePurge({ action: 'clear_path', path: '/' }, 'clear_path')}
            disabled={homepageDisabled}
            className="w-full md:w-auto shrink-0 py-3 px-6 bg-black hover:bg-neutral-800 text-white font-bold uppercase tracking-wider text-xs rounded-xl flex justify-center items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
          >
            {runningKey === 'clear_path' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Refreshing Homepage...
              </>
            ) : cooldowns.clear_path > 0 ? (
              <>
                <Clock className="w-4 h-4" />
                Cooldown ({cooldowns.clear_path}s)
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" />
                Refresh Homepage
              </>
            )}
          </button>
        </div>

        {/* Section Quick Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {QUICK_SCOPE_CARDS.map(({ id, label, desc, Icon }) => {
            const key = `quick:${id}`;
            const isRunning = runningKey === key;
            return (
              <button
                key={id}
                type="button"
                disabled={quickDisabled}
                onClick={() => executePurge({ action: 'quick_purge', scope: id }, key)}
                className="group text-left p-4 rounded-xl border border-neutral-200 hover:border-black bg-neutral-50/40 hover:bg-white transition-all duration-200 flex items-center justify-between gap-3 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-white border border-neutral-200 group-hover:border-black text-black flex items-center justify-center shrink-0 transition-colors">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-black">{label}</p>
                    <p className="text-xs text-neutral-600 mt-0.5 truncate">{desc}</p>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-bold uppercase tracking-wider text-neutral-700 group-hover:text-black inline-flex items-center gap-1">
                  {isRunning ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : cooldowns.quick_purge > 0 ? (
                    `${cooldowns.quick_purge}s`
                  ) : (
                    'Refresh'
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Single Product Search & Purge */}
        <div className="pt-5 border-t border-neutral-200 space-y-3">
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-black flex items-center gap-2">
              <Package className="w-4 h-4" />
              Refresh Single Product by Name or SKU
            </h3>
            <p className="text-xs text-neutral-600 mt-0.5">
              Search a product to invalidate only its `/product/&lt;slug&gt;` route, linked category, and product API keys.
            </p>
          </div>

          <form onSubmit={handleSearchProducts} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder="Search product name or SKU (e.g. Classic Hoodie or VWH-HD-01)..."
                className="w-full pl-10 pr-3 py-2.5 text-sm border border-neutral-300 rounded-xl bg-white text-black placeholder:text-neutral-500 focus:outline-none focus:border-black focus-visible:ring-2 focus-visible:ring-black"
              />
            </div>
            <button
              type="submit"
              disabled={productSearching}
              className="px-5 py-2.5 rounded-xl border border-black bg-white hover:bg-black hover:text-white text-black text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
            >
              {productSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              Find Product
            </button>
          </form>

          {productSearchError && (
            <p className="text-xs font-medium text-neutral-600">{productSearchError}</p>
          )}

          {productResults.length > 0 && (
            <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-xl overflow-hidden bg-neutral-50/40">
              {productResults.map((p) => (
                <div
                  key={p.id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white hover:bg-neutral-50 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-black truncate">{p.name}</p>
                    <p className="text-xs text-neutral-600 mt-0.5 truncate">
                      SKU: <span className="font-semibold text-neutral-800">{p.sku || 'N/A'}</span> · Route:{' '}
                      <code className="text-xs bg-neutral-100 px-1.5 py-0.5 rounded">/product/{p.slug}</code>
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={productPurgeDisabled}
                    onClick={() =>
                      executePurge(
                        { action: 'purge_product', productId: p.id },
                        `purge_product:${p.id}`
                      )
                    }
                    className="shrink-0 px-4 py-2 rounded-lg bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
                  >
                    {runningKey === `purge_product:${p.id}` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : cooldowns.purge_product > 0 ? (
                      `Wait ${cooldowns.purge_product}s`
                    ) : (
                      <>
                        <RefreshCw className="w-3.5 h-3.5" />
                        Refresh Product
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 3. Custom URL Purge */}
      <section aria-label="Custom URL Purge" className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm space-y-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 bg-neutral-100 border border-neutral-200 text-black rounded-xl flex items-center justify-center shrink-0">
            <Link2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-black uppercase tracking-wider text-black text-sm">
              Custom URL Purge
            </h2>
            <p className="text-sm text-neutral-600 mt-1">
              Purge one or multiple specific URLs or relative paths (one per line or comma-separated, max 25). Only your own storefront domain and valid paths starting with <code className="bg-neutral-100 px-1 rounded">/</code> are accepted by the server.
            </p>
          </div>
        </div>

        <form onSubmit={handleCustomUrlsSubmit} className="space-y-3">
          <textarea
            rows={3}
            value={customUrlsInput}
            onChange={(e) => {
              setCustomUrlsInput(e.target.value);
              if (customUrlsError) setCustomUrlsError('');
            }}
            placeholder={'/shop\n/category/hoodies\nhttps://www.vestrowearhouse.com/product/oversized-tee'}
            className="w-full p-3.5 text-sm border border-neutral-300 rounded-xl bg-white text-black placeholder:text-neutral-500 font-mono focus:outline-none focus:border-black focus-visible:ring-2 focus-visible:ring-black"
          />

          {customUrlsError && (
            <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {customUrlsError}
            </p>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs text-neutral-600">
              External domains and malformed URLs are rejected server-side.
            </span>

            <button
              type="submit"
              disabled={urlsPurgeDisabled}
              className="px-5 py-2.5 rounded-xl bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
            >
              {runningKey === 'purge_urls' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Purging URLs...
                </>
              ) : cooldowns.purge_urls > 0 ? (
                <>
                  <Clock className="w-4 h-4" />
                  Cooldown ({cooldowns.purge_urls}s)
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  Purge Custom URLs
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* 4. Auto Purge Settings */}
      <section aria-label="Auto Purge Settings" className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 bg-neutral-100 border border-neutral-200 text-black rounded-xl flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-black uppercase tracking-wider text-black text-sm">
                Automatic Affected-Page Purge
              </h2>
              <p className="text-sm text-neutral-600 mt-1">
                Automatically clear only the impacted product, category, banner, CMS page, or SEO caches when catalog or storefront content is edited.
              </p>
              {statusData?.settings?.updatedAt && (
                <p className="text-xs text-neutral-600 mt-1">
                  Last updated by <strong className="text-black">{statusData.settings.updatedBy || 'Admin'}</strong> on{' '}
                  {formatDhakaTime(statusData.settings.updatedAt)}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={autoPurgeEnabled}
            disabled={!canPurge || savingAutoPurge || statusLoading}
            onClick={handleToggleAutoPurge}
            className={`shrink-0 inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl border text-xs font-bold uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 ${
              autoPurgeEnabled
                ? 'bg-black text-white border-black hover:bg-neutral-800'
                : 'bg-neutral-100 text-neutral-700 border-neutral-300 hover:border-black'
            }`}
          >
            {savingAutoPurge ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  autoPurgeEnabled ? 'bg-emerald-400' : 'bg-neutral-400'
                }`}
              />
            )}
            {autoPurgeEnabled ? 'Auto-Purge Enabled' : 'Auto-Purge Paused'}
          </button>
        </div>
      </section>

      {/* 5. Purge History Table */}
      <section aria-label="Purge History" className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-neutral-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <History className="w-5 h-5 text-black" />
              <h2 className="font-black uppercase tracking-wider text-black text-sm">
                Purge History
              </h2>
            </div>
            <span className="text-xs font-semibold text-neutral-600">
              Showing {historyItems.length} of {historyPagination.total} recorded events (Asia/Dhaka)
            </span>
          </div>

          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setHistoryQ(historySearchInput);
                setHistoryPage(1);
              }}
              className="lg:col-span-2 flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearchInput}
                  onChange={(e) => setHistorySearchInput(e.target.value)}
                  placeholder="Search target URL, admin, scope..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-neutral-300 rounded-xl bg-white text-black placeholder:text-neutral-500 focus:outline-none focus:border-black focus-visible:ring-2 focus-visible:ring-black"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
              >
                Filter
              </button>
            </form>

            <select
              aria-label="Filter purge history by status"
              value={historyStatus}
              onChange={(e) => {
                setHistoryStatus(e.target.value);
                setHistoryPage(1);
              }}
              className="px-3 py-2 text-xs font-semibold border border-neutral-300 rounded-xl bg-white text-black focus:outline-none focus:border-black focus-visible:ring-2 focus-visible:ring-black"
            >
              <option value="all">All Statuses</option>
              <option value="success">Success Only</option>
              <option value="failed">Failed Only</option>
            </select>

            <input
              type="date"
              aria-label="History from date"
              value={historyFrom}
              onChange={(e) => {
                setHistoryFrom(e.target.value);
                setHistoryPage(1);
              }}
              className="px-3 py-2 text-xs border border-neutral-300 rounded-xl bg-white text-black focus:outline-none focus:border-black focus-visible:ring-2 focus-visible:ring-black"
            />

            <div className="flex gap-2">
              <input
                type="date"
                aria-label="History to date"
                value={historyTo}
                onChange={(e) => {
                  setHistoryTo(e.target.value);
                  setHistoryPage(1);
                }}
                className="flex-1 px-3 py-2 text-xs border border-neutral-300 rounded-xl bg-white text-black focus:outline-none focus:border-black focus-visible:ring-2 focus-visible:ring-black"
              />
              {(historyQ || historyStatus !== 'all' || historyFrom || historyTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setHistorySearchInput('');
                    setHistoryQ('');
                    setHistoryStatus('all');
                    setHistoryFrom('');
                    setHistoryTo('');
                    setHistoryPage(1);
                  }}
                  title="Clear filters"
                  className="px-2.5 py-2 rounded-xl border border-neutral-300 text-xs font-bold text-neutral-700 hover:border-black hover:text-black cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {statusLoading && !statusData ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs font-bold text-neutral-600">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading purge history...
          </div>
        ) : historyItems.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <History className="w-8 h-8 text-neutral-400 mx-auto" />
            <p className="text-sm font-bold text-black">No purge events match your filters</p>
            <p className="text-xs text-neutral-600">
              Try clearing search filters or execute a quick purge above.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-xs font-bold uppercase tracking-wider text-neutral-600">
                    <th className="py-3 px-4">Time (Dhaka)</th>
                    <th className="py-3 px-4">Admin / Trigger</th>
                    <th className="py-3 px-4">Action / Scope</th>
                    <th className="py-3 px-4">Target</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {historyItems.map((evt) => (
                    <tr key={evt.id} className="hover:bg-neutral-50/70 transition-colors">
                      <td className="py-3.5 px-4 whitespace-nowrap text-neutral-700 font-medium">
                        {formatDhakaTime(evt.timestamp)}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-black">{evt.actor_name}</p>
                        <p className="text-[11px] text-neutral-600 uppercase">{evt.actor_role}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="inline-block px-2 py-0.5 rounded-md bg-neutral-100 border border-neutral-200 font-bold text-neutral-800 uppercase text-[11px]">
                          {evt.action}
                        </span>
                        <span className="ml-1.5 text-neutral-600 capitalize">{evt.scope}</span>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <p className="text-neutral-800 font-medium truncate" title={evt.target}>
                          {evt.target || '/'}
                        </p>
                        {evt.error && (
                          <p className="text-[11px] text-red-700 mt-0.5 truncate" title={evt.error}>
                            {evt.error}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase border ${
                            evt.status === 'success'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-red-50 text-red-800 border-red-200'
                          }`}
                        >
                          {evt.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-neutral-700 tabular-nums">
                        {evt.duration_ms} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards (<768px) */}
            <div className="md:hidden divide-y divide-neutral-200">
              {historyItems.map((evt) => (
                <div key={evt.id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-black">{evt.actor_name}</span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold uppercase border ${
                        evt.status === 'success'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-red-50 text-red-800 border-red-200'
                      }`}
                    >
                      {evt.status}
                    </span>
                  </div>
                  <p className="text-neutral-700 font-medium break-all">{evt.target || '/'}</p>
                  <div className="flex items-center justify-between text-[11px] text-neutral-600">
                    <span>{evt.action} · {evt.scope}</span>
                    <span>{formatDhakaTime(evt.timestamp)}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Pagination */}
        {historyPagination.totalPages > 1 && (
          <div className="px-4 py-3 border-t border-neutral-200 flex items-center justify-between text-xs">
            <span className="text-neutral-600 font-medium">
              Page {historyPagination.page} of {historyPagination.totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                disabled={historyPagination.page <= 1}
                aria-label="Previous history page"
                className="p-1.5 rounded-lg border border-neutral-300 disabled:opacity-40 hover:border-black cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setHistoryPage((p) => Math.min(historyPagination.totalPages, p + 1))}
                disabled={historyPagination.page >= historyPagination.totalPages}
                aria-label="Next history page"
                className="p-1.5 rounded-lg border border-neutral-300 disabled:opacity-40 hover:border-black cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 6. Danger Zone — Purge All */}
      <section
        aria-label="Danger Zone"
        className="bg-red-50/40 rounded-2xl p-6 border border-red-200 hover:border-red-400 transition-all duration-200"
      >
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 bg-red-600 text-white rounded-xl flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <span className="inline-block text-[11px] font-black uppercase tracking-[0.14em] text-red-700 mb-0.5">
                Danger Zone
              </span>
              <h2 className="font-black uppercase tracking-wider text-black text-sm">
                Purge Entire Site Cache
              </h2>
              <p className="text-sm text-neutral-700 mt-1">
                Invalidates every cached route and clears all in-memory API entries. Visitors may experience slower page loads briefly while caches rebuild ({statusData?.limits?.cooldownSeconds?.clear_all ?? 30}s server cooldown).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setConfirmPurgeAllOpen(true)}
            disabled={purgeAllDisabled}
            className="w-full md:w-auto shrink-0 py-3 px-5 bg-red-600 hover:bg-red-700 text-white font-bold uppercase tracking-wider text-xs rounded-xl flex justify-center items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
          >
            {runningKey === 'clear_all' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Purging All...
              </>
            ) : cooldowns.clear_all > 0 ? (
              <>
                <Clock className="w-4 h-4" />
                Cooldown ({cooldowns.clear_all}s)
              </>
            ) : (
              <>
                <Trash2 className="w-4 h-4" />
                Purge All Cache
              </>
            )}
          </button>
        </div>
      </section>

      {/* Confirmation Modal for Purge All */}
      {confirmPurgeAllOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="purge-all-modal-title"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => {
            if (runningKey !== 'clear_all') setConfirmPurgeAllOpen(false);
          }}
        >
          <div
            className="bg-white rounded-2xl border border-neutral-200 shadow-2xl max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 bg-red-50 border-b border-red-200 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h3 id="purge-all-modal-title" className="text-base font-black uppercase tracking-wider text-black">
                  Confirm Full Cache Purge
                </h3>
                <p className="text-xs font-semibold text-red-700 mt-0.5">
                  High-impact storefront operation
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmPurgeAllOpen(false)}
                disabled={runningKey === 'clear_all'}
                aria-label="Close confirmation dialog"
                className="p-1 text-neutral-600 hover:text-black rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-sm text-neutral-700 leading-relaxed">
                This will purge cached routes across the entire site and clear all in-memory API responses.{' '}
                <strong className="text-black">
                  The storefront may feel temporarily slow for visitors for a short time
                </strong>{' '}
                while fresh pages regenerate from the database.
              </p>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmPurgeAllOpen(false)}
                  disabled={runningKey === 'clear_all'}
                  className="px-4 py-2.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-bold uppercase tracking-wider text-neutral-800 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => executePurge({ action: 'clear_all', path: '/*' }, 'clear_all')}
                  disabled={runningKey === 'clear_all'}
                  className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
                >
                  {runningKey === 'clear_all' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Purging Cache...
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4" />
                      Yes, Purge All Cache
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification with Retry */}
      {toast && (
        <div
          role={toast.type === 'error' ? 'alert' : 'status'}
          className={`fixed bottom-5 right-5 z-50 max-w-md w-[calc(100vw-2.5rem)] sm:w-auto rounded-2xl border shadow-xl p-4 flex items-start gap-3 transition-all ${
            toast.type === 'success'
              ? 'bg-white border-emerald-300 text-neutral-900'
              : 'bg-white border-red-300 text-neutral-900'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          )}

          <div className="flex-1 min-w-0">
            <p className="text-xs font-black uppercase tracking-wider text-black">
              {toast.type === 'success' ? 'Cache Updated' : 'Cache Action Failed'}
            </p>
            <p className="text-xs text-neutral-700 mt-0.5 break-words">{toast.text}</p>

            {toast.type === 'error' && toast.retryPayload && (
              <button
                type="button"
                disabled={Boolean(runningKey)}
                onClick={() => executePurge(toast.retryPayload.payload, toast.retryPayload.keyLabel)}
                className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-black hover:bg-neutral-800 text-white text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
              >
                <RotateCcw className="w-3 h-3" />
                Retry
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="p-1 text-neutral-500 hover:text-black rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
