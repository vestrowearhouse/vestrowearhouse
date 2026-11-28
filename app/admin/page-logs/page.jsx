'use client';

import React, { Suspense, useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCode,
  Globe,
  HelpCircle,
  Layers,
  Link2,
  Monitor,
  Pause,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  User,
  X,
  XCircle,
} from 'lucide-react';

const DATE_RANGES = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: 'all', label: 'All Time' },
  { id: 'custom', label: 'Custom' },
];

const SOURCE_LABELS = {
  page: { label: 'Page', cls: 'bg-neutral-100 text-neutral-800 border-neutral-200' },
  api: { label: 'API', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  client: { label: 'Client JS', cls: 'bg-violet-50 text-violet-800 border-violet-200' },
};

const RESOLUTION_BADGES = {
  open: { label: 'Open', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
  resolved: { label: 'Resolved', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  ignored: { label: 'Ignored', cls: 'bg-neutral-100 text-neutral-700 border-neutral-300' },
};

const DEFAULT_FILTERS = {
  view: 'grouped',
  range: '7d',
  from: '',
  to: '',
  code: 'all',
  source: 'all',
  device: 'all',
  resolution: 'all',
  botType: 'all',
  q: '',
  sortBy: '',
  sortOrder: 'desc',
  page: 1,
  limit: 25,
};

function formatTimeAgo(dateString) {
  if (!dateString) return 'Just now';
  const now = Date.now();
  const past = new Date(dateString).getTime();
  if (Number.isNaN(past)) return 'Unknown';
  const diffMs = Math.max(0, now - past);
  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffSecs < 45) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${diffDays}d ago`;
}

function formatDhakaExact(dateString) {
  if (!dateString) return '—';
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(d);
}

function getStatusBadge(code) {
  if (code >= 500) {
    return {
      cls: 'bg-rose-50 text-rose-800 border-rose-200',
      icon: <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />,
      label: `${code} Server Error`,
    };
  }
  if (code === 404) {
    return {
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
      icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
      label: '404 Not Found',
    };
  }
  return {
    cls: 'bg-neutral-100 text-neutral-800 border-neutral-200',
    icon: <Activity className="w-3.5 h-3.5 text-neutral-600 shrink-0" />,
    label: `HTTP ${code}`,
  };
}

function getHealthVisuals(status) {
  switch (status) {
    case 'Healthy':
      return {
        badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        iconBg: 'bg-emerald-600 text-white',
        Icon: CheckCircle2,
      };
    case 'Investigate':
      return {
        badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
        iconBg: 'bg-amber-500 text-white',
        Icon: AlertTriangle,
      };
    case 'Critical':
      return {
        badgeCls: 'bg-rose-50 text-rose-800 border-rose-200',
        iconBg: 'bg-rose-600 text-white',
        Icon: ShieldAlert,
      };
    default:
      return {
        badgeCls: 'bg-neutral-100 text-neutral-700 border-neutral-200',
        iconBg: 'bg-neutral-800 text-white',
        Icon: HelpCircle,
      };
  }
}

function SortIcon({ active, dir }) {
  if (!active) return <ArrowUpDown className="w-3 h-3 text-neutral-400 inline ml-1" />;
  return dir === 'asc'
    ? <ArrowUp className="w-3 h-3 text-black inline ml-1" />
    : <ArrowDown className="w-3 h-3 text-black inline ml-1" />;
}

function PageLogsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialFilters = useMemo(() => ({
    view: searchParams.get('view') === 'events' ? 'events' : DEFAULT_FILTERS.view,
    range: searchParams.get('range') || DEFAULT_FILTERS.range,
    from: searchParams.get('from') || DEFAULT_FILTERS.from,
    to: searchParams.get('to') || DEFAULT_FILTERS.to,
    code: searchParams.get('code') || DEFAULT_FILTERS.code,
    source: searchParams.get('source') || DEFAULT_FILTERS.source,
    device: searchParams.get('device') || DEFAULT_FILTERS.device,
    resolution: searchParams.get('resolution') || DEFAULT_FILTERS.resolution,
    botType: searchParams.get('botType') || DEFAULT_FILTERS.botType,
    q: searchParams.get('q') || DEFAULT_FILTERS.q,
    sortBy: searchParams.get('sortBy') || DEFAULT_FILTERS.sortBy,
    sortOrder: searchParams.get('sortOrder') === 'asc' ? 'asc' : DEFAULT_FILTERS.sortOrder,
    page: Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1),
    limit: [25, 50, 100].includes(parseInt(searchParams.get('limit') || '25', 10))
      ? parseInt(searchParams.get('limit') || '25', 10)
      : 25,
  }), [searchParams]);

  const [filters, setFilters] = useState(initialFilters);
  const [searchInput, setSearchInput] = useState(initialFilters.q);

  const [logs, setLogs] = useState([]);
  const [stats, setStats] = useState(null);
  const [charts, setCharts] = useState({ errorsOverTime: [], mostBrokenUrls: [] });
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [actionBanner, setActionBanner] = useState(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);

  // Redirects management state
  const [redirects, setRedirects] = useState([]);
  const [redirectsDrawerOpen, setRedirectsDrawerOpen] = useState(false);
  const [loadingRedirects, setLoadingRedirects] = useState(false);
  const [redirectModal, setRedirectModal] = useState({
    open: false,
    source_path: '',
    destination_path: '',
    status_code: 302,
    note: '',
    confirmed: false,
    submitting: false,
    error: null,
  });

  // Selection for scoped archive
  const [selectedKeys, setSelectedKeys] = useState([]);

  // Archive Confirmation Modal
  const [archiveModal, setArchiveModal] = useState({
    open: false,
    loadingPreview: false,
    submitting: false,
    matchedCount: 0,
    scopeDescription: '',
    error: null,
  });

  // Details Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerError, setDrawerError] = useState(null);
  const [activeGroup, setActiveGroup] = useState(null);
  const [groupDetails, setGroupDetails] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  // Debounce search input -> filters.q
  useEffect(() => {
    const t = setTimeout(() => {
      const trimmed = searchInput.trim();
      setFilters((prev) => (prev.q === trimmed ? prev : { ...prev, q: trimmed, page: 1 }));
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Sync non-sensitive filters to URL query params
  useEffect(() => {
    const qs = new URLSearchParams();
    if (filters.view !== DEFAULT_FILTERS.view) qs.set('view', filters.view);
    if (filters.range !== DEFAULT_FILTERS.range) qs.set('range', filters.range);
    if (filters.range === 'custom') {
      if (filters.from) qs.set('from', filters.from);
      if (filters.to) qs.set('to', filters.to);
    }
    if (filters.code !== 'all') qs.set('code', filters.code);
    if (filters.source !== 'all') qs.set('source', filters.source);
    if (filters.device !== 'all') qs.set('device', filters.device);
    if (filters.resolution !== 'all') qs.set('resolution', filters.resolution);
    if (filters.botType !== 'all') qs.set('botType', filters.botType);
    if (filters.q) qs.set('q', filters.q);
    if (filters.sortBy) qs.set('sortBy', filters.sortBy);
    if (filters.sortOrder !== 'desc') qs.set('sortOrder', filters.sortOrder);
    if (filters.page > 1) qs.set('page', String(filters.page));
    if (filters.limit !== 25) qs.set('limit', String(filters.limit));

    const queryStr = qs.toString();
    const targetUrl = queryStr ? `${pathname}?${queryStr}` : pathname;
    router.replace(targetUrl, { scroll: false });
  }, [filters, pathname, router]);

  const fetchLogs = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setFetchError(null);
    try {
      const qs = new URLSearchParams({
        view: filters.view,
        range: filters.range,
        code: filters.code,
        source: filters.source,
        device: filters.device,
        resolution: filters.resolution,
        botType: filters.botType,
        sortOrder: filters.sortOrder,
        page: String(filters.page),
        limit: String(filters.limit),
      });
      if (filters.range === 'custom') {
        if (filters.from) qs.set('from', filters.from);
        if (filters.to) qs.set('to', filters.to);
      }
      if (filters.q) qs.set('q', filters.q);
      if (filters.sortBy) qs.set('sortBy', filters.sortBy);

      const res = await fetch(`/api/admin/page-logs?${qs.toString()}`, {
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Failed to load page logs (HTTP ${res.status})`);
      }

      setLogs(data.logs || []);
      setStats(data.stats || null);
      setCharts(data.charts || { errorsOverTime: [], mostBrokenUrls: [] });
      setPagination(data.pagination || { page: filters.page, limit: filters.limit, total: 0, totalPages: 1 });
      if (!silent) setSelectedKeys([]);
    } catch (error) {
      console.error('Failed to fetch page logs:', error);
      if (!silent) setFetchError(error?.message || 'Unable to connect to telemetry store');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [filters]);

  const fetchRedirects = useCallback(async () => {
    setLoadingRedirects(true);
    try {
      const res = await fetch('/api/admin/page-logs/redirects', { credentials: 'include' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setRedirects(data.redirects || []);
      }
    } catch {
      // non-fatal
    } finally {
      setLoadingRedirects(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  useEffect(() => {
    fetchRedirects();
  }, [fetchRedirects]);

  // Optional auto-refresh every 10s, automatically paused when drawer or modals are open
  useEffect(() => {
    if (!autoRefresh || drawerOpen || archiveModal.open || redirectModal.open || redirectsDrawerOpen) {
      return undefined;
    }
    const id = setInterval(() => {
      fetchLogs({ silent: true });
    }, 10000);
    return () => clearInterval(id);
  }, [autoRefresh, drawerOpen, archiveModal.open, redirectModal.open, redirectsDrawerOpen, fetchLogs]);

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const qs = new URLSearchParams({
        range: filters.range,
        code: filters.code,
        source: filters.source,
        device: filters.device,
        resolution: filters.resolution,
        botType: filters.botType,
      });
      if (filters.range === 'custom') {
        if (filters.from) qs.set('from', filters.from);
        if (filters.to) qs.set('to', filters.to);
      }
      if (filters.q) qs.set('q', filters.q);

      const res = await fetch(`/api/admin/page-logs/export?${qs.toString()}`, {
        credentials: 'include',
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(errJson?.error || `CSV export failed (${res.status})`);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const disp = res.headers.get('content-disposition') || '';
      const match = disp.match(/filename="([^"]+)"/);
      a.download = match ? match[1] : 'vestro-page-logs.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionBanner({ type: 'error', text: err?.message || 'Failed to export CSV' });
    } finally {
      setExportingCsv(false);
    }
  };

  const openCreateRedirectModal = (sourcePath = '') => {
    const cleanSource = String(sourcePath || '').split('?')[0];
    setRedirectModal({
      open: true,
      source_path: cleanSource.startsWith('/') ? cleanSource : `/${cleanSource}`,
      destination_path: '/shop',
      status_code: 302,
      note: '',
      confirmed: false,
      submitting: false,
      error: null,
    });
  };

  const submitCreateRedirect = async (e) => {
    e.preventDefault();
    if (!redirectModal.confirmed) {
      setRedirectModal((prev) => ({ ...prev, error: 'Please confirm the redirect rule before saving.' }));
      return;
    }
    setRedirectModal((prev) => ({ ...prev, submitting: true, error: null }));
    try {
      const res = await fetch('/api/admin/page-logs/redirects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          source_path: redirectModal.source_path,
          destination_path: redirectModal.destination_path,
          status_code: Number(redirectModal.status_code),
          note: redirectModal.note,
          resolveMatching404: true,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Failed to create redirect');
      }
      setRedirectModal((prev) => ({ ...prev, open: false, submitting: false }));
      setActionBanner({
        type: 'success',
        text: `HTTP ${data.redirect.status_code} redirect active: ${data.redirect.source_path} -> ${data.redirect.destination_path}`,
      });
      fetchRedirects();
      fetchLogs();
      setTimeout(() => setActionBanner(null), 5000);
    } catch (err) {
      setRedirectModal((prev) => ({ ...prev, submitting: false, error: err?.message || 'Failed to save redirect' }));
    }
  };

  const toggleRedirectEnabled = async (rule) => {
    const nextState = !rule.enabled;
    if (!confirm(`${nextState ? 'Enable' : 'Disable'} redirect "${rule.source_path}" -> "${rule.destination_path}"?`)) {
      return;
    }
    try {
      const res = await fetch('/api/admin/page-logs/redirects', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ id: rule.id, enabled: nextState }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Failed to toggle redirect');
      }
      setActionBanner({
        type: 'success',
        text: `Redirect ${nextState ? 'enabled' : 'disabled'}: ${rule.source_path}`,
      });
      fetchRedirects();
      setTimeout(() => setActionBanner(null), 4000);
    } catch (err) {
      setActionBanner({ type: 'error', text: err?.message || 'Redirect update failed' });
    }
  };

  const updateFilter = (patch) => {
    setFilters((prev) => ({ ...prev, ...patch, page: patch.page ?? 1 }));
  };

  const handleSort = (column) => {
    setFilters((prev) => {
      const currentDefault = prev.view === 'grouped' ? 'last_seen' : 'created_at';
      const activeCol = prev.sortBy || currentDefault;
      const nextOrder = activeCol === column && prev.sortOrder === 'desc' ? 'asc' : 'desc';
      return { ...prev, sortBy: column, sortOrder: nextOrder, page: 1 };
    });
  };

  const handleClearFilters = () => {
    setSearchInput('');
    setFilters({ ...DEFAULT_FILTERS, view: filters.view });
  };

  const openInspectDrawer = async (row) => {
    setActiveGroup(row);
    setDrawerOpen(true);
    setDrawerLoading(true);
    setDrawerError(null);
    setGroupDetails(null);

    try {
      const qs = new URLSearchParams({
        groupKey: row.group_key,
        range: filters.range,
      });
      if (filters.range === 'custom') {
        if (filters.from) qs.set('from', filters.from);
        if (filters.to) qs.set('to', filters.to);
      }
      const res = await fetch(`/api/admin/page-logs/group?${qs.toString()}`, {
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Failed to load event details');
      }
      setGroupDetails(data);
    } catch (err) {
      setDrawerError(err?.message || 'Could not load individual events');
    } finally {
      setDrawerLoading(false);
    }
  };

  const handleStatusChange = async (groupKey, nextStatus) => {
    setUpdatingStatus(true);
    try {
      const res = await fetch('/api/admin/page-logs', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ groupKey, status: nextStatus }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Failed to update status');
      }
      setGroupDetails((prev) => (prev ? { ...prev, resolutionStatus: nextStatus } : prev));
      setActiveGroup((prev) => (prev ? { ...prev, resolution_status: nextStatus } : prev));
      setActionBanner({ type: 'success', text: `Marked group as "${nextStatus}" (${data.modifiedCount || 0} events updated).` });
      fetchLogs();
      setTimeout(() => setActionBanner(null), 4000);
    } catch (err) {
      setActionBanner({ type: 'error', text: err?.message || 'Status update failed.' });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const openArchivePreview = async () => {
    setArchiveModal({
      open: true,
      loadingPreview: true,
      submitting: false,
      matchedCount: 0,
      scopeDescription: '',
      error: null,
    });

    try {
      const payload = {
        dryRun: true,
        groupKeys: filters.view === 'grouped' ? selectedKeys : [],
        ids: filters.view === 'events' ? selectedKeys : [],
        filters,
      };
      const res = await fetch('/api/admin/page-logs/archive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Failed to count archive targets');
      }
      setArchiveModal((prev) => ({
        ...prev,
        loadingPreview: false,
        matchedCount: data.matchedCount || 0,
        scopeDescription: data.scopeDescription || '',
      }));
    } catch (err) {
      setArchiveModal((prev) => ({
        ...prev,
        loadingPreview: false,
        error: err?.message || 'Preview failed',
      }));
    }
  };

  const confirmArchive = async () => {
    setArchiveModal((prev) => ({ ...prev, submitting: true, error: null }));
    try {
      const payload = {
        dryRun: false,
        groupKeys: filters.view === 'grouped' ? selectedKeys : [],
        ids: filters.view === 'events' ? selectedKeys : [],
        filters,
      };
      const res = await fetch('/api/admin/page-logs/archive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Archive failed');
      }
      setArchiveModal({
        open: false,
        loadingPreview: false,
        submitting: false,
        matchedCount: 0,
        scopeDescription: '',
        error: null,
      });
      setActionBanner({ type: 'success', text: data.message });
      fetchLogs();
      setTimeout(() => setActionBanner(null), 5000);
    } catch (err) {
      setArchiveModal((prev) => ({ ...prev, submitting: false, error: err?.message || 'Archive failed' }));
    }
  };

  const copyText = (key, text) => {
    if (!text) return;
    navigator.clipboard?.writeText(String(text));
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const rowKey = (row) => (filters.view === 'grouped' ? row.group_key : row.id);
  const allVisibleKeys = logs.map(rowKey);
  const allSelected = logs.length > 0 && allVisibleKeys.every((k) => selectedKeys.includes(k));

  const toggleAllVisible = () => {
    setSelectedKeys(allSelected ? [] : allVisibleKeys);
  };

  const toggleRowKey = (k) => {
    setSelectedKeys((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  };

  const hasActiveFilters =
    filters.range !== DEFAULT_FILTERS.range ||
    filters.code !== 'all' ||
    filters.source !== 'all' ||
    filters.device !== 'all' ||
    filters.resolution !== 'all' ||
    filters.botType !== 'all' ||
    Boolean(filters.q);

  const healthStatus = stats?.routeHealth?.status || stats?.systemStatus || 'Unknown';
  const healthVisuals = getHealthVisuals(healthStatus);
  const HealthIcon = healthVisuals.Icon;

  return (
    <div className="w-full max-w-[1600px] mx-auto space-y-5 pb-12">
      {/* Compact Header Toolbar */}
      <div className="bg-white px-5 py-4 rounded-2xl shadow-sm border border-neutral-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-black text-white">
            <ShieldCheck className="w-3.5 h-3.5" />
            MongoDB Telemetry
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-neutral-100 text-neutral-800 border border-neutral-200">
            <Clock className="w-3 h-3" />
            Asia/Dhaka (GMT+6)
          </span>
          <p className="text-neutral-700 text-xs font-medium">
            Monitor grouped HTTP 404s, API exceptions, and client errors with resolution tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Date Range Tabs */}
          <div className="inline-flex items-center bg-neutral-100 p-1 rounded-xl border border-neutral-200 flex-wrap">
            {DATE_RANGES.map((r) => (
              <button
                key={r.id}
                onClick={() => updateFilter({ range: r.id })}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  filters.range === r.id
                    ? 'bg-black text-white shadow-sm'
                    : 'text-neutral-700 hover:text-black'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => setAutoRefresh((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
              autoRefresh
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : 'bg-white text-neutral-800 border-neutral-300 hover:border-black'
            }`}
          >
            {autoRefresh ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {autoRefresh ? 'Live (10s)' : 'Auto-Refresh'}
          </button>

          <button
            onClick={() => setRedirectsDrawerOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-neutral-50 text-black border border-neutral-300 hover:border-black rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            Redirects ({redirects.filter((r) => r.enabled).length})
          </button>

          <button
            onClick={handleExportCsv}
            disabled={exportingCsv}
            className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-neutral-50 text-black border border-neutral-300 hover:border-black rounded-xl text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingCsv ? 'Exporting...' : 'CSV'}
          </button>

          <button
            onClick={() => fetchLogs()}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-neutral-50 text-black border border-neutral-300 hover:border-black rounded-xl text-xs font-bold uppercase tracking-wider transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            onClick={openArchivePreview}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-neutral-900 hover:bg-black text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all active:scale-95 cursor-pointer"
          >
            <Archive className="w-3.5 h-3.5" />
            {selectedKeys.length > 0 ? `Archive (${selectedKeys.length})` : 'Archive Filtered'}
          </button>
        </div>
      </div>

      {/* Custom Date Inputs */}
      {filters.range === 'custom' && (
        <div className="bg-white px-5 py-3 rounded-2xl border border-neutral-200 shadow-sm flex flex-wrap items-center gap-3 text-xs">
          <span className="font-bold uppercase tracking-wider text-neutral-700 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5" /> Custom Dhaka Range:
          </span>
          <input
            type="date"
            value={filters.from}
            onChange={(e) => updateFilter({ from: e.target.value })}
            className="px-3 py-1.5 bg-neutral-50 border border-neutral-300 rounded-xl font-medium text-neutral-900 focus:outline-none focus:border-black"
          />
          <span className="text-neutral-500 font-semibold">to</span>
          <input
            type="date"
            value={filters.to}
            onChange={(e) => updateFilter({ to: e.target.value })}
            className="px-3 py-1.5 bg-neutral-50 border border-neutral-300 rounded-xl font-medium text-neutral-900 focus:outline-none focus:border-black"
          />
        </div>
      )}

      {/* Action Banner */}
      {actionBanner && (
        <div
          className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2.5 border ${
            actionBanner.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-rose-50 text-rose-900 border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionBanner.text}</span>
          </div>
          <button onClick={() => setActionBanner(null)} className="p-1 hover:opacity-70 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4 Summary Cards */}
      {loading && !stats ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[...Array(4)].map((_, idx) => (
            <div key={idx} className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm animate-pulse">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-neutral-200" />
                <div className="space-y-2 flex-1">
                  <div className="h-2.5 w-24 bg-neutral-200 rounded" />
                  <div className="h-4 w-32 bg-neutral-200 rounded" />
                </div>
              </div>
              <div className="h-2.5 w-40 bg-neutral-100 rounded mt-3" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* Card 1: Route Health */}
          <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${healthVisuals.iconBg}`}>
                  <HealthIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-neutral-600 font-bold uppercase tracking-wider block">
                    Route Health
                  </span>
                  <span className="text-base font-black text-black truncate block">{healthStatus}</span>
                </div>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase ${healthVisuals.badgeCls}`}>
                {filters.range}
              </span>
            </div>
            <p className="text-[11px] text-neutral-600 leading-snug">
              {stats?.routeHealth?.reason || 'Threshold: >=10 views & 0 server errors for Healthy'}
            </p>
          </div>

          {/* Card 2: Active Routes */}
          <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm flex flex-col justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] text-neutral-600 font-bold uppercase tracking-wider block">
                  Active Routes (Visited)
                </span>
                <span className="text-base font-black text-black truncate block">
                  {stats?.activeRoutes?.available
                    ? `${stats.activeRoutes.distinctVisitedRoutes} Routes`
                    : 'Unavailable'}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-neutral-600 leading-snug">
              {stats?.activeRoutes?.available
                ? `${stats.activeRoutes.pageViewsCount} page views • ${stats.activeRoutes.errorRoutesCount} URLs w/ errors`
                : 'Traffic monitoring (page_views) currently unavailable'}
            </p>
          </div>

          {/* Card 3: 404 Not Found (Clickable) */}
          <button
            type="button"
            onClick={() => updateFilter({ code: filters.code === '404' ? 'all' : '404' })}
            className={`text-left bg-white p-4 rounded-2xl border shadow-sm flex flex-col justify-between gap-2 transition-all cursor-pointer hover:border-amber-400 ${
              filters.code === '404'
                ? 'border-amber-500 ring-2 ring-amber-200 bg-amber-50/20'
                : 'border-neutral-200'
            }`}
          >
            <div className="flex items-center justify-between gap-3 w-full">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 border border-amber-200 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-neutral-600 font-bold uppercase tracking-wider block">
                    404 Not Found
                  </span>
                  <span className="text-base font-black text-black truncate block">
                    {stats?.count404 ?? 0} Events
                  </span>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                {filters.code === '404' ? 'Filtered ✓' : 'Click to filter'}
              </span>
            </div>
            <p className="text-[11px] text-neutral-600 leading-snug">
              Missing storefront pages, invalid slugs, or broken API lookups
            </p>
          </button>

          {/* Card 4: 500 Server Errors (Clickable) */}
          <button
            type="button"
            onClick={() => updateFilter({ code: filters.code === '500' ? 'all' : '500' })}
            className={`text-left bg-white p-4 rounded-2xl border shadow-sm flex flex-col justify-between gap-2 transition-all cursor-pointer hover:border-rose-400 ${
              filters.code === '500'
                ? 'border-rose-500 ring-2 ring-rose-200 bg-rose-50/20'
                : 'border-neutral-200'
            }`}
          >
            <div className="flex items-center justify-between gap-3 w-full">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-800 border border-rose-200 flex items-center justify-center shrink-0">
                  <XCircle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-neutral-600 font-bold uppercase tracking-wider block">
                    500 Server &amp; Client Errors
                  </span>
                  <span className="text-base font-black text-black truncate block">
                    {stats?.count500 ?? 0} Critical
                  </span>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200">
                {filters.code === '500' ? 'Filtered ✓' : 'Click to filter'}
              </span>
            </div>
            <p className="text-[11px] text-neutral-600 leading-snug">
              Server exceptions, API 5xx failures, and uncaught client crashes
            </p>
          </button>
        </div>
      )}

      {/* Telemetry Charts: Errors Over Time & Most Broken URLs */}
      {!loading && !fetchError && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-neutral-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-black" />
                <h2 className="text-xs font-black uppercase tracking-wider text-black">
                  Errors Over Time ({filters.range})
                </h2>
              </div>
              <span className="text-[10px] font-semibold text-neutral-600">Asia/Dhaka</span>
            </div>
            {charts.errorsOverTime.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-xs text-neutral-500 border border-dashed border-neutral-200 rounded-xl">
                No time-series error data for selected filters
              </div>
            ) : (
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={charts.errorsOverTime} margin={{ top: 6, right: 12, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#525252' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#525252' }} />
                    <Tooltip
                      contentStyle={{ fontSize: '11px', borderRadius: '10px', borderColor: '#d4d4d4' }}
                    />
                    <Area type="monotone" dataKey="count404" name="404 Not Found" stroke="#d97706" fill="#fef3c7" strokeWidth={2} />
                    <Area type="monotone" dataKey="count500" name="500+ Errors" stroke="#e11d48" fill="#ffe4e6" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="bg-white p-5 rounded-2xl border border-neutral-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-black" />
                <h2 className="text-xs font-black uppercase tracking-wider text-black">
                  Most Broken URLs
                </h2>
              </div>
              <span className="text-[10px] font-semibold text-neutral-600">Top {charts.mostBrokenUrls.length}</span>
            </div>
            {charts.mostBrokenUrls.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-xs text-neutral-500 border border-dashed border-neutral-200 rounded-xl">
                No broken URLs recorded for selected filters
              </div>
            ) : (
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={charts.mostBrokenUrls}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10, fill: '#525252' }} />
                    <YAxis
                      type="category"
                      dataKey="path"
                      width={130}
                      tick={{ fontSize: 10, fill: '#171717' }}
                      tickFormatter={(v) => (String(v).length > 20 ? `${String(v).slice(0, 19)}…` : v)}
                    />
                    <Tooltip
                      contentStyle={{ fontSize: '11px', borderRadius: '10px', borderColor: '#d4d4d4' }}
                    />
                    <Bar dataKey="count404" name="404" stackId="a" fill="#f59e0b" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="count500" name="500+" stackId="a" fill="#e11d48" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Search, View Mode & Multi-Filter Bar */}
      <div className="bg-white p-4 rounded-2xl shadow-sm border border-neutral-200 space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-xl">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
            <input
              type="text"
              placeholder="Search path, error message, error type, masked IP, or request ID..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-neutral-50 border border-neutral-300 rounded-xl text-xs text-neutral-900 placeholder:text-neutral-500 focus:outline-none focus:border-black focus:bg-white transition-all font-medium"
            />
          </div>

          {/* View Mode Toggle: Grouped vs Events */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center bg-neutral-100 p-1 rounded-xl border border-neutral-200">
              <button
                onClick={() => updateFilter({ view: 'grouped', sortBy: '' })}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  filters.view === 'grouped' ? 'bg-black text-white shadow-sm' : 'text-neutral-700 hover:text-black'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Grouped
              </button>
              <button
                onClick={() => updateFilter({ view: 'events', sortBy: '' })}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  filters.view === 'events' ? 'bg-black text-white shadow-sm' : 'text-neutral-700 hover:text-black'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                Events
              </button>
            </div>

            {hasActiveFilters && (
              <button
                onClick={handleClearFilters}
                className="px-3 py-1.5 rounded-xl text-xs font-bold text-neutral-800 bg-white border border-neutral-300 hover:border-black transition-all cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        {/* Multi-Filters Row */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-neutral-100 text-xs">
          <select
            aria-label="Filter by status code"
            value={filters.code}
            onChange={(e) => updateFilter({ code: e.target.value })}
            className="px-3 py-1.5 rounded-xl font-semibold bg-neutral-50 text-neutral-900 border border-neutral-300 focus:outline-none focus:border-black cursor-pointer"
          >
            <option value="all">Status: All Codes</option>
            <option value="404">Status: 404 Not Found</option>
            <option value="500">Status: 500+ Server/Client</option>
          </select>

          <select
            aria-label="Filter by source"
            value={filters.source}
            onChange={(e) => updateFilter({ source: e.target.value })}
            className="px-3 py-1.5 rounded-xl font-semibold bg-neutral-50 text-neutral-900 border border-neutral-300 focus:outline-none focus:border-black cursor-pointer"
          >
            <option value="all">Source: All</option>
            <option value="page">Source: Page</option>
            <option value="api">Source: API</option>
            <option value="client">Source: Client JS</option>
          </select>

          <select
            aria-label="Filter by device"
            value={filters.device}
            onChange={(e) => updateFilter({ device: e.target.value })}
            className="px-3 py-1.5 rounded-xl font-semibold bg-neutral-50 text-neutral-900 border border-neutral-300 focus:outline-none focus:border-black cursor-pointer"
          >
            <option value="all">Device: All</option>
            <option value="desktop">Device: Desktop</option>
            <option value="mobile">Device: Mobile</option>
            <option value="tablet">Device: Tablet</option>
            <option value="bot">Device: Bot</option>
            <option value="unknown">Device: Unknown</option>
          </select>

          <select
            aria-label="Filter by resolution state"
            value={filters.resolution}
            onChange={(e) => updateFilter({ resolution: e.target.value })}
            className="px-3 py-1.5 rounded-xl font-semibold bg-neutral-50 text-neutral-900 border border-neutral-300 focus:outline-none focus:border-black cursor-pointer"
          >
            <option value="all">State: All</option>
            <option value="open">State: Open</option>
            <option value="resolved">State: Resolved</option>
            <option value="ignored">State: Ignored</option>
          </select>

          <select
            aria-label="Filter by estimated bot or human"
            value={filters.botType}
            onChange={(e) => updateFilter({ botType: e.target.value })}
            className="px-3 py-1.5 rounded-xl font-semibold bg-neutral-50 text-neutral-900 border border-neutral-300 focus:outline-none focus:border-black cursor-pointer"
          >
            <option value="all">Traffic (Estimated): All</option>
            <option value="human">Traffic (Estimated): Human</option>
            <option value="bot">Traffic (Estimated): Bot</option>
          </select>

          <div className="ml-auto flex items-center gap-2 text-[11px] text-neutral-600 font-semibold">
            <span>Rows:</span>
            {[25, 50, 100].map((sz) => (
              <button
                key={sz}
                onClick={() => updateFilter({ limit: sz, page: 1 })}
                className={`px-2 py-1 rounded-lg border font-bold cursor-pointer ${
                  filters.limit === sz
                    ? 'bg-black text-white border-black'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:border-black'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content */}
      {fetchError ? (
        <div className="bg-white rounded-2xl border border-rose-200 shadow-sm p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-700 border border-rose-200 flex items-center justify-center mx-auto">
            <XCircle className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-rose-900">
              Failed to Load Route Telemetry
            </h2>
            <p className="text-xs text-rose-700 mt-1 max-w-md mx-auto">{fetchError}</p>
          </div>
          <button
            onClick={fetchLogs}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden p-5 space-y-3">
          {[...Array(6)].map((_, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4 py-3 border-b border-neutral-100 last:border-0 animate-pulse">
              <div className="h-6 w-28 bg-neutral-200 rounded-lg" />
              <div className="h-4 w-48 bg-neutral-200 rounded flex-1 max-w-xs" />
              <div className="h-4 w-64 bg-neutral-100 rounded hidden md:block flex-1" />
              <div className="h-4 w-24 bg-neutral-200 rounded" />
            </div>
          ))}
        </div>
      ) : logs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-neutral-100 text-neutral-700 border border-neutral-200 flex items-center justify-center mx-auto">
            <Server className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-neutral-900">
              No Route Logs Found
            </h2>
            <p className="text-xs text-neutral-600 mt-1 max-w-md mx-auto">
              {hasActiveFilters
                ? 'No 404 or 500 events matched your active filters and search criteria.'
                : 'No active 404 or 500 error telemetry recorded for this date range.'}
            </p>
          </div>
          {hasActiveFilters && (
            <button
              onClick={handleClearFilters}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block bg-white rounded-2xl shadow-sm border border-neutral-200 overflow-hidden">
            <div className="max-h-[68vh] overflow-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 z-10 bg-neutral-100 text-neutral-700 font-bold uppercase tracking-[0.12em] text-[10px] border-b border-neutral-200">
                  <tr>
                    <th className="px-4 py-3.5 w-10">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleAllVisible}
                        aria-label="Select all visible rows"
                        className="rounded border-neutral-400 cursor-pointer accent-black"
                      />
                    </th>
                    <th
                      onClick={() => handleSort('status_code')}
                      className="px-3 py-3.5 whitespace-nowrap cursor-pointer hover:text-black select-none"
                    >
                      Status
                      <SortIcon active={filters.sortBy === 'status_code'} dir={filters.sortOrder} />
                    </th>
                    <th className="px-3 py-3.5 whitespace-nowrap">Source</th>
                    <th
                      onClick={() => handleSort(filters.view === 'grouped' ? 'normalized_path' : 'path')}
                      className="px-3 py-3.5 whitespace-nowrap cursor-pointer hover:text-black select-none"
                    >
                      Method, Route &amp; Error Type
                      <SortIcon
                        active={filters.sortBy === (filters.view === 'grouped' ? 'normalized_path' : 'path')}
                        dir={filters.sortOrder}
                      />
                    </th>
                    {filters.view === 'grouped' ? (
                      <>
                        <th
                          onClick={() => handleSort('count')}
                          className="px-3 py-3.5 whitespace-nowrap cursor-pointer hover:text-black select-none"
                        >
                          Hits
                          <SortIcon active={filters.sortBy === 'count'} dir={filters.sortOrder} />
                        </th>
                        <th
                          onClick={() => handleSort('first_seen')}
                          className="px-3 py-3.5 whitespace-nowrap cursor-pointer hover:text-black select-none"
                        >
                          First / Last Seen (Dhaka)
                          <SortIcon
                            active={!filters.sortBy || filters.sortBy === 'last_seen' || filters.sortBy === 'first_seen'}
                            dir={filters.sortOrder}
                          />
                        </th>
                      </>
                    ) : (
                      <>
                        <th className="px-3 py-3.5 whitespace-nowrap">Device / Masked IP</th>
                        <th
                          onClick={() => handleSort('created_at')}
                          className="px-3 py-3.5 whitespace-nowrap cursor-pointer hover:text-black select-none"
                        >
                          Timestamp (Dhaka)
                          <SortIcon active={!filters.sortBy || filters.sortBy === 'created_at'} dir={filters.sortOrder} />
                        </th>
                      </>
                    )}
                    <th className="px-3 py-3.5 whitespace-nowrap">State</th>
                    <th className="px-4 py-3.5 text-right whitespace-nowrap">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 font-medium">
                  {logs.map((row) => {
                    const key = rowKey(row);
                    const badge = getStatusBadge(row.status_code);
                    const srcInfo = SOURCE_LABELS[row.source] || SOURCE_LABELS.page;
                    const resBadge = RESOLUTION_BADGES[row.resolution_status] || RESOLUTION_BADGES.open;

                    return (
                      <tr key={key} className="hover:bg-neutral-50/90 transition-colors align-top">
                        <td className="px-4 py-3.5">
                          <input
                            type="checkbox"
                            checked={selectedKeys.includes(key)}
                            onChange={() => toggleRowKey(key)}
                            aria-label={`Select ${row.path}`}
                            className="rounded border-neutral-400 cursor-pointer accent-black"
                          />
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${badge.cls}`}>
                            {badge.icon}
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap">
                          <div className="flex flex-wrap gap-1">
                            {(filters.view === 'grouped' && Array.isArray(row.sources) && row.sources.length > 0
                              ? row.sources
                              : [row.source]
                            ).map((s) => {
                              const info = SOURCE_LABELS[s] || SOURCE_LABELS.page;
                              return (
                                <span key={s} className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${info.cls}`}>
                                  {info.label}
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-3 py-3.5 max-w-md">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-black text-white uppercase">
                              {row.method || 'GET'}
                            </span>
                            <code className="font-mono text-xs font-bold text-neutral-900 bg-neutral-100 px-2 py-0.5 rounded break-all">
                              {filters.view === 'grouped' ? row.normalized_path : row.path}
                            </code>
                          </div>
                          <div className="text-[11px] text-neutral-700 mt-1 line-clamp-1">
                            <span className="font-mono font-semibold text-neutral-800">{row.error_type}:</span>{' '}
                            {row.error_message || '—'}
                          </div>
                        </td>

                        {filters.view === 'grouped' ? (
                          <>
                            <td className="px-3 py-3.5 whitespace-nowrap">
                              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-neutral-900 text-white font-black text-xs">
                                {row.count}×
                              </span>
                              <span className="text-[10px] text-neutral-600 block mt-1">
                                {row.estimated_human_hits} human • {row.estimated_bot_hits} est. bot
                              </span>
                            </td>
                            <td className="px-3 py-3.5 whitespace-nowrap text-[11px]">
                              <div className="font-bold text-neutral-900">
                                Last: {formatTimeAgo(row.last_seen)}
                              </div>
                              <div className="text-neutral-600">{formatDhakaExact(row.last_seen)}</div>
                              <div className="text-neutral-500 mt-0.5">
                                First: {formatDhakaExact(row.first_seen)}
                              </div>
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="px-3 py-3.5 whitespace-nowrap">
                              <div className="flex items-center gap-1.5 text-neutral-800 font-semibold capitalize">
                                {row.is_bot_estimated ? (
                                  <Bot className="w-3.5 h-3.5 text-amber-700" />
                                ) : row.device_type === 'mobile' ? (
                                  <Smartphone className="w-3.5 h-3.5 text-neutral-600" />
                                ) : (
                                  <Monitor className="w-3.5 h-3.5 text-neutral-600" />
                                )}
                                <span>{row.device_type || 'unknown'}</span>
                                {row.is_bot_estimated && (
                                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                                    Est. Bot
                                  </span>
                                )}
                              </div>
                              <span className="font-mono text-[11px] text-neutral-600 block mt-0.5">
                                {row.masked_ip || 'unknown'}
                              </span>
                            </td>
                            <td className="px-3 py-3.5 whitespace-nowrap text-[11px]">
                              <span className="font-bold text-neutral-900 block">
                                {formatTimeAgo(row.created_at)}
                              </span>
                              <span className="text-neutral-600 block">
                                {formatDhakaExact(row.created_at)}
                              </span>
                            </td>
                          </>
                        )}

                        <td className="px-3 py-3.5 whitespace-nowrap">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${resBadge.cls}`}>
                            {resBadge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {row.status_code === 404 && !String(row.path || '').startsWith('/api') && !String(row.path || '').startsWith('/admin') && (
                              <button
                                onClick={() => openCreateRedirectModal(row.path || row.normalized_path)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-bold uppercase tracking-wider transition-all cursor-pointer"
                                title="Create 301/302 Redirect"
                              >
                                <ArrowRightLeft className="w-3 h-3" />
                                Redirect
                              </button>
                            )}
                            <button
                              onClick={() => openInspectDrawer(row)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white hover:bg-black text-neutral-900 hover:text-white border border-neutral-300 hover:border-black text-[11px] font-bold uppercase tracking-wider transition-all cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Inspect
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card Layout */}
          <div className="md:hidden space-y-3">
            {logs.map((row) => {
              const key = rowKey(row);
              const badge = getStatusBadge(row.status_code);
              const srcInfo = SOURCE_LABELS[row.source] || SOURCE_LABELS.page;
              const resBadge = RESOLUTION_BADGES[row.resolution_status] || RESOLUTION_BADGES.open;

              return (
                <div
                  key={key}
                  className="bg-white rounded-2xl border border-neutral-200 shadow-sm p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selectedKeys.includes(key)}
                        onChange={() => toggleRowKey(key)}
                        className="rounded border-neutral-400 accent-black"
                      />
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${badge.cls}`}>
                        {badge.icon}
                        {badge.label}
                      </span>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${srcInfo.cls}`}>
                        {srcInfo.label}
                      </span>
                    </div>
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${resBadge.cls}`}>
                      {resBadge.label}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-black text-white">
                        {row.method || 'GET'}
                      </span>
                      <code className="font-mono text-xs font-bold text-neutral-900 bg-neutral-100 px-2 py-0.5 rounded break-all">
                        {filters.view === 'grouped' ? row.normalized_path : row.path}
                      </code>
                    </div>
                    <p className="text-xs text-neutral-700 break-words">
                      <span className="font-mono font-semibold">{row.error_type}:</span> {row.error_message || '—'}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-neutral-100 flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-[11px] text-neutral-600">
                      {filters.view === 'grouped' ? (
                        <span>
                          <strong className="text-black">{row.count}×</strong> • Last {formatTimeAgo(row.last_seen)}
                        </span>
                      ) : (
                        <span>
                          {row.device_type} • {row.masked_ip}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {row.status_code === 404 && !String(row.path || '').startsWith('/api') && !String(row.path || '').startsWith('/admin') && (
                        <button
                          onClick={() => openCreateRedirectModal(row.path || row.normalized_path)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-bold uppercase tracking-wider"
                        >
                          <ArrowRightLeft className="w-3 h-3" />
                          Redirect
                        </button>
                      )}
                      <button
                        onClick={() => openInspectDrawer(row)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-black text-white text-[11px] font-bold uppercase tracking-wider"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Inspect
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination Footer */}
          <div className="bg-white px-5 py-3.5 rounded-2xl border border-neutral-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <span className="text-neutral-700 font-semibold">
              Showing {logs.length} of {pagination.total} {filters.view === 'grouped' ? 'error groups' : 'events'} (Page {pagination.page} of {pagination.totalPages})
            </span>
            <div className="flex items-center gap-2">
              <button
                disabled={pagination.page <= 1}
                onClick={() => updateFilter({ page: Math.max(1, pagination.page - 1) })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-300 bg-white hover:border-black disabled:opacity-40 font-bold cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </button>
              <button
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => updateFilter({ page: Math.min(pagination.totalPages, pagination.page + 1) })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-300 bg-white hover:border-black disabled:opacity-40 font-bold cursor-pointer"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Details Drawer (Individual Events + Status Actions + Sanitized Stack Traces) */}
      {drawerOpen && activeGroup && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
          <div className="w-full max-w-2xl bg-white h-full shadow-2xl border-l border-neutral-200 flex flex-col">
            <div className="px-6 py-4 border-b border-neutral-200 flex items-start justify-between gap-4 bg-neutral-50">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${getStatusBadge(activeGroup.status_code).cls}`}>
                    {getStatusBadge(activeGroup.status_code).icon}
                    {getStatusBadge(activeGroup.status_code).label}
                  </span>
                  <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-black text-white">
                    {activeGroup.method || 'GET'}
                  </span>
                  <span className="font-mono text-xs font-bold text-neutral-800">{activeGroup.error_type}</span>
                </div>
                <h2 className="font-mono text-sm font-black text-black break-all">
                  {activeGroup.normalized_path || activeGroup.path}
                </h2>
                {groupDetails && (
                  <p className="text-[11px] text-neutral-600">
                    <strong>{groupDetails.totalEvents}</strong> total active event(s) • First seen {formatDhakaExact(groupDetails.firstSeen)} • Last seen {formatDhakaExact(groupDetails.lastSeen)}
                  </p>
                )}
              </div>
              <button
                onClick={() => setDrawerOpen(false)}
                className="p-2 rounded-xl hover:bg-neutral-200 text-neutral-700 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Resolution State Controls + 404 Redirect Quick Action */}
            <div className="px-6 py-3 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2 bg-white">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-700">
                Resolution State (reopens automatically if resolved &amp; recurs):
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {activeGroup.status_code === 404 && !String(activeGroup.path || '').startsWith('/api') && !String(activeGroup.path || '').startsWith('/admin') && (
                  <button
                    onClick={() => openCreateRedirectModal(activeGroup.path || activeGroup.normalized_path)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 transition-all cursor-pointer mr-1"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    Create Redirect
                  </button>
                )}
                {[
                  { id: 'open', label: 'Open', Icon: AlertTriangle },
                  { id: 'resolved', label: 'Resolved', Icon: CheckCircle2 },
                  { id: 'ignored', label: 'Ignored', Icon: EyeOff },
                ].map(({ id, label, Icon }) => {
                  const current = groupDetails?.resolutionStatus || activeGroup.resolution_status || 'open';
                  const active = current === id;
                  return (
                    <button
                      key={id}
                      disabled={updatingStatus}
                      onClick={() => handleStatusChange(activeGroup.group_key, id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                        active
                          ? 'bg-black text-white border-black'
                          : 'bg-neutral-50 text-neutral-800 border-neutral-300 hover:border-black'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Individual Events List */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {drawerLoading ? (
                <div className="space-y-3 animate-pulse">
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className="h-28 bg-neutral-100 rounded-2xl" />
                  ))}
                </div>
              ) : drawerError ? (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {drawerError}
                </div>
              ) : !groupDetails?.events?.length ? (
                <div className="p-6 text-center text-xs text-neutral-600">
                  No active individual events found in this window.
                </div>
              ) : (
                groupDetails.events.map((ev) => (
                  <div key={ev.id} className="rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${(SOURCE_LABELS[ev.source] || SOURCE_LABELS.page).cls}`}>
                          {(SOURCE_LABELS[ev.source] || SOURCE_LABELS.page).label}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-neutral-200 text-[10px] font-semibold text-neutral-800 capitalize">
                          {ev.is_bot_estimated ? <Bot className="w-3 h-3 text-amber-700" /> : <User className="w-3 h-3 text-neutral-700" />}
                          {ev.is_bot_estimated ? 'Estimated Bot' : 'Estimated Human'} • {ev.device_type}
                        </span>
                        <span className="font-mono text-[11px] text-neutral-700">{ev.masked_ip}</span>
                      </div>
                      <span className="text-[11px] font-bold text-neutral-800">
                        {formatDhakaExact(ev.created_at)}
                      </span>
                    </div>

                    <div className="font-mono text-xs text-neutral-900 bg-white px-2.5 py-1.5 rounded-lg border border-neutral-200 break-all">
                      {ev.path}
                    </div>

                    <p className="text-neutral-800 break-words">{ev.error_message || '—'}</p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-neutral-700 pt-1">
                      <div className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-neutral-200">
                        <span className="truncate font-mono" title={ev.request_id || ''}>
                          Req: {ev.request_id || '—'}
                        </span>
                        {ev.request_id && (
                          <button
                            onClick={() => copyText(`req-${ev.id}`, ev.request_id)}
                            className="text-neutral-700 hover:text-black cursor-pointer shrink-0"
                            title="Copy Request ID"
                          >
                            {copiedId === `req-${ev.id}` ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        )}
                      </div>

                      <div className="bg-white px-2.5 py-1.5 rounded-lg border border-neutral-200 truncate" title={ev.referrer || 'Direct / None'}>
                        Ref: {ev.referrer || 'Direct / None'}
                      </div>
                    </div>

                    <div className="text-[10px] text-neutral-600 flex items-center justify-between gap-2 flex-wrap">
                      <span className="truncate max-w-md" title={ev.user_agent || ''}>
                        UA: {ev.user_agent || '—'}
                      </span>
                      <span className="font-mono bg-white px-1.5 py-0.5 rounded border border-neutral-200">
                        Build: {ev.deployment_version || 'local'}
                      </span>
                    </div>

                    {ev.stack_trace && (
                      <div className="pt-2">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-700 flex items-center gap-1">
                            <FileCode className="w-3.5 h-3.5" /> Sanitized Stack Trace (Admin Only)
                          </span>
                          <button
                            onClick={() => copyText(`stack-${ev.id}`, ev.stack_trace)}
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-neutral-700 hover:text-black cursor-pointer"
                          >
                            {copiedId === `stack-${ev.id}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                            Copy
                          </button>
                        </div>
                        <pre className="p-3 rounded-xl bg-neutral-900 text-neutral-100 text-[11px] font-mono overflow-x-auto max-h-48 whitespace-pre-wrap break-all">
                          {ev.stack_trace}
                        </pre>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Scoped Archive Confirmation Modal */}
      {archiveModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-neutral-900 text-white flex items-center justify-center shrink-0">
                  <Archive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-black">
                    Confirm Scoped Archive
                  </h3>
                  <p className="text-[11px] text-neutral-600">
                    Recorded in Activity Logs with your admin identity
                  </p>
                </div>
              </div>
              <button
                onClick={() => setArchiveModal((prev) => ({ ...prev, open: false }))}
                className="p-1 text-neutral-600 hover:text-black cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {archiveModal.loadingPreview ? (
              <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 text-xs text-neutral-700 animate-pulse">
                Calculating matching log events...
              </div>
            ) : archiveModal.error ? (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {archiveModal.error}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2 text-xs text-neutral-800">
                <div>
                  <span className="text-neutral-600">Target scope:</span>{' '}
                  <strong className="text-black">{archiveModal.scopeDescription}</strong>
                </div>
                <div>
                  <span className="text-neutral-600">Events to archive:</span>{' '}
                  <strong className="text-black text-sm">{archiveModal.matchedCount}</strong>
                </div>
                <p className="text-[11px] text-neutral-600 pt-1">
                  Archived events are hidden from the active dashboard without deleting audit trails.
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setArchiveModal((prev) => ({ ...prev, open: false }))}
                className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-bold text-neutral-800 hover:border-black cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={archiveModal.loadingPreview || archiveModal.submitting || archiveModal.matchedCount === 0}
                onClick={confirmArchive}
                className="px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider disabled:opacity-40 cursor-pointer"
              >
                {archiveModal.submitting ? 'Archiving...' : `Archive ${archiveModal.matchedCount} Event(s)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create 301 / 302 Redirect Modal */}
      {redirectModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={submitCreateRedirect} className="bg-white rounded-2xl border border-neutral-200 shadow-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 border border-amber-200 flex items-center justify-center shrink-0">
                  <ArrowRightLeft className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-black">
                    Create Route Redirect
                  </h3>
                  <p className="text-[11px] text-neutral-600">
                    Internal paths only. Loops, chains, /admin &amp; /api routes are blocked.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRedirectModal((prev) => ({ ...prev, open: false }))}
                className="p-1 text-neutral-600 hover:text-black cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {redirectModal.error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">
                {redirectModal.error}
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold uppercase tracking-wider text-[10px] text-neutral-700 mb-1">
                  Broken Source Path (404 URL)
                </label>
                <input
                  type="text"
                  required
                  value={redirectModal.source_path}
                  onChange={(e) => setRedirectModal((prev) => ({ ...prev, source_path: e.target.value }))}
                  placeholder="/old-product-url"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl font-mono text-xs focus:outline-none focus:border-black"
                />
              </div>

              <div>
                <label className="block font-bold uppercase tracking-wider text-[10px] text-neutral-700 mb-1">
                  Internal Destination Path
                </label>
                <input
                  type="text"
                  required
                  value={redirectModal.destination_path}
                  onChange={(e) => setRedirectModal((prev) => ({ ...prev, destination_path: e.target.value }))}
                  placeholder="/shop"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl font-mono text-xs focus:outline-none focus:border-black"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold uppercase tracking-wider text-[10px] text-neutral-700 mb-1">
                    HTTP Redirect Code
                  </label>
                  <select
                    value={redirectModal.status_code}
                    onChange={(e) => setRedirectModal((prev) => ({ ...prev, status_code: Number(e.target.value) }))}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl font-semibold focus:outline-none focus:border-black"
                  >
                    <option value={302}>302 Temporary Redirect</option>
                    <option value={301}>301 Permanent Redirect</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold uppercase tracking-wider text-[10px] text-neutral-700 mb-1">
                    Internal Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={redirectModal.note}
                    onChange={(e) => setRedirectModal((prev) => ({ ...prev, note: e.target.value }))}
                    placeholder="Reason for redirect"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl text-xs focus:outline-none focus:border-black"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-neutral-50 border border-neutral-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={redirectModal.confirmed}
                  onChange={(e) => setRedirectModal((prev) => ({ ...prev, confirmed: e.target.checked }))}
                  className="mt-0.5 accent-black"
                />
                <span className="text-[11px] text-neutral-800 leading-relaxed">
                  I confirm creating an HTTP <strong>{redirectModal.status_code}</strong> redirect from{' '}
                  <code className="font-mono bg-white px-1 rounded">{redirectModal.source_path || '/...'}</code> to{' '}
                  <code className="font-mono bg-white px-1 rounded">{redirectModal.destination_path || '/...'}</code>.
                </span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRedirectModal((prev) => ({ ...prev, open: false }))}
                className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-bold text-neutral-800 hover:border-black cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={redirectModal.submitting || !redirectModal.confirmed}
                className="px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider disabled:opacity-40 cursor-pointer"
              >
                {redirectModal.submitting ? 'Saving...' : 'Confirm & Create Redirect'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Managed Redirects Drawer */}
      {redirectsDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
          <div className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-neutral-200 flex flex-col">
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between bg-neutral-50">
              <div>
                <h2 className="text-sm font-black uppercase tracking-wider text-black flex items-center gap-2">
                  <Link2 className="w-4 h-4" /> Managed Route Redirects
                </h2>
                <p className="text-[11px] text-neutral-600">
                  Enable or disable active 301/302 storefront redirect rules
                </p>
              </div>
              <button
                onClick={() => setRedirectsDrawerOpen(false)}
                className="p-2 rounded-xl hover:bg-neutral-200 text-neutral-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-3">
              {loadingRedirects ? (
                <div className="p-6 text-center text-xs text-neutral-500">Loading redirects...</div>
              ) : redirects.length === 0 ? (
                <div className="p-8 text-center border border-dashed border-neutral-200 rounded-2xl space-y-2">
                  <p className="text-xs font-bold text-neutral-800">No Redirects Configured</p>
                  <p className="text-[11px] text-neutral-600">
                    Click &quot;Redirect&quot; on any 404 entry in the table to safely redirect broken URLs.
                  </p>
                </div>
              ) : (
                redirects.map((rule) => (
                  <div
                    key={rule.id}
                    className={`rounded-2xl border p-4 space-y-2 text-xs ${
                      rule.enabled ? 'bg-white border-neutral-200' : 'bg-neutral-50 border-neutral-200 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-black text-white font-black text-[10px]">
                          HTTP {rule.status_code}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            rule.enabled
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-neutral-100 text-neutral-600 border-neutral-300'
                          }`}
                        >
                          {rule.enabled ? 'Active' : 'Disabled'}
                        </span>
                      </div>
                      <button
                        onClick={() => toggleRedirectEnabled(rule)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          rule.enabled
                            ? 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        {rule.enabled ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                    <div className="font-mono text-xs break-all text-neutral-900">
                      <span className="font-bold">{rule.source_path}</span>{' '}
                      <span className="text-neutral-500">&rarr;</span>{' '}
                      <span className="text-emerald-800 font-bold">{rule.destination_path}</span>
                    </div>
                    {rule.note && <p className="text-[11px] text-neutral-600">{rule.note}</p>}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PageLogsPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full max-w-[1600px] mx-auto p-6 space-y-4">
          <div className="h-16 bg-white rounded-2xl border border-neutral-200 animate-pulse" />
          <div className="h-64 bg-white rounded-2xl border border-neutral-200 animate-pulse" />
        </div>
      }
    >
      <PageLogsContent />
    </Suspense>
  );
}
