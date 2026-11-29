'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  History,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Terminal,
  Unplug,
  User,
  X,
  XCircle,
  Zap,
} from 'lucide-react';

const STATUS_BADGE_MAP = {
  READY: {
    label: 'Ready',
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
    darkText: 'text-emerald-300',
  },
  BUILDING: {
    label: 'Building',
    pill: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    darkText: 'text-amber-300',
  },
  QUEUED: {
    label: 'Queued',
    pill: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    darkText: 'text-amber-300',
  },
  INITIALIZING: {
    label: 'Initializing',
    pill: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    darkText: 'text-amber-300',
  },
  ERROR: {
    label: 'Error',
    pill: 'bg-red-50 text-red-800 border-red-200',
    dot: 'bg-red-500',
    darkText: 'text-red-400',
  },
  CANCELED: {
    label: 'Canceled',
    pill: 'bg-neutral-100 text-neutral-700 border-neutral-300',
    dot: 'bg-neutral-500',
    darkText: 'text-neutral-300',
  },
};

function getStatusMeta(state) {
  return (
    STATUS_BADGE_MAP[String(state || '').toUpperCase()] || {
      label: state || 'Unknown',
      pill: 'bg-neutral-100 text-neutral-700 border-neutral-300',
      dot: 'bg-neutral-500',
      darkText: 'text-neutral-300',
    }
  );
}

function isBuildActive(state) {
  const s = String(state || '').toUpperCase();
  return s === 'BUILDING' || s === 'QUEUED' || s === 'INITIALIZING';
}

