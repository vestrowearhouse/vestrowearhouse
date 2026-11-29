'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitBranch,
  Loader2,
  RefreshCw,
  RotateCcw,
  Server,
  Terminal,
  Unplug,
  XCircle,
  Zap,
} from 'lucide-react';

const STATUS_BADGE_MAP = {
  READY: {
    label: 'Ready',
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
    darkText: 'text-emerald-400',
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
    darkText: 'text-neutral-400',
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
  const now = new Date();
  const past = new Date(dateString);
  const diffMs = Math.max(0, now - past);
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${diffDays}d ago`;
}

export default function BuildLogsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [selectedDeployment, setSelectedDeployment] = useState(null);

  const fetchBuildLogs = useCallback(async () => {
    setLoading(true);
    setFetchError('');
    try {
      const res = await fetch('/api/admin/build-logs', { credentials: 'include' });
      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        setData(json || { connectionState: 'api_error' });
        setFetchError(json?.error || `Vercel API error (HTTP ${res.status})`);
        return;
      }

      setData(json);
      if (Array.isArray(json.deployments) && json.deployments.length > 0) {
        setSelectedDeployment((prev) => {
          if (prev) {
            const match = json.deployments.find((d) => d.id === prev.id);
            if (match) return match;
          }
          return json.deployments[0];
        });
      } else {
        setSelectedDeployment(null);
      }
    } catch (err) {
      setFetchError(err?.message || 'Network error while loading deployments.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBuildLogs();
  }, [fetchBuildLogs]);

  const connectionState = loading && !data
    ? 'loading'
    : fetchError
    ? 'api_error'
    : data?.connectionState || 'not_connected';

  const deployments = data?.deployments || [];
  const stats = data?.stats || null;
  const project = data?.project || null;
  const syncedAt = data?.syncedAt || null;

  const isSynced = connectionState === 'connected' || connectionState === 'no_builds';
  const latestMeta = stats?.latestState ? getStatusMeta(stats.latestState) : null;

  return (
    <div className="max-w-7xl mx-auto pt-6 space-y-6 pb-12">
      {/* Header */}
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
              : 'Real-time Vercel project connection status, release history, and deployment logs.'}
          </p>
          {syncedAt && (
            <p className="text-xs text-neutral-600 mt-1">
              Last updated (Asia/Dhaka): <strong className="text-black">{formatDhakaTime(syncedAt)}</strong>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          <button
            type="button"
            onClick={fetchBuildLogs}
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
                Live deployment data cannot load until server-side Vercel credentials for your Vestro Wear House project are configured. Missing environment variable(s):{' '}
                <code className="bg-white border border-amber-200 px-1.5 py-0.5 rounded font-mono text-xs text-black">
                  {(data?.missingEnv || ['VERCEL_API_TOKEN', 'VERCEL_PROJECT_ID']).join(', ')}
                </code>
                {data?.configured?.hasTeamId === false && (
                  <> (plus <code className="bg-white border border-amber-200 px-1.5 py-0.5 rounded font-mono text-xs text-black">VERCEL_TEAM_ID</code> if under a Vercel Team)</>
                )}
                .
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={fetchBuildLogs}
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
            onClick={fetchBuildLogs}
            disabled={loading}
            className="self-start shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* KPI Cards (Real Data Only — "No build data yet" when empty) */}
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
                Latest Status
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
                  ? `${stats.avgBuildTimeSec}s`
                  : 'No build data yet'}
              </span>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm hover:border-black transition-all flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-xs text-neutral-600 font-bold uppercase tracking-wider block">
                Build Success
              </span>
              <span className="text-sm font-black text-black truncate block mt-0.5">
                {stats?.successRate !== null && stats?.successRate !== undefined
                  ? `${stats.successRate}%`
                  : 'No build data yet'}
              </span>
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

      {/* Split Layout: Mobile shows History first, Terminal below */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Release History */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-neutral-200 flex flex-col space-y-3">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
            <span className="text-xs font-black text-black uppercase tracking-wider">
              Release History
            </span>
            <span className="text-xs text-neutral-600 font-bold">
              {deployments.length} {deployments.length === 1 ? 'Build' : 'Builds'}
            </span>
          </div>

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
                {connectionState === 'no_builds'
                  ? 'Connected to Vercel project, but no deployments were found yet.'
                  : 'Real deployments will list here once Vercel API access succeeds.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 overflow-y-auto max-h-[540px] pr-1">
              {deployments.map((dep) => {
                const isSelected = selectedDeployment?.id === dep.id;
                const sMeta = getStatusMeta(dep.state);
                return (
                  <button
                    key={dep.id}
                    type="button"
                    onClick={() => setSelectedDeployment(dep)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black ${
                      isSelected
                        ? 'bg-neutral-900 text-white border-black shadow-sm'
                        : 'bg-neutral-50 hover:bg-neutral-100 border-neutral-200 text-black'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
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
                      <span className={`text-xs font-medium ${isSelected ? 'text-neutral-300' : 'text-neutral-600'}`}>
                        {formatTimeAgo(dep.created_at)}
                      </span>
                    </div>

                    <p className={`text-xs font-bold line-clamp-2 leading-snug ${isSelected ? 'text-white' : 'text-neutral-900'}`}>
                      {dep.commit_message}
                    </p>

                    <div
                      className={`flex flex-wrap items-center justify-between gap-1 mt-2 pt-2 border-t text-[11px] font-mono ${
                        isSelected ? 'border-neutral-800 text-neutral-300' : 'border-neutral-200 text-neutral-600'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1 truncate max-w-[160px]">
                        <GitBranch className="w-3 h-3 shrink-0" />
                        {dep.branch || dep.target}
                      </span>
                      <span>
                        {dep.duration_sec !== null && dep.duration_sec !== undefined
                          ? `${dep.duration_sec}s`
                          : 'No duration'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Terminal Overview Panel (Phase 2 adds full streamed/polled Vercel build event logs) */}
        <div className="lg:col-span-2 bg-gray-950 rounded-2xl shadow-xl border border-gray-800 flex flex-col overflow-hidden font-mono text-sm">
          <div className="bg-gray-900 px-4 py-3 border-b border-gray-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-3 h-3 rounded-full bg-rose-500 inline-block shrink-0" />
              <span className="w-3 h-3 rounded-full bg-amber-500 inline-block shrink-0" />
              <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block shrink-0" />
              <span className="text-gray-200 ml-2 text-xs font-bold flex items-center gap-1.5 truncate">
                <Terminal className="w-4 h-4 text-gray-300 shrink-0" />
                {selectedDeployment ? selectedDeployment.deployment_id : 'deployment-telemetry'}
              </span>
            </div>

            {selectedDeployment?.url && (
              <a
                href={selectedDeployment.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-gray-200 hover:text-white inline-flex items-center gap-1 px-2.5 py-1 rounded bg-gray-800 hover:bg-gray-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                Open Deployment
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          <div className="p-5 flex-1 overflow-y-auto min-h-[380px] max-h-[580px] space-y-2.5 text-gray-200 leading-relaxed">
            <div className="text-gray-400 pb-2.5 border-b border-gray-800 text-xs">
              Framework: {project?.framework || 'nextjs'}
              {data?.nextVersion ? ` · Next.js v${data.nextVersion}` : ''}
              {selectedDeployment?.region || project?.region
                ? ` · Region: ${selectedDeployment?.region || project?.region}`
                : ''}
            </div>

            {selectedDeployment ? (
              <div className="space-y-2 text-xs">
                <p className="text-white font-bold">
                  Deployment {selectedDeployment.deployment_id} ({getStatusMeta(selectedDeployment.state).label})
                </p>
                <p className="text-gray-300">Environment: {selectedDeployment.target}</p>
                {selectedDeployment.branch && (
                  <p className="text-gray-300">Branch: {selectedDeployment.branch}</p>
                )}
                {selectedDeployment.author && (
                  <p className="text-gray-300">Author: {selectedDeployment.author}</p>
                )}
                <p className="text-gray-300">Commit: {selectedDeployment.commit_message}</p>
                <p className="text-gray-300">Created: {formatDhakaTime(selectedDeployment.created_at)}</p>
                <p className="text-gray-400 pt-2">
                  Detailed event log viewer & live log updates will stream here in Phase 2.
                </p>
              </div>
            ) : (
              <div className="text-gray-400 py-14 text-center text-sm">
                {connectionState === 'not_connected'
                  ? 'Connect VERCEL_API_TOKEN and VERCEL_PROJECT_ID on the server to load real deployments.'
                  : connectionState === 'api_error'
                  ? 'Deployment data unavailable due to a Vercel API error.'
                  : 'No build data yet.'}
              </div>
            )}
          </div>

          <div className="bg-gray-900 px-4 py-2.5 border-t border-gray-800 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-300">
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
            <span>
              Target: {project?.primaryDomain || 'No build data yet'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
