'use client';

import React, { Suspense, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode,
  Filter,
  GitCompare,
  Layers,
  Pause,
  Pencil,
  Play,
  PlusCircle,
  RefreshCw,
  ScrollText,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';

const CATEGORIES = [
  { id: 'all', label: 'All Events' },
  { id: 'products', label: 'Products' },
  { id: 'orders', label: 'Orders' },
  { id: 'settings', label: 'Settings' },
  { id: 'database', label: 'Database' },
  { id: 'auth', label: 'Auth & Access' },
];

const DEFAULT_FILTERS = {
  category: 'all',
  range: 'all',
  from: '',
  to: '',
  actor: 'all',
  action: 'all',
  severity: 'all',
  status: 'all',
  q: '',
  sortBy: 'created_at',
  sortOrder: 'desc',
  page: 1,
  limit: 25,
};

function computeBeforeAfterRows(beforeData, afterData) {
  if (!beforeData && !afterData) return [];

  const flattenVal = (val) => {
    if (val === null || val === undefined) return '—';
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  };

  const beforeObj = beforeData && typeof beforeData === 'object' ? beforeData : {};
  const afterObj = afterData && typeof afterData === 'object' ? afterData : {};
  const keys = Array.from(new Set([...Object.keys(beforeObj), ...Object.keys(afterObj)]));

  const ignoreKeys = new Set(['updated_at', 'created_at', 'embedding']);
  return keys
    .filter((k) => !ignoreKeys.has(k))
    .map((key) => {
      const hasBefore = Object.prototype.hasOwnProperty.call(beforeObj, key);
      const hasAfter = Object.prototype.hasOwnProperty.call(afterObj, key);
      const oldRaw = hasBefore ? beforeObj[key] : undefined;
      const newRaw = hasAfter ? afterObj[key] : undefined;
      const oldStr = flattenVal(oldRaw);
      const newStr = flattenVal(newRaw);
      const changed = Boolean(beforeData && afterData) ? oldStr !== newStr : true;
      return { key, oldStr, newStr, changed };
    });
}

function ActivityLogsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Initialize state from non-sensitive URL query parameters
  const initialFromUrl = useMemo(() => ({
    category: searchParams.get('category') || DEFAULT_FILTERS.category,
    range: searchParams.get('range') || DEFAULT_FILTERS.range,
    from: searchParams.get('from') || DEFAULT_FILTERS.from,
    to: searchParams.get('to') || DEFAULT_FILTERS.to,
    actor: searchParams.get('actor') || DEFAULT_FILTERS.actor,
    action: searchParams.get('action') || DEFAULT_FILTERS.action,
    severity: searchParams.get('severity') || DEFAULT_FILTERS.severity,
    status: searchParams.get('status') || DEFAULT_FILTERS.status,
    q: searchParams.get('q') || DEFAULT_FILTERS.q,
    sortBy: searchParams.get('sortBy') || DEFAULT_FILTERS.sortBy,
    sortOrder: searchParams.get('sortOrder') || DEFAULT_FILTERS.sortOrder,
    page: Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1),
    limit: [25, 50, 100].includes(parseInt(searchParams.get('limit') || '25', 10))
      ? parseInt(searchParams.get('limit') || '25', 10)
      : 25,
  }), [searchParams]);

  const [filters, setFilters] = useState(initialFromUrl);
  const [searchInput, setSearchInput] = useState(initialFromUrl.q);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [summary, setSummary] = useState(null);
  const [categoryCounts, setCategoryCounts] = useState({});
  const [facets, setFacets] = useState({ actors: [], actions: [] });
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [selectedLog, setSelectedLog] = useState(null);
  const [showUnchangedDiff, setShowUnchangedDiff] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [pendingUpdate, setPendingUpdate] = useState(null);
  const [lastLiveSyncAt, setLastLiveSyncAt] = useState(null);

  const debounceRef = useRef(null);
  const tableScrollRef = useRef(null);
  const latestTopIdRef = useRef(null);
  const selectedLogRef = useRef(null);

  useEffect(() => {
    selectedLogRef.current = selectedLog;
  }, [selectedLog]);

  // Sync non-sensitive filter state into URL
  const syncUrl = useCallback(
    (next) => {
      const params = new URLSearchParams();
      if (next.category !== 'all') params.set('category', next.category);
      if (next.range !== 'all') params.set('range', next.range);
      if (next.range === 'custom' && next.from) params.set('from', next.from);
      if (next.range === 'custom' && next.to) params.set('to', next.to);
      if (next.actor !== 'all') params.set('actor', next.actor);
      if (next.action !== 'all') params.set('action', next.action);
      if (next.severity !== 'all') params.set('severity', next.severity);
      if (next.status !== 'all') params.set('status', next.status);
      if (next.q.trim()) params.set('q', next.q.trim());
      if (next.sortBy !== 'created_at') params.set('sortBy', next.sortBy);
      if (next.sortOrder !== 'desc') params.set('sortOrder', next.sortOrder);
      if (next.page > 1) params.set('page', String(next.page));
      if (next.limit !== 25) params.set('limit', String(next.limit));

      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router]
  );

  const updateFilters = useCallback(
    (patch, resetPage = true) => {
      setFilters((prev) => {
        const next = {
          ...prev,
          ...patch,
          ...(resetPage ? { page: 1 } : {}),
        };
        syncUrl(next);
        return next;
      });
    },
    [syncUrl]
  );

  // Debounce search text into server query filter
  useEffect(() => {
    if (searchInput === filters.q) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      updateFilters({ q: searchInput }, true);
    }, 280);
    return () => clearTimeout(debounceRef.current);
  }, [searchInput, filters.q, updateFilters]);

  const buildFilterQueryString = useCallback(() => {
    const params = new URLSearchParams({
      category: filters.category,
      range: filters.range,
      actor: filters.actor,
      action: filters.action,
      severity: filters.severity,
      status: filters.status,
      q: filters.q,
      sortBy: filters.sortBy,
      sortOrder: filters.sortOrder,
      page: String(filters.page),
      limit: String(filters.limit),
    });
    if (filters.range === 'custom') {
      if (filters.from) params.set('from', filters.from);
      if (filters.to) params.set('to', filters.to);
    }
    return params.toString();
  }, [filters]);

  const fetchLogs = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const qs = buildFilterQueryString();
      const res = await fetch(`/api/admin/activity-logs?${qs}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        if (!silent) {
          setError(data.error || `Failed to load activity logs (HTTP ${res.status})`);
          setLogs([]);
        }
        return;
      }

      const incomingLogs = data.logs || [];
      const newTopId = incomingLogs[0]?.id || null;

      if (silent) {
        const scrollTop = tableScrollRef.current?.scrollTop || 0;
        const winScrollY = typeof window !== 'undefined' ? window.scrollY : 0;
        const isReadingOrScrolled = Boolean(selectedLogRef.current) || scrollTop > 12 || winScrollY > 180;
        const hasNewTop = newTopId && latestTopIdRef.current && newTopId !== latestTopIdRef.current;

        if (isReadingOrScrolled && hasNewTop) {
          // Hold new rows until the user clicks "Apply live updates" so neither scroll nor drawer jumps
          setPendingUpdate(data);
          setLastLiveSyncAt(new Date());
          return;
        }
      }

      latestTopIdRef.current = newTopId;
      setLogs(incomingLogs);
      setSummary(data.summary || null);
      setCategoryCounts(data.categoryCounts || {});
      setFacets(data.facets || { actors: [], actions: [] });
      setPagination(data.pagination || { page: filters.page, limit: filters.limit, total: 0, totalPages: 1 });
      setPendingUpdate(null);
      setLastLiveSyncAt(new Date());
    } catch (err) {
      if (!silent) {
        setError(err?.message || 'Network error while fetching activity logs');
        setLogs([]);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [buildFilterQueryString, filters.limit, filters.page]);

  useEffect(() => {
    fetchLogs({ silent: false });
  }, [fetchLogs]);

  // Live background updates (every 5s while Live is active and tab visible)
  useEffect(() => {
    if (!liveEnabled) return;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (loading) return;
      fetchLogs({ silent: true });
    }, 5000);
    return () => clearInterval(interval);
  }, [liveEnabled, loading, fetchLogs]);

  const applyPendingUpdate = () => {
    if (!pendingUpdate) return;
    const prevTableScroll = tableScrollRef.current?.scrollTop || 0;
    const prevWinY = typeof window !== 'undefined' ? window.scrollY : 0;
    latestTopIdRef.current = pendingUpdate.logs?.[0]?.id || null;
    setLogs(pendingUpdate.logs || []);
    setSummary(pendingUpdate.summary || null);
    setCategoryCounts(pendingUpdate.categoryCounts || {});
    setFacets(pendingUpdate.facets || { actors: [], actions: [] });
    setPagination(pendingUpdate.pagination || pagination);
    setPendingUpdate(null);
    requestAnimationFrame(() => {
      if (tableScrollRef.current) tableScrollRef.current.scrollTop = prevTableScroll;
      if (typeof window !== 'undefined') window.scrollTo({ top: prevWinY });
    });
  };

  const handleExportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const qs = buildFilterQueryString();
      const res = await fetch(`/api/admin/activity-logs/export?${qs}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setExportError(errData.error || `Export failed (HTTP ${res.status})`);
        return;
      }
      const blob = await res.blob();
      const disposition = res.headers.get('content-disposition') || '';
      const nameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const filename = nameMatch?.[1] || `vestro-activity-logs.csv`;
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      // Refresh ledger quietly so the new ACTIVITY_LOGS_EXPORT audit entry becomes visible
      fetchLogs({ silent: true });
    } catch (err) {
      setExportError(err?.message || 'Failed to download CSV export');
    } finally {
      setExporting(false);
    }
  };

  // Close drawer with Escape
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedLog(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const sanitizeText = (text) => {
    if (!text) return '';
    return String(text)
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const getSemanticBadge = (log) => {
    const act = String(log.action || '').toUpperCase();
    const sev = String(log.severity || 'info').toLowerCase();
    const status = String(log.status || 'success').toLowerCase();

    if (act.includes('DELETE') || act.includes('REMOVE')) {
      return {
        label: 'Delete',
        cls: 'bg-rose-50 text-rose-700 border-rose-300',
        icon: <Trash2 className="w-3.5 h-3.5 shrink-0" />,
      };
    }

    if (sev === 'critical' || sev === 'warning' || status === 'failed' || act.includes('FAILED') || act.includes('LOCKED') || act.includes('BLOCKED')) {
      return {
        label: sev === 'critical' ? 'Critical Warning' : 'Warning',
        cls: 'bg-amber-50 text-amber-800 border-amber-300',
        icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
      };
    }

    if (act.includes('CREATE') || act.includes('INSERT') || act.includes('EXTEND')) {
      return {
        label: 'Create',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-300',
        icon: <PlusCircle className="w-3.5 h-3.5 shrink-0" />,
      };
    }

    if (act.includes('UPDATE') || act.includes('TOGGLE') || act.includes('CHANGE')) {
      return {
        label: 'Update',
        cls: 'bg-blue-50 text-blue-700 border-blue-300',
        icon: <Pencil className="w-3.5 h-3.5 shrink-0" />,
      };
    }

    return {
      label: 'Info',
      cls: 'bg-neutral-100 text-neutral-900 border-neutral-300',
      icon: <Layers className="w-3.5 h-3.5 shrink-0" />,
    };
  };

  const formatDhakaTimestamp = (dateString) => {
    if (!dateString) return { relative: 'Unknown', exact: 'N/A' };
    const past = new Date(dateString);
    if (isNaN(past.getTime())) return { relative: 'Unknown', exact: 'N/A' };

    const diffMs = Math.max(0, Date.now() - past.getTime());
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    let relative = 'Just now';
    if (diffMins >= 1 && diffMins < 60) relative = `${diffMins}m ago`;
    else if (diffHours >= 1 && diffHours < 24) relative = `${diffHours}h ago`;
    else if (diffDays >= 1) relative = `${diffDays}d ago`;

    const exact = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(past);

    return { relative, exact: `${exact} (BD)` };
  };

  const handleSort = (col) => {
    if (filters.sortBy === col) {
      updateFilters({ sortOrder: filters.sortOrder === 'desc' ? 'asc' : 'desc' }, true);
    } else {
      updateFilters({ sortBy: col, sortOrder: 'desc' }, true);
    }
  };

  const renderSortIcon = (col) => {
    if (filters.sortBy !== col) return <ArrowUpDown className="w-3 h-3 text-neutral-500" />;
    return filters.sortOrder === 'asc'
      ? <ArrowUp className="w-3 h-3 text-black" />
      : <ArrowDown className="w-3 h-3 text-black" />;
  };

  const copyText = async (label, value) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(''), 2000);
    } catch {}
  };

  const hasActiveFilters =
    filters.category !== 'all' ||
    filters.range !== 'all' ||
    filters.actor !== 'all' ||
    filters.action !== 'all' ||
    filters.severity !== 'all' ||
    filters.status !== 'all' ||
    Boolean(filters.q.trim());

  const clearFilters = () => {
    setSearchInput('');
    setFilters(DEFAULT_FILTERS);
    router.replace(pathname, { scroll: false });
  };

  const getTargetLinks = (log) => {
    if (!log) return [];
    const targetId = log.target_id || log.record_id;
    const cat = String(log.category || '').toLowerCase();
    const targetType = String(log.target_type || '').toLowerCase();
    const links = [];

    if ((cat === 'orders' || targetType === 'order') && targetId) {
      const orderRef = log.after_data?.order_number || log.before_data?.order_number || log.details?.order_number || targetId;
      links.push({
        label: 'View in Orders',
        href: `/admin/orders?search=${encodeURIComponent(orderRef)}`,
        external: false,
      });
    }

    if ((cat === 'products' || targetType === 'product') && targetId) {
      const prodRef = log.after_data?.sku || log.before_data?.sku || log.after_data?.name || log.before_data?.name || targetId;
      links.push({
        label: 'View in Products',
        href: `/admin/products?search=${encodeURIComponent(prodRef)}`,
        external: false,
      });
      const slug = log.after_data?.slug || log.before_data?.slug;
      if (slug && !String(log.action || '').includes('DELETE')) {
        links.push({
          label: 'Storefront Page',
          href: `/product/${encodeURIComponent(slug)}`,
          external: true,
        });
      }
    }

    return links;
  };

  const summaryCards = [
    {
      title: 'Events Today',
      value: summary?.available ? summary.eventsToday : null,
      subtitle: summary?.available ? `Asia/Dhaka (${summary.date})` : (summary?.reason || 'Data unavailable'),
      icon: Activity,
      tone: 'bg-black text-white',
    },
    {
      title: 'Failed Logins',
      value: summary?.available ? summary.failedLoginsToday : null,
      subtitle: summary?.available ? 'Auth failures today' : (summary?.reason || 'Data unavailable'),
      icon: ShieldAlert,
      tone: 'bg-amber-50 text-amber-800 border border-amber-200',
    },
    {
      title: 'Critical Events',
      value: summary?.available ? summary.criticalEventsToday : null,
      subtitle: summary?.available ? 'High-severity alerts today' : (summary?.reason || 'Data unavailable'),
      icon: AlertTriangle,
      tone: 'bg-rose-50 text-rose-700 border border-rose-200',
    },
    {
      title: 'Active Admins',
      value: summary?.available ? summary.activeAdminsToday : null,
      subtitle: summary?.available ? 'Distinct admins active today' : (summary?.reason || 'Data unavailable'),
      icon: Users,
      tone: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    },
  ];

  const diffRows = selectedLog ? computeBeforeAfterRows(selectedLog.before_data, selectedLog.after_data) : [];
  const visibleDiffRows = showUnchangedDiff ? diffRows : diffRows.filter((r) => r.changed);
  const startRow = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const endRow = Math.min(pagination.total, pagination.page * pagination.limit);

  return (
    <div className="w-full space-y-5 pb-12">
      {/* Compact Full-Width Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-5 py-3.5 rounded-2xl border border-neutral-200 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-neutral-100 text-neutral-900 border border-neutral-300">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
            Append-Only Audit Ledger
          </span>
          <p className="text-xs font-medium text-neutral-700">
            Sanitized server-side trail of product, order, settings, database, and authentication events.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pendingUpdate && (
            <button
              type="button"
              onClick={applyPendingUpdate}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>New events ready — Load</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setLiveEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border transition-colors ${
              liveEnabled
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                : 'bg-neutral-100 text-neutral-800 border-neutral-300 hover:bg-neutral-200'
            }`}
            title={lastLiveSyncAt ? `Last synced ${lastLiveSyncAt.toLocaleTimeString()}` : 'Toggle live updates'}
          >
            {liveEnabled ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                <Pause className="w-3.5 h-3.5" />
                <span>Live</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Paused</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting || loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-neutral-100 hover:bg-neutral-200 text-black border border-neutral-300 rounded-xl text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-50"
          >
            <Download className={`w-3.5 h-3.5 ${exporting ? 'animate-bounce' : ''}`} />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>

          <button
            onClick={() => fetchLogs({ silent: false })}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all active:scale-95 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Logs
          </button>
        </div>
      </div>

      {exportError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between">
          <span>{exportError}</span>
          <button type="button" onClick={() => setExportError('')} className="p-1 hover:bg-rose-100 rounded">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Real-Data Summary Cards (Today, Asia/Dhaka) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {loading && !summary ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="bg-white rounded-2xl border border-neutral-200 p-4 shadow-sm animate-pulse">
              <div className="flex items-center justify-between mb-3">
                <div className="h-3 w-24 bg-neutral-200 rounded" />
                <div className="w-9 h-9 bg-neutral-200 rounded-xl" />
              </div>
              <div className="h-7 w-16 bg-neutral-200 rounded mb-1.5" />
              <div className="h-3 w-32 bg-neutral-100 rounded" />
            </div>
          ))
        ) : (
          summaryCards.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.title} className="bg-white rounded-2xl border border-neutral-200 hover:border-black transition-colors p-4 shadow-sm">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-700">
                    {card.title}
                  </span>
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${card.tone}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
                {card.value !== null && card.value !== undefined ? (
                  <div className="text-2xl font-black text-black tabular-nums">{card.value}</div>
                ) : (
                  <div className="text-sm font-bold text-rose-700">Data unavailable</div>
                )}
                <p className="text-[11px] font-medium text-neutral-600 mt-1 truncate" title={card.subtitle}>
                  {card.subtitle}
                </p>
              </div>
            );
          })
        )}
      </div>

      {/* Category Tabs with Server Counts + Multi-Filter Toolbar */}
      <div className="bg-white p-4 rounded-2xl shadow-sm border border-neutral-200 space-y-3.5">
        {/* Category Tabs */}
        <div className="flex items-center justify-between gap-3 flex-wrap border-b border-neutral-200 pb-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {CATEGORIES.map((cat) => {
              const countVal = categoryCounts[cat.id];
              const isSelected = filters.category === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => updateFilters({ category: cat.id }, true)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider whitespace-nowrap transition-all inline-flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-black text-white'
                      : 'bg-neutral-100 text-neutral-800 hover:bg-neutral-200 hover:text-black'
                  }`}
                >
                  <span>{cat.label}</span>
                  {typeof countVal === 'number' && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-white text-neutral-900 border border-neutral-300'
                      }`}
                    >
                      {countVal}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="px-3 py-1.5 text-xs font-bold text-neutral-800 hover:text-black bg-neutral-100 hover:bg-neutral-200 border border-neutral-300 rounded-xl inline-flex items-center gap-1.5 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              Clear filters
            </button>
          )}
        </div>

        {/* Search & Combined Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          {/* Search Input */}
          <div className="relative sm:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-600" />
            <input
              type="text"
              placeholder="Search action, description, actor, IP, or target ID..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-9 pr-8 py-2 bg-neutral-50 border border-neutral-300 rounded-xl text-xs text-neutral-900 placeholder-neutral-500 focus:outline-none focus:border-black focus:bg-white transition-all font-medium"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  updateFilters({ q: '' }, true);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-600 hover:text-black rounded-full"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Date Range */}
          <select
            value={filters.range}
            onChange={(e) => updateFilters({ range: e.target.value }, true)}
            className="px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl text-xs font-bold text-neutral-900 focus:outline-none focus:border-black"
            aria-label="Filter by date range"
          >
            <option value="all">Date: All Time</option>
            <option value="today">Today (Dhaka)</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="custom">Custom Range</option>
          </select>

          {/* Actor Filter */}
          <select
            value={filters.actor}
            onChange={(e) => updateFilters({ actor: e.target.value }, true)}
            className="px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl text-xs font-bold text-neutral-900 focus:outline-none focus:border-black"
            aria-label="Filter by actor"
          >
            <option value="all">Actor: All</option>
            {(facets.actors || []).map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </select>

          {/* Action Filter */}
          <select
            value={filters.action}
            onChange={(e) => updateFilters({ action: e.target.value }, true)}
            className="px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl text-xs font-bold text-neutral-900 focus:outline-none focus:border-black"
            aria-label="Filter by action"
          >
            <option value="all">Action: All</option>
            {(facets.actions || []).map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>

          {/* Severity + Status combined compact grid */}
          <div className="grid grid-cols-2 gap-2">
            <select
              value={filters.severity}
              onChange={(e) => updateFilters({ severity: e.target.value }, true)}
              className="px-2.5 py-2 bg-neutral-50 border border-neutral-300 rounded-xl text-xs font-bold text-neutral-900 focus:outline-none focus:border-black"
              aria-label="Filter by severity"
            >
              <option value="all">Severity: All</option>
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </select>

            <select
              value={filters.status}
              onChange={(e) => updateFilters({ status: e.target.value }, true)}
              className="px-2.5 py-2 bg-neutral-50 border border-neutral-300 rounded-xl text-xs font-bold text-neutral-900 focus:outline-none focus:border-black"
              aria-label="Filter by status"
            >
              <option value="all">Status: All</option>
              <option value="success">Success</option>
              <option value="failed">Failed</option>
            </select>
          </div>
        </div>

        {/* Custom Date Range Pickers */}
        {filters.range === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
            <div className="flex items-center gap-2 font-bold text-neutral-800">
              <Calendar className="w-4 h-4" />
              <span>Custom Window (Asia/Dhaka):</span>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-neutral-700 font-semibold">From</label>
              <input
                type="date"
                value={filters.from}
                onChange={(e) => updateFilters({ from: e.target.value }, true)}
                className="px-2.5 py-1.5 bg-neutral-50 border border-neutral-300 rounded-lg text-xs font-medium text-neutral-900 focus:outline-none focus:border-black"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-neutral-700 font-semibold">To</label>
              <input
                type="date"
                value={filters.to}
                onChange={(e) => updateFilters({ to: e.target.value }, true)}
                className="px-2.5 py-1.5 bg-neutral-50 border border-neutral-300 rounded-lg text-xs font-medium text-neutral-900 focus:outline-none focus:border-black"
              />
            </div>
          </div>
        )}
      </div>

      {/* Error State */}
      {error && !loading && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-8 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h3 className="text-base font-black text-rose-950">Could not load activity logs</h3>
          <p className="text-xs font-medium text-rose-800 max-w-md mx-auto">{error}</p>
          <button
            onClick={() => fetchLogs({ silent: false })}
            className="inline-flex items-center gap-2 px-4 py-2 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton State */}
      {loading && (
        <div className="bg-white rounded-2xl shadow-sm border border-neutral-200 p-4 space-y-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="grid grid-cols-12 gap-4 items-center py-3 border-b border-neutral-100 last:border-b-0 animate-pulse">
              <div className="col-span-2 h-6 bg-neutral-200 rounded-lg" />
              <div className="col-span-5 space-y-1.5">
                <div className="h-3.5 bg-neutral-200 rounded w-3/4" />
                <div className="h-2.5 bg-neutral-100 rounded w-1/3" />
              </div>
              <div className="col-span-2 h-4 bg-neutral-200 rounded" />
              <div className="col-span-2 h-4 bg-neutral-100 rounded" />
              <div className="col-span-1 h-7 w-7 bg-neutral-200 rounded-lg mx-auto" />
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && logs.length === 0 && (
        <div className="bg-white rounded-2xl shadow-sm border border-neutral-200 py-14 px-6 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-neutral-100 text-neutral-800 flex items-center justify-center mx-auto border border-neutral-200">
            <ScrollText className="w-7 h-7" />
          </div>
          <h3 className="text-base font-black text-black">No activity logs found</h3>
          <p className="text-xs font-medium text-neutral-700 max-w-md mx-auto">
            {hasActiveFilters
              ? 'No audit entries match your active filters or search terms. Reset filters to inspect all recorded events.'
              : 'No server-side audit events have been recorded yet. Create, update, login, or backup actions will appear here automatically.'}
          </p>
          <div className="flex items-center justify-center gap-2 pt-2">
            {hasActiveFilters && (
              <button
                onClick={clearFilters}
                className="px-4 py-2 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-colors"
              >
                Clear filters
              </button>
            )}
            <button
              onClick={() => fetchLogs({ silent: false })}
              className="px-4 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-900 border border-neutral-300 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors"
            >
              Refresh Logs
            </button>
          </div>
        </div>
      )}

      {/* Data Views + Server-Side Pagination */}
      {!loading && !error && logs.length > 0 && (
        <>
          {/* Desktop Table with Sticky Sortable Header */}
          <div className="hidden md:block bg-white rounded-2xl shadow-sm border border-neutral-200 overflow-hidden">
            <div ref={tableScrollRef} className="overflow-x-auto max-h-[65vh] overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 z-10 bg-neutral-100 text-neutral-800 font-extrabold uppercase tracking-[0.12em] text-[10px] border-b border-neutral-300 shadow-sm">
                  <tr>
                    <th className="px-5 py-3.5">
                      <button type="button" onClick={() => handleSort('action')} className="inline-flex items-center gap-1 hover:text-black uppercase">
                        <span>Type & Action</span>
                        {renderSortIcon('action')}
                      </button>
                    </th>
                    <th className="px-5 py-3.5 min-w-[280px]">Activity Description</th>
                    <th className="px-5 py-3.5">
                      <button type="button" onClick={() => handleSort('actor_name')} className="inline-flex items-center gap-1 hover:text-black uppercase">
                        <span>Actor / Role</span>
                        {renderSortIcon('actor_name')}
                      </button>
                    </th>
                    <th className="px-5 py-3.5">
                      <button type="button" onClick={() => handleSort('ip_address')} className="inline-flex items-center gap-1 hover:text-black uppercase">
                        <span>IP Address</span>
                        {renderSortIcon('ip_address')}
                      </button>
                    </th>
                    <th className="px-5 py-3.5 text-right">
                      <button type="button" onClick={() => handleSort('created_at')} className="inline-flex items-center gap-1 hover:text-black uppercase ml-auto">
                        <span>Time (Asia/Dhaka)</span>
                        {renderSortIcon('created_at')}
                      </button>
                    </th>
                    <th className="px-4 py-3.5 text-center">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 font-medium">
                  {logs.map((log) => {
                    const badge = getSemanticBadge(log);
                    const cleanDesc = sanitizeText(log.description);
                    const ts = formatDhakaTimestamp(log.timestamp || log.created_at);

                    return (
                      <tr key={log.id} className="hover:bg-neutral-50 transition-colors">
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${badge.cls}`}>
                              {badge.icon}
                              <span>{badge.label}</span>
                            </span>
                            <span className="font-mono text-[10px] font-bold text-neutral-700">
                              {log.action}
                            </span>
                          </div>
                        </td>

                        <td className="px-5 py-3.5 text-neutral-900">
                          <span className="block font-semibold text-neutral-900 leading-snug line-clamp-2 max-w-2xl" title={cleanDesc}>
                            {cleanDesc}
                          </span>
                          {(log.target_id || log.record_id) && (
                            <span className="text-[11px] text-neutral-600 font-mono mt-0.5 block">
                              Target ({log.target_type || log.category}): {String(log.target_id || log.record_id).slice(0, 28)}
                            </span>
                          )}
                        </td>

                        <td className="px-5 py-3.5 text-neutral-800 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <User className="w-3.5 h-3.5 text-neutral-600 shrink-0" />
                            <div>
                              <div className="font-bold text-neutral-900">{log.actor_name || log.actor || 'System'}</div>
                              <div className="text-[10px] uppercase tracking-wider text-neutral-600 font-semibold">
                                {log.actor_role || 'system'}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-3.5 font-mono text-neutral-800 whitespace-nowrap">
                          {log.ip_address || 'unknown'}
                        </td>

                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="flex flex-col items-end">
                            <span className="font-bold text-neutral-900">{ts.relative}</span>
                            <span className="text-[11px] text-neutral-600 font-mono">{ts.exact}</span>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-center whitespace-nowrap">
                          <button
                            onClick={() => {
                              setSelectedLog(log);
                              setShowUnchangedDiff(false);
                            }}
                            className="p-2 text-neutral-700 hover:text-black hover:bg-neutral-200 rounded-lg transition-colors"
                            title="Inspect audit details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Responsive Card Layout */}
          <div className="md:hidden space-y-3">
            {logs.map((log) => {
              const badge = getSemanticBadge(log);
              const cleanDesc = sanitizeText(log.description);
              const ts = formatDhakaTimestamp(log.timestamp || log.created_at);

              return (
                <div key={log.id} className="bg-white rounded-2xl border border-neutral-200 p-4 shadow-sm space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${badge.cls}`}>
                        {badge.icon}
                        <span>{badge.label}</span>
                      </span>
                      <span className="font-mono text-[10px] font-bold text-neutral-700 bg-neutral-100 px-2 py-0.5 rounded">
                        {log.action}
                      </span>
                    </div>
                    <button
                      onClick={() => {
                        setSelectedLog(log);
                        setShowUnchangedDiff(false);
                      }}
                      className="px-2.5 py-1 bg-black text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                    >
                      <Eye className="w-3 h-3" />
                      Inspect
                    </button>
                  </div>

                  <p className="text-xs font-semibold text-neutral-900 leading-relaxed">
                    {cleanDesc}
                  </p>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-100 text-[11px]">
                    <div>
                      <span className="text-neutral-600 block">Actor</span>
                      <span className="font-bold text-neutral-900">
                        {log.actor_name || log.actor || 'System'} ({log.actor_role || 'system'})
                      </span>
                    </div>
                    <div>
                      <span className="text-neutral-600 block">IP Address</span>
                      <span className="font-mono font-semibold text-neutral-900">{log.ip_address || 'unknown'}</span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-neutral-600 block">Timestamp (Asia/Dhaka)</span>
                      <span className="font-bold text-neutral-900">{ts.relative}</span>
                      <span className="text-neutral-700 font-mono ml-1.5">{ts.exact}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Server-Side Pagination Footer */}
          <div className="bg-white px-4 py-3 rounded-2xl border border-neutral-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 text-neutral-700 font-semibold">
              <span>
                Showing <strong className="text-black tabular-nums">{startRow}–{endRow}</strong> of{' '}
                <strong className="text-black tabular-nums">{pagination.total}</strong> logs
              </span>
              <select
                value={filters.limit}
                onChange={(e) => updateFilters({ limit: parseInt(e.target.value, 10) }, true)}
                className="px-2.5 py-1 bg-neutral-50 border border-neutral-300 rounded-lg text-xs font-bold text-neutral-900 focus:outline-none focus:border-black"
                aria-label="Rows per page"
              >
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => updateFilters({ page: Math.max(1, pagination.page - 1) }, false)}
                className="px-3 py-1.5 bg-neutral-100 hover:bg-neutral-200 disabled:opacity-40 text-neutral-900 font-bold rounded-lg border border-neutral-300 inline-flex items-center gap-1 transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <span className="px-2 font-bold text-neutral-800 tabular-nums">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => updateFilters({ page: Math.min(pagination.totalPages, pagination.page + 1) }, false)}
                className="px-3 py-1.5 bg-neutral-100 hover:bg-neutral-200 disabled:opacity-40 text-neutral-900 font-bold rounded-lg border border-neutral-300 inline-flex items-center gap-1 transition-colors"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Right-Side Inspect Drawer */}
      {selectedLog && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex justify-end"
          onClick={() => setSelectedLog(null)}
        >
          <div
            className="bg-white w-full max-w-2xl h-full shadow-2xl border-l border-neutral-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between bg-neutral-50">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
                  <FileCode className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-black uppercase tracking-wider text-xs text-black">Audit Event Inspection</h3>
                    {(() => {
                      const b = getSemanticBadge(selectedLog);
                      return (
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${b.cls}`}>
                          {b.icon}
                          <span>{b.label}</span>
                        </span>
                      );
                    })()}
                  </div>
                  <p className="text-[11px] font-mono font-bold text-neutral-700 truncate mt-0.5">
                    {selectedLog.action}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setSelectedLog(null)}
                className="p-2 text-neutral-700 hover:text-black hover:bg-neutral-200 rounded-full transition-colors shrink-0"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="p-6 overflow-y-auto flex-1 space-y-5">
              {/* Related Resource Links */}
              {getTargetLinks(selectedLog).length > 0 && (
                <div className="flex flex-wrap items-center gap-2 bg-neutral-100 p-3 rounded-xl border border-neutral-200">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-700 mr-1">
                    Related Resource:
                  </span>
                  {getTargetLinks(selectedLog).map((lnk) => (
                    <Link
                      key={lnk.href}
                      href={lnk.href}
                      target={lnk.external ? '_blank' : undefined}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-black hover:bg-neutral-800 text-white rounded-lg text-xs font-bold transition-colors"
                    >
                      <span>{lnk.label}</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  ))}
                </div>
              )}

              {/* Summary Description */}
              <div>
                <span className="text-[11px] text-neutral-700 font-bold uppercase tracking-wider block mb-1">
                  Description
                </span>
                <p className="text-xs text-neutral-900 bg-neutral-50 p-3.5 rounded-xl border border-neutral-200 leading-relaxed font-semibold">
                  {sanitizeText(selectedLog.description)}
                </p>
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-neutral-50 p-4 rounded-2xl border border-neutral-200">
                <div>
                  <span className="text-[10px] text-neutral-600 font-bold uppercase block">Asia/Dhaka Time</span>
                  <span className="font-bold text-neutral-900">
                    {formatDhakaTimestamp(selectedLog.timestamp || selectedLog.created_at).relative}
                  </span>
                  <span className="block font-mono text-[11px] text-neutral-700">
                    {formatDhakaTimestamp(selectedLog.timestamp || selectedLog.created_at).exact}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-600 font-bold uppercase block">Category / Severity / Status</span>
                  <span className="font-bold text-neutral-900 capitalize">
                    {selectedLog.category} · {selectedLog.severity} · {selectedLog.status}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-600 font-bold uppercase block">Actor</span>
                  <span className="font-bold text-neutral-900">
                    {selectedLog.actor_name} ({selectedLog.actor_role})
                  </span>
                  {selectedLog.actor_id && (
                    <span className="block font-mono text-[10px] text-neutral-600">ID: {selectedLog.actor_id}</span>
                  )}
                </div>
                <div>
                  <span className="text-[10px] text-neutral-600 font-bold uppercase block">Target</span>
                  <span className="font-bold text-neutral-900">{selectedLog.target_type || selectedLog.category}</span>
                  {selectedLog.target_id && (
                    <span className="block font-mono text-[11px] text-neutral-700 break-all">{selectedLog.target_id}</span>
                  )}
                </div>
                <div>
                  <span className="text-[10px] text-neutral-600 font-bold uppercase block">Source IP</span>
                  <span className="font-mono font-semibold text-neutral-900">{selectedLog.ip_address || 'unknown'}</span>
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-neutral-600 font-bold uppercase block">Request ID</span>
                    {selectedLog.request_id && (
                      <button
                        type="button"
                        onClick={() => copyText('requestId', selectedLog.request_id)}
                        className="text-[10px] font-bold text-neutral-700 hover:text-black inline-flex items-center gap-1"
                      >
                        {copiedKey === 'requestId' ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                        {copiedKey === 'requestId' ? 'Copied' : 'Copy'}
                      </button>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-neutral-800 break-all">{selectedLog.request_id || 'N/A'}</span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-[10px] text-neutral-600 font-bold uppercase block">User Agent</span>
                  <span className="font-mono text-[11px] text-neutral-800 break-all">{selectedLog.user_agent || 'unknown'}</span>
                </div>
              </div>

              {/* Before -> After Comparison */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-neutral-800 font-black uppercase tracking-wider inline-flex items-center gap-1.5">
                    <GitCompare className="w-3.5 h-3.5" />
                    Before → After Comparison
                  </span>
                  {selectedLog.before_data && selectedLog.after_data && (
                    <button
                      type="button"
                      onClick={() => setShowUnchangedDiff((v) => !v)}
                      className="text-[11px] font-bold text-neutral-700 hover:text-black underline"
                    >
                      {showUnchangedDiff ? 'Changed fields only' : `Show all (${diffRows.length})`}
                    </button>
                  )}
                </div>

                {visibleDiffRows.length === 0 ? (
                  <div className="p-3.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-700 font-medium">
                    No before/after field differences captured for this event.
                  </div>
                ) : (
                  <div className="border border-neutral-200 rounded-xl overflow-hidden text-xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-neutral-100 border-b border-neutral-200 text-[10px] font-extrabold uppercase tracking-wider text-neutral-700">
                          <tr>
                            <th className="px-3 py-2">Field</th>
                            <th className="px-3 py-2">Before</th>
                            <th className="px-3 py-2">After</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-200">
                          {visibleDiffRows.map((row) => (
                            <tr key={row.key} className={row.changed ? 'bg-amber-50/40' : 'bg-white'}>
                              <td className="px-3 py-2 font-mono font-bold text-neutral-900 whitespace-nowrap align-top">
                                {row.key}
                              </td>
                              <td className="px-3 py-2 font-mono text-[11px] text-rose-800 break-all align-top">
                                {row.oldStr}
                              </td>
                              <td className="px-3 py-2 font-mono text-[11px] text-emerald-800 break-all align-top">
                                {row.newStr}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Copyable Sanitized JSON */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-neutral-800 font-black uppercase tracking-wider">
                    Sanitized Audit Payload (JSON)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('json', JSON.stringify(selectedLog, null, 2))}
                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-black hover:bg-neutral-800 text-white rounded-lg text-[11px] font-bold transition-colors"
                  >
                    {copiedKey === 'json' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'json' ? 'Copied JSON' : 'Copy JSON'}
                  </button>
                </div>
                <pre className="p-3.5 bg-neutral-950 text-neutral-100 rounded-xl text-[11px] font-mono overflow-x-auto max-h-72 leading-relaxed">
                  {JSON.stringify(selectedLog, null, 2)}
                </pre>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="px-6 py-3.5 bg-neutral-50 border-t border-neutral-200 flex justify-end">
              <button
                onClick={() => setSelectedLog(null)}
                className="px-4 py-2 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold transition-colors"
              >
                Close Drawer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ActivityLogsPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full bg-white rounded-2xl border border-neutral-200 p-8 text-center text-xs font-bold text-neutral-700">
          Loading Activity Logs...
        </div>
      }
    >
      <ActivityLogsContent />
    </Suspense>
  );
}