function formatDhakaTime(iso) {
  if (!iso) return 'No build data yet';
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

function formatTimeAgo(dateString) {
  if (!dateString) return '';
  const diffMs = Math.max(0, Date.now() - new Date(dateString).getTime());
  const mins = Math.floor(diffMs / 60000);
  const hours = Math.floor(diffMs / 3600000);
  const days = Math.floor(diffMs / 86400000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  return `${days}d ago`;
}

export default function BuildLogsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  // History filters & pagination
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [targetFilter, setTargetFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  // Selected deployment & terminal log viewer state
  const [selectedDeployment, setSelectedDeployment] = useState(null);
  const [logLines, setLogLines] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsError, setLogsError] = useState('');
  const [logsTruncated, setLogsTruncated] = useState(false);
  const [eventsRateLimit, setEventsRateLimit] = useState(null);

  const [logSearch, setLogSearch] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);

  // Phase 3 Redeploy / Rollback confirmation & execution
  const [confirmAction, setConfirmAction] = useState(null); // { action: 'redeploy' | 'rollback', deployment }
  const [actionBusy, setActionBusy] = useState(false);
  const [toast, setToast] = useState(null);

  const logsEndRef = useRef(null);
  const firstErrorRef = useRef(null);

  const showToast = useCallback((type, text) => {
    setToast({ id: Date.now(), type, text });
  }, []);

  useEffect(() => {
    if (!toast || toast.type !== 'success') return;
    const t = setTimeout(() => {
      setToast((curr) => (curr?.id === toast.id ? null : curr));
    }, 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const fetchBuildLogs = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
        setFetchError('');
      }
      try {
        const qs = new URLSearchParams({
          q,
          state: stateFilter,
          target: targetFilter,
          page: String(page),
          pageSize: '10',
        });
        const res = await fetch(`/api/admin/build-logs?${qs.toString()}`, {
          credentials: 'include',
        });
        const json = await res.json().catch(() => null);

        if (!res.ok || !json?.success) {
          setData(json || { connectionState: 'api_error' });
          setFetchError(json?.error || `Vercel API error (HTTP ${res.status})`);
          return;
        }

        setData(json);
        setFetchError('');

        if (Array.isArray(json.deployments) && json.deployments.length > 0) {
          setSelectedDeployment((prev) => {
            if (prev) {
              const updatedMatch = json.deployments.find((d) => d.id === prev.id);
              if (updatedMatch) return updatedMatch;
            }
            return json.deployments[0];
          });
        } else {
          setSelectedDeployment(null);
        }
      } catch (err) {
        if (!silent) setFetchError(err?.message || 'Network error while loading deployments.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [q, stateFilter, targetFilter, page]
  );

  useEffect(() => {
    fetchBuildLogs();
  }, [fetchBuildLogs]);

  const fetchLogsForDeployment = useCallback(async (deploymentId, { silent = false } = {}) => {
    if (!deploymentId) {
      setLogLines([]);
      setLogsError('');
      setLogsTruncated(false);
      return;
    }

    if (!silent) {
      setLogsLoading(true);
      setLogsError('');
    }
    try {
      const res = await fetch(
        `/api/admin/build-logs/events?deploymentId=${encodeURIComponent(deploymentId)}`,
        { credentials: 'include' }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        if (!silent) setLogsError(json?.error || `Failed to load logs (HTTP ${res.status})`);
        if (json?.rateLimit) setEventsRateLimit(json.rateLimit);
        return;
      }
      setLogLines(Array.isArray(json.lines) ? json.lines : []);
      setLogsTruncated(Boolean(json.truncated));
      setEventsRateLimit(json.rateLimit || null);
      setLogsError('');
    } catch (err) {
      if (!silent) setLogsError(err?.message || 'Network error while loading build logs.');
    } finally {
      if (!silent) setLogsLoading(false);
    }
  }, []);

  // Load logs whenever selected deployment changes
  useEffect(() => {
    if (!selectedDeployment?.deployment_id) {
      setLogLines([]);
      setLogsError('');
      return;
    }
    fetchLogsForDeployment(selectedDeployment.deployment_id);
  }, [selectedDeployment?.deployment_id, fetchLogsForDeployment]);

  // Live polling ONLY while selected deployment (or any listed deployment) is active; stops immediately on finish or unmount
  const anyActiveBuild = useMemo(
    () => (data?.deployments || []).some((d) => isBuildActive(d.state)),
    [data?.deployments]
  );
  const selectedIsActive = isBuildActive(selectedDeployment?.state);

  useEffect(() => {
    if (!selectedIsActive && !anyActiveBuild) return;

    const intervalMs = eventsRateLimit?.remaining !== null && eventsRateLimit?.remaining < 5 ? 6000 : 3000;
    const timer = setInterval(() => {
      fetchBuildLogs({ silent: true });
      if (selectedDeployment?.deployment_id && selectedIsActive) {
        fetchLogsForDeployment(selectedDeployment.deployment_id, { silent: true });
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [
    selectedIsActive,
    anyActiveBuild,
    selectedDeployment?.deployment_id,
    eventsRateLimit?.remaining,
    fetchBuildLogs,
    fetchLogsForDeployment,
  ]);

  // Auto-scroll when enabled and new lines arrive
  useEffect(() => {
    if (autoScroll && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [logLines.length, autoScroll]);

  // Escape closes fullscreen or confirmation modal
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (confirmAction && !actionBusy) setConfirmAction(null);
      else if (fullscreen) setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmAction, actionBusy, fullscreen]);

  const filteredLogLines = useMemo(() => {
    const term = logSearch.trim().toLowerCase();
    if (!term) return logLines;
    return logLines.filter((l) => String(l.text || '').toLowerCase().includes(term));
  }, [logLines, logSearch]);

  const errorCount = useMemo(
    () => logLines.filter((l) => l.level === 'error').length,
    [logLines]
  );
  const firstErrorIndex = useMemo(
    () => filteredLogLines.findIndex((l) => l.level === 'error'),
    [filteredLogLines]
  );

  const handleCopyLogs = async () => {
    if (!logLines.length) return;
    const plainText = logLines.map((l) => l.text).join('\n');
    try {
      await navigator.clipboard.writeText(plainText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('error', 'Clipboard access denied.');
    }
  };

  const handleDownloadLogs = () => {
    if (!logLines.length || !selectedDeployment) return;
    const plainText = logLines
      .map((l) => `${l.timestamp ? `[${l.timestamp}] ` : ''}${l.text}`)
      .join('\n');
    const blob = new Blob([plainText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedDeployment.deployment_id}.log`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleJumpToFirstError = () => {
    if (firstErrorRef.current) {
      setAutoScroll(false);
      firstErrorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleConfirmDeployAction = async () => {
    if (!confirmAction || actionBusy) return;
    setActionBusy(true);
    try {
      const res = await fetch('/api/admin/build-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: confirmAction.action,
          deploymentId: confirmAction.deployment.deployment_id,
          target: confirmAction.deployment.target,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        showToast('error', json?.error || `Failed to trigger ${confirmAction.action}.`);
        return;
      }
      showToast('success', json.message || `${confirmAction.action} queued successfully.`);
      setConfirmAction(null);
      fetchBuildLogs();
    } catch {
      showToast('error', `Network error while attempting ${confirmAction.action}.`);
    } finally {
      setActionBusy(false);
    }
  };

  const connectionState =
    loading && !data
      ? 'loading'
      : fetchError
      ? 'api_error'
      : data?.connectionState || 'not_connected';

  const deployments = data?.deployments || [];
  const pagination = data?.pagination || { page: 1, pageSize: 10, total: 0, totalPages: 1 };
  const stats = data?.stats || null;
  const project = data?.project || null;
  const syncedAt = data?.syncedAt || null;
  const canMutate = Boolean(data?.permissions?.canMutate);
  const isSynced = connectionState === 'connected' || connectionState === 'no_builds';
  const latestMeta = stats?.latestState ? getStatusMeta(stats.latestState) : null;
  const activeRateLimit = eventsRateLimit || data?.rateLimit || null;

  return (
    <div className="max-w-7xl mx-auto pt-6 space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-neutral-200">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-black uppercase tracking-wider text-black">
              Deployments & Build Logs
            </h1>

            {connectionState === 'loading' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-neutral-100 text-neutral-700 border border-neutral-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Loading
              </span>
            )}
            {isSynced && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Connected · Synced
              </span>
            )}
            {connectionState === 'not_connected' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200">
                <Unplug className="w-3.5 h-3.5" />
                Not Connected
              </span>
            )}
            {connectionState === 'api_error' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-red-50 text-red-800 border border-red-200">
                <XCircle className="w-3.5 h-3.5" />
                API Error
              </span>
            )}
          </div>

          <p className="text-neutral-600 text-sm mt-1">
            {project?.name
              ? `Project: ${project.name}${project.primaryDomain ? ` · ${project.primaryDomain}` : ''}`
              : 'Real-time Vercel project connection status, release history, and sanitized build logs.'}
          </p>
          {syncedAt && (
            <p className="text-xs text-neutral-600 mt-1">
              Last updated (Asia/Dhaka): <strong className="text-black">{formatDhakaTime(syncedAt)}</strong>
              {activeRateLimit?.remaining !== null && activeRateLimit?.limit !== null && (
                <span className="ml-3 text-neutral-600">
                  · API Quota: <strong className="text-black">{activeRateLimit.remaining}/{activeRateLimit.limit}</strong>
                </span>
              )}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          <button
            type="button"
            onClick={() => fetchBuildLogs()}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-neutral-50 text-black border border-neutral-300 hover:border-black rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>

          {project?.consoleUrl && (
            <a
              href={project.consoleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-4 py-2.5 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
            >
              Vercel Console
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Explicit Not Connected State */}
      {connectionState === 'not_connected' && (
        <div
          role="status"
          className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3.5">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <h2 className="text-sm font-black uppercase tracking-wider text-black">
                Vercel Integration Not Connected
              </h2>
              <p className="text-sm text-neutral-700 leading-relaxed">
                Live deployment history and logs require server-side credentials for your Vestro Wear House Vercel project. Missing environment variable(s):{' '}
                <code className="bg-white border border-amber-200 px-1.5 py-0.5 rounded font-mono text-xs text-black">
                  {(data?.missingEnv || ['VERCEL_API_TOKEN', 'VERCEL_PROJECT_ID']).join(', ')}
                </code>
                {data?.configured?.hasTeamId === false && (
                  <>
                    {' '}
                    (plus{' '}
                    <code className="bg-white border border-amber-200 px-1.5 py-0.5 rounded font-mono text-xs text-black">
                      VERCEL_TEAM_ID
                    </code>{' '}
                    if owned by a Team)
                  </>
                )}
                .
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fetchBuildLogs()}
            disabled={loading}
            className="self-start shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Explicit API Error State */}
      {connectionState === 'api_error' && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3.5">
            <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-red-900">
                Vercel API Request Failed
              </h2>
              <p className="text-sm text-red-800 mt-1">{fetchError}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fetchBuildLogs()}
            disabled={loading}
            className="self-start shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* KPI Ribbon (Real Data Only) */}
      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm animate-pulse space-y-2.5">
              <div className="h-3 w-24 bg-neutral-200 rounded" />
              <div className="h-5 w-32 bg-neutral-200 rounded" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm hover:border-black transition-all flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-xs text-neutral-600 font-bold uppercase tracking-wider block">
                Latest Production
              </span>
              {latestMeta ? (
                <span className={`inline-flex items-center gap-1.5 mt-1 px-2 py-0.5 rounded-full text-xs font-bold border ${latestMeta.pill}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${latestMeta.dot}`} />
                  {latestMeta.label} ({stats.latestTarget})
                </span>
              ) : (
                <span className="text-sm font-black text-black block truncate mt-0.5">
                  No build data yet
                </span>
              )}
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm hover:border-black transition-all flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-xs text-neutral-600 font-bold uppercase tracking-wider block">
                Avg. Build Time
              </span>
              <span className="text-sm font-black text-black truncate block mt-0.5">
                {stats?.avgBuildTimeSec !== null && stats?.avgBuildTimeSec !== undefined
                  ? `${stats.avgBuildTimeSec}s (last ${stats.finishedSampleSize} finished)`
                  : 'No build data yet'}
              </span>
            </div>
          </div>

          <div
            className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm hover:border-black transition-all flex items-center gap-3"
            title={stats?.canceledRule || ''}
          >
            <div className="w-10 h-10 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-xs text-neutral-600 font-bold uppercase tracking-wider block">
                Success Rate (Last 10)
              </span>
              <span className="text-sm font-black text-black truncate block mt-0.5">
                {stats?.successRate !== null && stats?.successRate !== undefined
                  ? `${stats.successRate}% (${stats.readyCount}/${stats.finishedSampleSize})`
                  : 'No build data yet'}
              </span>
              {stats?.finishedSampleSize > 0 && (
                <span className="text-[11px] text-neutral-600 block">
                  {stats.canceledCount} canceled counted as non-ready
                </span>
              )}
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm hover:border-black transition-all flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
              <Server className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-xs text-neutral-600 font-bold uppercase tracking-wider block">
                Target & Region
              </span>
              <span className="text-sm font-black text-black truncate block mt-0.5" title={project?.primaryDomain || ''}>
                {project?.primaryDomain
                  ? `${project.primaryDomain}${project.region ? ` (${project.region})` : ''}`
                  : 'No build data yet'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Main Responsive Split Layout (Mobile: History first, Log viewer below) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Release History Panel */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-neutral-200 flex flex-col space-y-3.5">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
            <span className="text-xs font-black text-black uppercase tracking-wider flex items-center gap-1.5">
              <History className="w-4 h-4" />
              Release History
            </span>
            <span className="text-xs text-neutral-600 font-bold">
              {pagination.total} {pagination.total === 1 ? 'Build' : 'Builds'}
            </span>
          </div>

          {/* Search & Filters */}
          <div className="space-y-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setQ(searchInput);
                setPage(1);
              }}
              className="flex gap-1.5"
            >
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search commit, branch, author, ID..."
                  className="w-full pl-8 pr-2.5 py-2 text-xs border border-neutral-300 rounded-xl bg-white text-black placeholder:text-neutral-500 focus:outline-none focus:border-black focus-visible:ring-2 focus-visible:ring-black"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-2 rounded-xl bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
              >
                Find
              </button>
            </form>

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Filter releases by status"
                value={stateFilter}
                onChange={(e) => {
                  setStateFilter(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-xs font-semibold border border-neutral-300 rounded-xl bg-white text-black focus:outline-none focus:border-black focus-visible:ring-2 focus-visible:ring-black"
              >
                <option value="ALL">All Statuses</option>
                <option value="READY">Ready</option>
                <option value="ACTIVE">Building / Queued</option>
                <option value="ERROR">Error</option>
                <option value="CANCELED">Canceled</option>
              </select>

              <select
                aria-label="Filter releases by environment"
                value={targetFilter}
                onChange={(e) => {
                  setTargetFilter(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-xs font-semibold border border-neutral-300 rounded-xl bg-white text-black focus:outline-none focus:border-black focus-visible:ring-2 focus-visible:ring-black"
              >
                <option value="ALL">All Environments</option>
                <option value="production">Production</option>
                <option value="preview">Preview</option>
              </select>
            </div>
          </div>

          {/* Deployment Cards */}
          {loading && !data ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="p-4 rounded-xl border border-neutral-200 animate-pulse space-y-2">
                  <div className="h-3 w-20 bg-neutral-200 rounded" />
                  <div className="h-4 w-full bg-neutral-200 rounded" />
                </div>
              ))}
            </div>
          ) : deployments.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <Server className="w-7 h-7 text-neutral-400 mx-auto" />
              <p className="text-sm font-bold text-black">
                {connectionState === 'not_connected'
                  ? 'Not Connected'
                  : connectionState === 'api_error'
                  ? 'Could not load builds'
                  : 'No build data yet'}
              </p>
              <p className="text-xs text-neutral-600">
                {q || stateFilter !== 'ALL' || targetFilter !== 'ALL'
                  ? 'Try clearing search or filter criteria.'
                  : connectionState === 'no_builds'
                  ? 'Connected to Vercel project, but no deployments exist yet.'
                  : 'Deployments from Vercel will appear here once connected.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 overflow-y-auto max-h-[560px] pr-1">
              {deployments.map((dep) => {
                const isSelected = selectedDeployment?.id === dep.id;
                const sMeta = getStatusMeta(dep.state);
                const canRollbackThis =
                  canMutate && !dep.isCurrent && dep.target === 'production' && dep.state === 'READY';

                return (
                  <div
                    key={dep.id}
                    className={`p-3.5 rounded-xl border transition-all ${
                      isSelected
                        ? 'bg-neutral-900 text-white border-black shadow-sm'
                        : 'bg-neutral-50 hover:bg-neutral-100 border-neutral-200 text-black'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDeployment(dep)}
                      className="w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                            isSelected ? sMeta.darkText : 'text-neutral-900'
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full ${sMeta.dot}`} />
                          {sMeta.label}
                          {dep.isCurrent && (
                            <span className="ml-1 px-1.5 py-0.5 text-[10px] rounded bg-emerald-600 text-white uppercase font-black">
                              Current
                            </span>
                          )}
                        </span>

                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            dep.target === 'production'
                              ? isSelected
                                ? 'bg-white/15 text-white'
                                : 'bg-black text-white'
                              : isSelected
                              ? 'bg-neutral-800 text-neutral-300'
                              : 'bg-neutral-200 text-neutral-800'
                          }`}
                        >
                          {dep.target}
                        </span>
                      </div>

                      <p className={`text-xs font-bold line-clamp-2 leading-snug ${isSelected ? 'text-white' : 'text-neutral-900'}`}>
                        {dep.commit_message}
                      </p>

                      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[11px] ${isSelected ? 'text-neutral-300' : 'text-neutral-600'}`}>
                        <span className="inline-flex items-center gap-1 font-mono">
                          <GitBranch className="w-3 h-3 shrink-0" />
                          {dep.branch || 'main'}
                          {dep.commit_sha ? ` (${dep.commit_sha})` : ''}
                        </span>
                        {dep.author && (
                          <span className="inline-flex items-center gap-1">
                            <User className="w-3 h-3 shrink-0" />
                            {dep.author}
                          </span>
                        )}
                      </div>

                      <div className={`flex items-center justify-between mt-2 pt-2 border-t text-[11px] font-mono ${isSelected ? 'border-neutral-800 text-neutral-300' : 'border-neutral-200 text-neutral-600'}`}>
                        <span>{formatTimeAgo(dep.created_at)} · {formatDhakaTime(dep.created_at)}</span>
                        <span>{dep.duration_sec !== null && dep.duration_sec !== undefined ? `${dep.duration_sec}s` : '—'}</span>
                      </div>
                    </button>

                    {/* Quick Actions Row */}
                    <div className={`flex flex-wrap items-center justify-between gap-2 mt-2.5 pt-2 border-t ${isSelected ? 'border-neutral-800' : 'border-neutral-200'}`}>
                      {dep.url ? (
                        <a
                          href={dep.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`text-[11px] font-bold inline-flex items-center gap-1 hover:underline ${
                            isSelected ? 'text-neutral-200' : 'text-neutral-800'
                          }`}
                        >
                          Deployment Link
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span />
                      )}

                      {canMutate && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => setConfirmAction({ action: 'redeploy', deployment: dep })}
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold uppercase border transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black ${
                              isSelected
                                ? 'border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-white'
                                : 'border-neutral-300 bg-white hover:border-black text-black'
                            }`}
                          >
                            Redeploy
                          </button>

                          {canRollbackThis && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => setConfirmAction({ action: 'rollback', deployment: dep })}
                              className="px-2 py-1 rounded-lg text-[11px] font-bold uppercase border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                            >
                              Rollback
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="pt-2 border-t border-neutral-200 flex items-center justify-between text-xs">
              <span className="text-neutral-600 font-semibold">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={pagination.page <= 1}
                  aria-label="Previous deployments page"
                  className="p-1.5 rounded-lg border border-neutral-300 disabled:opacity-40 hover:border-black cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  disabled={pagination.page >= pagination.totalPages}
                  aria-label="Next deployments page"
                  className="p-1.5 rounded-lg border border-neutral-300 disabled:opacity-40 hover:border-black cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Interactive Build Log Terminal Viewer */}
        <div
          className={
            fullscreen
              ? 'fixed inset-0 z-50 bg-neutral-950 flex flex-col overflow-hidden font-mono text-sm'
              : 'lg:col-span-2 bg-neutral-950 rounded-2xl shadow-xl border border-neutral-800 flex flex-col overflow-hidden font-mono text-sm'
          }
        >
          {/* Titlebar & Controls */}
          <div className="bg-neutral-900 px-4 py-3 border-b border-neutral-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-3 h-3 rounded-full bg-rose-500 inline-block shrink-0" />
                <span className="w-3 h-3 rounded-full bg-amber-500 inline-block shrink-0" />
                <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block shrink-0" />
                <span className="text-neutral-100 ml-1 text-xs font-bold flex items-center gap-1.5 truncate">
                  <Terminal className="w-4 h-4 text-neutral-300 shrink-0" />
                  {selectedDeployment ? selectedDeployment.deployment_id : 'build-log-viewer'}
                </span>
                {selectedIsActive && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Live Polling
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {errorCount > 0 && firstErrorIndex >= 0 && (
                  <button
                    type="button"
                    onClick={handleJumpToFirstError}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-[11px] font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    <ArrowDownCircle className="w-3.5 h-3.5" />
                    Jump to First Error ({errorCount})
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setAutoScroll((v) => !v)}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                    autoScroll
                      ? 'bg-neutral-800 border-neutral-600 text-emerald-300'
                      : 'bg-neutral-900 border-neutral-700 text-neutral-300'
                  }`}
                >
                  Auto-scroll: {autoScroll ? 'ON' : 'OFF'}
                </button>

                <button
                  type="button"
                  onClick={handleCopyLogs}
                  disabled={logLines.length === 0}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-[11px] disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>

                <button
                  type="button"
                  onClick={handleDownloadLogs}
                  disabled={logLines.length === 0}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-[11px] disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>

                <button
                  type="button"
                  onClick={() => setFullscreen((f) => !f)}
                  aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen log viewer'}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-[11px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* Log Search Input */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Search inside build logs (masked plain text)..."
                  className="w-full pl-8 pr-8 py-1.5 text-xs rounded-lg bg-neutral-950 border border-neutral-700 text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-white"
                />
                {logSearch && (
                  <button
                    type="button"
                    onClick={() => setLogSearch('')}
                    aria-label="Clear log search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <span className="text-[11px] text-neutral-300 tabular-nums">
                {filteredLogLines.length} / {logLines.length} lines
              </span>
            </div>
          </div>

          {/* Terminal Body (Taller + Brighter + Plain Text Only) */}
          <div
            className={`p-5 flex-1 overflow-y-auto space-y-1 text-neutral-100 leading-relaxed text-[13px] ${
              fullscreen ? '' : 'min-h-[540px] max-h-[680px]'
            }`}
          >
            <div className="text-neutral-300 pb-2.5 mb-2 border-b border-neutral-800 text-xs flex flex-wrap items-center justify-between gap-2">
              <span>
                Framework: {project?.framework || 'nextjs'}
                {data?.nextVersion ? ` · Next.js v${data.nextVersion}` : ''}
                {selectedDeployment?.region || project?.region
                  ? ` · Region: ${selectedDeployment?.region || project?.region}`
                  : ''}
              </span>
              <span className="text-neutral-400">Secrets redacted server-side</span>
            </div>

            {logsTruncated && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-amber-950/60 border border-amber-700/60 text-amber-200 text-xs">
                Notice: Deployment log exceeded 2,500 lines and was truncated. Open Vercel Console for full archive.
              </div>
            )}

            {logsLoading ? (
              <div className="py-16 flex items-center justify-center gap-2 text-neutral-200 text-sm">
                <Loader2 className="w-4 h-4 animate-spin" />
                Fetching sanitized Vercel build events...
              </div>
            ) : logsError ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm text-red-300 font-bold">{logsError}</p>
                {selectedDeployment?.deployment_id && (
                  <button
                    type="button"
                    onClick={() => fetchLogsForDeployment(selectedDeployment.deployment_id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry Logs
                  </button>
                )}
              </div>
            ) : filteredLogLines.length > 0 ? (
              filteredLogLines.map((line, idx) => {
                const isErr = line.level === 'error';
                const isWarn = line.level === 'warn';
                const rowClass = isErr
                  ? 'bg-red-950/50 text-red-200 rounded px-1.5 py-0.5'
                  : isWarn
                  ? 'bg-amber-950/40 text-amber-200 rounded px-1.5 py-0.5'
                  : 'text-neutral-100 px-1.5 py-0.5';

                return (
                  <div
                    key={`${line.id}-${idx}`}
                    ref={idx === firstErrorIndex ? firstErrorRef : undefined}
                    className={`flex items-start gap-3 ${rowClass}`}
                  >
                    <span className="text-neutral-500 select-none text-[11px] w-8 shrink-0 text-right tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="flex-1 whitespace-pre-wrap break-words">{line.text}</span>
                  </div>
                );
              })
            ) : (
              <div className="text-neutral-300 py-16 text-center text-sm">
                {connectionState === 'not_connected'
                  ? 'Connect VERCEL_API_TOKEN and VERCEL_PROJECT_ID on the server to load real deployments and logs.'
                  : connectionState === 'api_error'
                  ? 'Deployment logs unavailable due to a Vercel API error.'
                  : selectedDeployment
                  ? logSearch
                    ? `No log lines matching "${logSearch}".`
                    : 'No log output returned for this deployment yet.'
                  : 'No build data yet.'}
              </div>
            )}

            <div ref={logsEndRef} />
          </div>

          {/* Terminal Footer */}
          <div className="bg-neutral-900 px-4 py-2.5 border-t border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-200">
            <span className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  isSynced
                    ? 'bg-emerald-400'
                    : connectionState === 'api_error'
                    ? 'bg-red-400'
                    : 'bg-amber-400'
                }`}
              />
              {isSynced
                ? 'Synced with Vercel API'
                : connectionState === 'api_error'
                ? 'Vercel API Error'
                : 'Not Connected'}
            </span>
            <span>Target: {project?.primaryDomain || 'No build data yet'}</span>
          </div>
        </div>
      </div>

      {/* Confirmation Modal for Redeploy / Rollback */}
      {confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="deploy-action-modal-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => {
            if (!actionBusy) setConfirmAction(null);
          }}
        >
          <div
            className="bg-white rounded-2xl border border-neutral-200 shadow-2xl max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`p-6 border-b flex items-start gap-3 ${
                confirmAction.action === 'rollback'
                  ? 'bg-amber-50 border-amber-200'
                  : 'bg-neutral-50 border-neutral-200'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 ${
                  confirmAction.action === 'rollback' ? 'bg-amber-600' : 'bg-black'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 id="deploy-action-modal-title" className="text-base font-black uppercase tracking-wider text-black">
                  Confirm {confirmAction.action === 'rollback' ? 'Production Rollback' : 'Redeploy'}
                </h3>
                <p className="text-xs font-mono text-neutral-700 truncate mt-0.5">
                  {confirmAction.deployment.deployment_id}
                </p>
              </div>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmAction(null)}
                aria-label="Close modal"
                className="p-1 text-neutral-600 hover:text-black rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm text-neutral-700">
              <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 text-xs space-y-1">
                <p>
                  <strong className="text-black">Commit:</strong> {confirmAction.deployment.commit_message}
                </p>
                <p>
                  <strong className="text-black">Environment:</strong> {confirmAction.deployment.target}
                </p>
                {confirmAction.deployment.branch && (
                  <p>
                    <strong className="text-black">Branch:</strong> {confirmAction.deployment.branch}
                  </p>
                )}
              </div>

              {confirmAction.action === 'rollback' ? (
                <p className="text-xs text-neutral-700 leading-relaxed">
                  Rolling back instantly points production traffic to this previous deployment without rebuilding.{' '}
                  <strong className="text-black">Note:</strong> Vercel Hobby plans allow rolling back only to the immediately previous production deployment.
                </p>
              ) : (
                <p className="text-xs text-neutral-700 leading-relaxed">
                  This creates a fresh build using the snapshot and configuration of the selected deployment.
                </p>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => setConfirmAction(null)}
                  className="px-4 py-2.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-bold uppercase tracking-wider text-neutral-800 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleConfirmDeployAction}
                  className={`px-4 py-2.5 rounded-xl text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                    confirmAction.action === 'rollback'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-black hover:bg-neutral-800'
                  }`}
                >
                  {actionBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  {confirmAction.action === 'rollback' ? 'Yes, Rollback Now' : 'Yes, Redeploy'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Feedback */}
      {toast && (
        <div
          role={toast.type === 'error' ? 'alert' : 'status'}
          className={`fixed bottom-5 right-5 z-50 max-w-md rounded-2xl border shadow-xl p-4 flex items-start gap-3 bg-white ${
            toast.type === 'success' ? 'border-emerald-300' : 'border-red-300'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          )}
          <div className="flex-1 min-w-0">
            <p className="text-xs font-black uppercase tracking-wider text-black">
              {toast.type === 'success' ? 'Deployment Action Queued' : 'Deployment Action Failed'}
            </p>
            <p className="text-xs text-neutral-700 mt-0.5 break-words">{toast.text}</p>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss toast"
            className="p-1 text-neutral-500 hover:text-black rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
