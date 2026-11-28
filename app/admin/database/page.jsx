'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { databaseService } from '@/lib/database-service';
import {
  Database, Table2, Search, ChevronLeft, ChevronRight,
  RefreshCw, ChevronUp, ChevronDown, Eye, Layers,
  Activity, HardDrive, Users, Hash, ShieldCheck,
  Lock, ArrowUpDown, BarChart3, Rows3, Pause, Zap, X
} from 'lucide-react';

// ─── Constants & Helpers ──────────────────────────────────────────────────────

const TABLE_COLORS = [
  '#000000', '#262626', '#404040', '#525252', '#737373',
  '#171717', '#3f3f46', '#52525b', '#71717a', '#a1a1aa',
  '#27272a', '#09090b', '#44403c', '#57534e', '#78716c', '#a8a29e'
];

const DB_CAPACITY_MB = 500; // Standard Supabase free-tier reference

function typeTag(type = '') {
  const t = type.toLowerCase();
  if (t.includes('uuid')) return { label: type, cls: 'bg-neutral-900 text-white border-black' };
  if (t.includes('int') || t.includes('serial')) return { label: type, cls: 'bg-neutral-100 text-black border-neutral-300' };
  if (t.includes('text') || t.includes('varchar') || t.includes('char')) return { label: type, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  if (t.includes('bool')) return { label: type, cls: 'bg-amber-50 text-amber-700 border-amber-200' };
  if (t.includes('timestamp') || t.includes('date')) return { label: type, cls: 'bg-neutral-100 text-neutral-700 border-neutral-200' };
  if (t.includes('json') || t.includes('array')) return { label: type, cls: 'bg-neutral-100 text-neutral-800 border-neutral-300' };
  if (t.includes('numeric') || t.includes('float') || t.includes('decimal')) return { label: type, cls: 'bg-neutral-100 text-black border-neutral-300' };
  return { label: type || 'unknown', cls: 'bg-neutral-100 text-neutral-600 border-neutral-200' };
}

function formatCell(val) {
  if (val === null || val === undefined) {
    return <span className="text-neutral-300 italic text-[11px]">null</span>;
  }
  if (typeof val === 'boolean') {
    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
        val ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-600 border-red-200'
      }`}>
        {val ? 'true' : 'false'}
      </span>
    );
  }
  if (typeof val === 'object') {
    const json = JSON.stringify(val);
    return (
      <span title={json} className="font-mono text-[11px] text-neutral-800 bg-neutral-100 px-1.5 py-0.5 rounded border border-neutral-200">
        {json.length > 52 ? `${json.slice(0, 52)}…` : json}
      </span>
    );
  }
  const str = String(val);
  if (str.length > 60) {
    return <span title={str}>{str.slice(0, 60)}<span className="text-neutral-400">…</span></span>;
  }
  return str;
}

function ConstraintBadge({ label, color }) {
  const cls = {
    violet: 'bg-violet-50 text-violet-700 border-violet-200',
    sky: 'bg-sky-50 text-sky-700 border-sky-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    gray: 'bg-gray-100 text-gray-500 border-gray-200',
  }[color] || 'bg-gray-100 text-gray-500 border-gray-200';

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${cls}`}>
      {label}
    </span>
  );
}

// ─── Circular Capacity Gauge (Matches System Health Style) ────────────────────

function CircularCapacityGauge({
  percentage = 0,
  valueText,
  labelText,
  subText,
  gradientId = 'dbCapacityGrad',
  fromColor = '#111827',
  toColor = '#4f46e5',
  size = 180,
  strokeWidth = 14,
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(Math.max(percentage, 0), 100);
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative flex items-center justify-center my-2" style={{ width: size, height: size }}>
      <svg className="w-full h-full -rotate-90 transform" viewBox={`0 0 ${size} ${size}`}>
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={fromColor} />
            <stop offset="100%" stopColor={toColor} />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#f3f4f6"
          strokeWidth={strokeWidth}
          fill="transparent"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={`url(#${gradientId})`}
          strokeWidth={strokeWidth}
          fill="transparent"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 0.8s cubic-bezier(0.4, 0, 0.2, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
        <span className="text-2xl font-black text-gray-900 tracking-tight leading-none">
          {valueText}
        </span>
        {labelText && (
          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mt-1.5">
            {labelText}
          </span>
        )}
        {subText && (
          <span className="text-[11px] text-gray-500 font-medium mt-0.5 max-w-[130px] truncate">
            {subText}
          </span>
        )}
      </div>
    </div>
  );
}

// ─── Read-Only Row Preview Modal ──────────────────────────────────────────────

function RowInspectorModal({ row, tableName, onClose }) {
  if (!row) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white rounded-3xl border border-gray-100 shadow-2xl max-w-2xl w-full max-h-[82vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gray-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-neutral-900 text-white flex items-center justify-center">
              <Eye size={14} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900">Record Inspector</h3>
              <p className="text-[11px] text-gray-400 font-mono">{tableName} · Read-Only</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-gray-200/70 text-gray-400 hover:text-gray-800 transition-colors"
            aria-label="Close record preview"
          >
            <X size={16} />
          </button>
        </div>
        <div className="p-6 overflow-y-auto space-y-3">
          {Object.entries(row).map(([key, value]) => (
            <div key={key} className="p-3 rounded-2xl bg-gray-50 border border-gray-100">
              <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 font-mono mb-1">
                {key}
              </div>
              <div className="text-xs font-mono text-gray-800 break-all whitespace-pre-wrap">
                {value === null || value === undefined
                  ? <span className="text-gray-300 italic">null</span>
                  : typeof value === 'object'
                    ? JSON.stringify(value, null, 2)
                    : String(value)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Data Table ───────────────────────────────────────────────────────────────

function DataTable({ columns, rows, loading, sortBy, sortOrder, onSort, onInspectRow, rowOffset = 0 }) {
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <RefreshCw size={22} className="text-gray-300 animate-spin" />
        <p className="text-sm text-gray-400 font-medium">Loading live table records…</p>
      </div>
    );
  }
  if (!rows.length) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-2">
        <Rows3 size={30} className="text-gray-200" />
        <p className="text-sm text-gray-500 font-medium">No rows found in this table</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
      <table className="min-w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-gray-50/95 backdrop-blur-sm border-b border-gray-100">
          <tr>
            <th className="text-left px-4 py-3 text-gray-400 font-mono font-semibold w-12 border-r border-gray-100">#</th>
            {columns.map((col) => (
              <th
                key={col}
                onClick={() => onSort(col)}
                className="text-left px-4 py-3 text-gray-600 font-bold uppercase tracking-wider text-[11px] whitespace-nowrap cursor-pointer hover:text-black hover:bg-gray-100/80 transition-colors select-none group"
              >
                <div className="flex items-center gap-1.5">
                  <span>{col}</span>
                  {sortBy === col ? (
                    sortOrder === 'asc'
                      ? <ChevronUp size={12} className="text-indigo-600" />
                      : <ChevronDown size={12} className="text-indigo-600" />
                  ) : (
                    <ArrowUpDown size={11} className="text-gray-300 group-hover:text-gray-500 transition-colors" />
                  )}
                </div>
              </th>
            ))}
            <th className="text-right px-4 py-3 text-gray-400 font-bold uppercase tracking-wider text-[11px] w-16">View</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((row, ri) => (
            <tr
              key={ri}
              onClick={() => onInspectRow(row)}
              className="hover:bg-neutral-50 transition-colors cursor-pointer group"
            >
              <td className="px-4 py-2.5 text-gray-300 font-mono border-r border-gray-100 text-[11px]">{rowOffset + ri + 1}</td>
              {columns.map((col) => (
                <td key={col} className="px-4 py-2.5 text-gray-700 font-mono whitespace-nowrap max-w-[260px] overflow-hidden text-ellipsis text-[11px]">
                  {formatCell(row[col])}
                </td>
              ))}
              <td className="px-4 py-2.5 text-right">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-gray-300 group-hover:text-black group-hover:bg-gray-100 transition-colors">
                  <Eye size={13} />
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Schema Table ─────────────────────────────────────────────────────────────

function SchemaTable({ columns, loading }) {
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <RefreshCw size={22} className="text-gray-300 animate-spin" />
        <p className="text-sm text-gray-400 font-medium">Inspecting table schema…</p>
      </div>
    );
  }
  if (!columns.length) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-2">
        <Layers size={30} className="text-gray-200" />
        <p className="text-sm text-gray-500 font-medium">No schema metadata available</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
      <table className="min-w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-gray-50 border-b border-gray-100">
          <tr>
            {['Column', 'Data Type', 'Nullability', 'Default Value', 'Constraints'].map((h) => (
              <th key={h} className="text-left px-5 py-3 text-gray-500 font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {columns.map((col, i) => {
            const { label, cls } = typeTag(col.data_type || col.type || '');
            const nullable = col.is_nullable === 'YES' || col.is_nullable === true || col.nullable === true;
            return (
              <tr key={i} className="hover:bg-neutral-50 transition-colors">
                <td className="px-5 py-3 text-gray-900 font-bold font-mono text-xs">{col.column_name || col.name}</td>
                <td className="px-5 py-3">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[10px] font-mono font-bold border ${cls}`}>
                    {label}
                  </span>
                </td>
                <td className="px-5 py-3">
                  {nullable
                    ? <ConstraintBadge label="nullable" color="amber" />
                    : <ConstraintBadge label="not null" color="emerald" />}
                </td>
                <td className="px-5 py-3 text-gray-400 font-mono text-[11px]">
                  {col.column_default || col.default_value || <span className="text-gray-300">—</span>}
                </td>
                <td className="px-5 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {(col.is_primary || col.is_primary_key || col.constraint_type === 'PRIMARY KEY') && (
                      <ConstraintBadge label="PRIMARY KEY" color="violet" />
                    )}
                    {(col.is_foreign || col.constraint_type === 'FOREIGN KEY') && (
                      <ConstraintBadge label="FOREIGN KEY" color="sky" />
                    )}
                    {(col.is_unique || col.constraint_type === 'UNIQUE') && (
                      <ConstraintBadge label="UNIQUE" color="amber" />
                    )}
                    {!col.is_primary && !col.is_primary_key && !col.is_foreign && !col.is_unique && !col.constraint_type && (
                      <span className="text-gray-300">—</span>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function DatabasePage() {
  const [dbStats, setDbStats] = useState(null);
  const [tables, setTables] = useState([]);
  const [selectedTable, setSelectedTable] = useState('');
  const [activeTab, setActiveTab] = useState('data');
  const [tableFilter, setTableFilter] = useState('');

  const [tableRows, setTableRows] = useState([]);
  const [tableColumns, setTableColumns] = useState([]);
  const [tableSchema, setTableSchema] = useState([]);
  const [inspectedRow, setInspectedRow] = useState(null);

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 50;
  const [totalCount, setTotalCount] = useState(0);
  const [sortBy, setSortBy] = useState(null);
  const [sortOrder, setSortOrder] = useState('asc');
  const [searchQuery, setSearchQuery] = useState('');

  const [loading, setLoading] = useState(false);
  const [statsLoading, setStatsLoading] = useState(true);
  const [isPollingActive, setIsPollingActive] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);

  const fetchOverview = useCallback(async () => {
    try {
      const [tablesRes, statsJson] = await Promise.all([
        databaseService.getTables(),
        fetch('/api/admin/database-stats', { headers: { 'Cache-Control': 'no-cache' } })
          .then((r) => r.json())
          .catch(() => null),
      ]);

      if (tablesRes.success) {
        const list = tablesRes.data || [];
        setTables(list);
        setConnected(true);
        setSelectedTable((prev) => prev || (list[0]?.name ?? ''));
      } else {
        setError(tablesRes.error || 'Failed to connect to database');
        setConnected(false);
      }

      if (statsJson?.success && statsJson.data) {
        setDbStats(statsJson.data);
      }
      setLastUpdated(new Date().toLocaleTimeString());
    } catch (e) {
      setError('Unable to reach database telemetry');
      setConnected(false);
    } finally {
      setStatsLoading(false);
    }
  }, []);

  const loadTableData = useCallback(async (tbl = selectedTable) => {
    if (!tbl) return;
    setLoading(true);
    setError('');
    const result = await databaseService.getTableRows(tbl, {
      limit: pageSize,
      offset: (currentPage - 1) * pageSize,
      sortBy,
      sortOrder,
      search: searchQuery || undefined,
    });
    setLoading(false);
    if (result.success) {
      setTableRows(result.data || []);
      setTotalCount(result.total || 0);
      setTableColumns(result.data?.length > 0 ? Object.keys(result.data[0]) : []);
    } else {
      setError(result.error || 'Failed to load table rows');
      setTableRows([]);
      setTableColumns([]);
    }
  }, [selectedTable, currentPage, sortBy, sortOrder, searchQuery, pageSize]);

  const loadTableSchema = useCallback(async (tbl = selectedTable) => {
    if (!tbl) return;
    setLoading(true);
    setError('');
    const result = await databaseService.getTableSchema(tbl);
    setLoading(false);
    if (result.success) {
      setTableSchema(result.data || []);
    } else {
      setError(result.error || 'Failed to load table schema');
      setTableSchema([]);
    }
  }, [selectedTable]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    if (!selectedTable) return;
    if (activeTab === 'data') loadTableData(selectedTable);
    else loadTableSchema(selectedTable);
  }, [selectedTable, activeTab, currentPage, sortBy, sortOrder, searchQuery, loadTableData, loadTableSchema]);

  // Live auto-refresh every 15s when tab is active
  useEffect(() => {
    if (!isPollingActive) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchOverview();
    }, 15000);
    return () => clearInterval(timer);
  }, [isPollingActive, fetchOverview]);

  const handleManualRefresh = async () => {
    await fetchOverview();
    if (selectedTable) {
      if (activeTab === 'data') await loadTableData(selectedTable);
      else await loadTableSchema(selectedTable);
    }
  };

  const handleSelectTable = (name) => {
    setSelectedTable(name);
    setCurrentPage(1);
    setSearchQuery('');
    setSortBy(null);
    setSortOrder('asc');
  };

  const handleSort = (col) => {
    if (sortBy === col) setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortOrder('asc');
    }
  };

  // Derived metrics
  const totalRows = useMemo(() => {
    if (typeof dbStats?.totalRows === 'number') return dbStats.totalRows;
    return tables.reduce((sum, t) => sum + Number(t.total_rows ?? t.rowCount ?? 0), 0);
  }, [dbStats, tables]);

  const sortedTables = useMemo(() => {
    const source = (dbStats?.tables?.length ? dbStats.tables : tables) || [];
    return [...source].sort(
      (a, b) => Number(b.total_rows ?? b.rowCount ?? 0) - Number(a.total_rows ?? a.rowCount ?? 0)
    );
  }, [dbStats, tables]);

  const filteredTablePills = useMemo(() => {
    const q = tableFilter.trim().toLowerCase();
    return tables.filter((t) => t.name.toLowerCase().includes(q));
  }, [tables, tableFilter]);

  const dbSizeBytes = typeof dbStats?.totalSize === 'number' ? dbStats.totalSize : null;
  const dbSizeMB = dbSizeBytes !== null ? dbSizeBytes / (1024 * 1024) : null;
  const dbCapacityPct = dbSizeMB !== null ? Math.min((dbSizeMB / DB_CAPACITY_MB) * 100, 100) : null;
  const populatedTablesCount = sortedTables.filter((t) => Number(t.total_rows ?? t.rowCount ?? 0) > 0).length;
  const populatedPct = tables.length > 0 ? Math.round((populatedTablesCount / tables.length) * 100) : 0;

  const totalPages = Math.ceil(totalCount / pageSize);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* Record Preview Modal (Read-Only) */}
      <RowInspectorModal
        row={inspectedRow}
        tableName={selectedTable}
        onClose={() => setInspectedRow(null)}
      />

      {/* Top Header Card */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-neutral-200">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-black uppercase tracking-wider text-black">Database Explorer & Storage</h1>
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border ${
              connected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}>
              <span className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-500 animate-ping' : 'bg-red-500'}`} />
              {connected ? 'Live Connected' : 'Connecting…'}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-neutral-100 text-black border border-neutral-200">
              <Lock className="w-3 h-3" />
              Read-Only Inspector
            </span>
          </div>
          <p className="text-neutral-500 text-xs mt-1">
            Live PostgreSQL table inspection, storage capacity breakdown, and schema structure — editing & SQL execution disabled
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-3 self-start md:self-auto flex-wrap">
          <button
            onClick={() => setIsPollingActive((v) => !v)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all ${
              isPollingActive
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                : 'bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100'
            }`}
          >
            {isPollingActive ? (
              <>
                <Activity className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
                Live Sync (15s)
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5 text-amber-600" />
                Sync Paused
              </>
            )}
          </button>

          <button
            onClick={handleManualRefresh}
            disabled={loading || statsLoading}
            className="flex items-center gap-2 px-4 py-2 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all shadow-sm active:scale-95 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || statsLoading ? 'animate-spin' : ''}`} />
            Refresh Now
          </button>

          {lastUpdated && (
            <span className="hidden sm:inline-block text-[11px] text-neutral-400 font-medium">
              Updated: {lastUpdated}
            </span>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="px-4 py-3 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-between">
          <span className="text-sm text-red-700 font-medium">{error}</span>
          <button onClick={() => setError('')} className="text-red-400 hover:text-red-700 text-lg leading-none ml-3">×</button>
        </div>
      )}

      {/* 4 KPI Ribbon Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Total Users</span>
            <span className="text-lg font-black text-black block">
              {statsLoading ? '…' : (dbStats?.totalUsers ?? 0).toLocaleString()}
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
            <Hash className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Total Records</span>
            <span className="text-lg font-black text-black block">
              {statsLoading && !tables.length ? '…' : totalRows.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">DB Storage Used</span>
            <span className="text-lg font-black text-black truncate block">
              {dbSizeMB !== null
                ? `${dbSizeMB.toFixed(2)} MB`
                : statsLoading ? '…' : 'N/A'}
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
            <Zap className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Tables & Ping</span>
            <span className="text-lg font-black text-black truncate block">
              {tables.length} Tables {dbStats?.latencyMs ? `· ${dbStats.latencyMs}ms` : ''}
            </span>
          </div>
        </div>
      </div>

      {/* Storage & Usage Breakdown Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Card 1: Storage Capacity Gauge */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-neutral-200 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-black text-white flex items-center justify-center">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black uppercase tracking-wider text-black text-xs">Storage Capacity</h3>
                  <p className="text-[11px] text-neutral-400">PostgreSQL allocation</p>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                {dbCapacityPct !== null ? `${dbCapacityPct.toFixed(1)}% Full` : `${populatedPct}% Active`}
              </span>
            </div>

            <div className="flex justify-center py-2">
              <CircularCapacityGauge
                percentage={dbCapacityPct !== null ? Math.max(dbCapacityPct, dbSizeMB > 0 ? 2 : 0) : populatedPct}
                valueText={dbSizeMB !== null ? `${dbSizeMB.toFixed(2)} MB` : `${populatedTablesCount}/${tables.length}`}
                labelText={dbSizeMB !== null ? `of ${DB_CAPACITY_MB} MB Used` : 'Populated Tables'}
                subText={
                  dbCapacityPct !== null
                    ? `${(DB_CAPACITY_MB - dbSizeMB).toFixed(1)} MB Free`
                    : `${totalRows.toLocaleString()} Total Rows`
                }
                fromColor="#000000"
                toColor="#404040"
              />
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-neutral-100">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-neutral-500 font-medium">
                {dbCapacityPct !== null ? 'Quota Usage' : 'Active Tables Ratio'}
              </span>
              <span className="text-black font-bold">
                {dbCapacityPct !== null
                  ? `${dbSizeMB.toFixed(2)} / ${DB_CAPACITY_MB} MB`
                  : `${populatedTablesCount} of ${tables.length} tables have rows`}
              </span>
            </div>
            <div className="w-full bg-neutral-100 h-2 rounded-full overflow-hidden">
              <div
                className="bg-black h-full rounded-full transition-all duration-700"
                style={{
                  width: `${
                    dbCapacityPct !== null
                      ? Math.max(dbCapacityPct, dbSizeMB > 0 ? 2 : 0)
                      : populatedPct
                  }%`
                }}
              />
            </div>
            <div className="flex justify-between items-center text-[11px] text-neutral-400 mt-2">
              <span>Mode: <strong className="text-black">Read-Only</strong></span>
              <span>{totalRows.toLocaleString()} records total</span>
            </div>
          </div>
        </div>

        {/* Card 2-3: Per-Table Fill Percentage & Row Distribution */}
        <div className="lg:col-span-2 bg-white p-6 rounded-2xl shadow-sm border border-neutral-200 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-black text-white flex items-center justify-center">
                  <BarChart3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black uppercase tracking-wider text-black text-xs">Table Usage & Record Distribution</h3>
                  <p className="text-[11px] text-neutral-400">
                    Share of {totalRows.toLocaleString()} total database records per table (click any table to inspect)
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-black bg-neutral-100 px-2.5 py-1 rounded-lg border border-neutral-200">
                {sortedTables.length} Tables
              </span>
            </div>

            {/* Proportional Stacked Bar */}
            {sortedTables.length > 0 && (
              <div className="w-full h-3.5 rounded-full overflow-hidden flex gap-[1px] bg-gray-100 mb-5">
                {sortedTables.map((t, i) => {
                  const rows = Number(t.total_rows ?? t.rowCount ?? 0);
                  const pct = totalRows > 0 ? (rows / totalRows) * 100 : 0;
                  if (pct <= 0) return null;
                  return (
                    <button
                      key={t.name}
                      type="button"
                      onClick={() => handleSelectTable(t.name)}
                      title={`${t.name}: ${rows.toLocaleString()} rows (${pct.toFixed(1)}%)`}
                      style={{
                        width: `${Math.max(pct, 0.6)}%`,
                        backgroundColor: TABLE_COLORS[i % TABLE_COLORS.length],
                      }}
                      className="h-full hover:opacity-80 transition-opacity cursor-pointer"
                    />
                  );
                })}
              </div>
            )}

            {/* Per-table Progress Rows */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 max-h-[210px] overflow-y-auto pr-1">
              {sortedTables.map((t, i) => {
                const rows = Number(t.total_rows ?? t.rowCount ?? 0);
                const pct = totalRows > 0 ? (rows / totalRows) * 100 : 0;
                const color = TABLE_COLORS[i % TABLE_COLORS.length];
                const isSelected = selectedTable === t.name;

                return (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => handleSelectTable(t.name)}
                    className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-left transition-all border ${
                      isSelected
                        ? 'bg-neutral-900 text-white border-neutral-900 shadow-sm'
                        : 'bg-gray-50/70 hover:bg-gray-100 border-gray-100 text-gray-700'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: isSelected ? '#ffffff' : color }}
                      className="w-2 h-2 rounded-full shrink-0"
                    />
                    <span className="text-xs font-mono font-semibold w-32 truncate">{t.name}</span>
                    <div className={`flex-1 h-1.5 rounded-full overflow-hidden ${isSelected ? 'bg-white/20' : 'bg-gray-200'}`}>
                      <div
                        style={{
                          width: `${rows > 0 ? Math.max(pct, 2) : 0}%`,
                          backgroundColor: isSelected ? '#ffffff' : color,
                        }}
                        className="h-full rounded-full transition-all duration-500"
                      />
                    </div>
                    <span className={`text-[11px] font-mono w-10 text-right shrink-0 ${isSelected ? 'text-gray-200' : 'text-gray-500'}`}>
                      {rows.toLocaleString()}
                    </span>
                    <span
                      className="text-[11px] font-mono font-bold w-11 text-right shrink-0"
                      style={{ color: isSelected ? '#ffffff' : color }}
                    >
                      {pct === 0 ? '0%' : pct < 1 ? '<1%' : `${pct.toFixed(1)}%`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-[11px] text-gray-400">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              All sensitive tokens & password columns are automatically masked
            </span>
            <span className="font-mono">Selected: <strong className="text-gray-700">{selectedTable || '—'}</strong></span>
          </div>
        </div>
      </div>

      {/* Interactive Read-Only Table Explorer Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        {/* Table Picker Header */}
        <div className="p-5 border-b border-gray-100 bg-gray-50/40 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-neutral-900 text-white flex items-center justify-center">
                <Table2 size={15} />
              </div>
              <div>
                <h2 className="text-base font-black text-gray-900 flex items-center gap-2">
                  <span className="font-mono">{selectedTable || 'Select Table'}</span>
                  {activeTab === 'data' && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-mono">
                      {totalCount.toLocaleString()} rows
                    </span>
                  )}
                </h2>
                <p className="text-xs text-gray-400">Click any row to inspect full record details (read-only)</p>
              </div>
            </div>

            {/* Filter table list */}
            <div className="relative w-full sm:w-56">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={tableFilter}
                onChange={(e) => setTableFilter(e.target.value)}
                placeholder="Filter tables…"
                className="w-full pl-9 pr-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs text-gray-700 placeholder-gray-400 focus:outline-none focus:border-neutral-900 transition-colors"
              />
            </div>
          </div>

          {/* Horizontal Table Pills */}
          <div className="flex flex-wrap gap-1.5">
            {filteredTablePills.map((t) => {
              const rows = Number(t.total_rows ?? t.rowCount ?? 0);
              const isActive = selectedTable === t.name;
              return (
                <button
                  key={t.name}
                  onClick={() => handleSelectTable(t.name)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                    isActive
                      ? 'bg-neutral-900 text-white border-neutral-900 shadow-sm'
                      : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:text-gray-900'
                  }`}
                >
                  <span className="font-mono">{t.name}</span>
                  <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                    isActive ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500'
                  }`}>
                    {rows}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sub-Toolbar: Data / Schema Tabs + Row Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 border-b border-gray-100 bg-white">
          <div className="flex items-center gap-1 p-1 bg-gray-100 rounded-xl self-start">
            {[
              { id: 'data', label: 'Table Data', icon: Eye },
              { id: 'structure', label: 'Schema Structure', icon: Layers },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => {
                  setActiveTab(id);
                  setCurrentPage(1);
                }}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeTab === id
                    ? 'bg-white text-gray-900 shadow-sm'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                <Icon size={13} />
                {label}
              </button>
            ))}
          </div>

          {activeTab === 'data' && (
            <div className="relative w-full sm:w-72">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder={`Search in ${selectedTable || 'table'}…`}
                className="w-full pl-9 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-800 placeholder-gray-400 focus:outline-none focus:bg-white focus:border-neutral-900 transition-all"
              />
            </div>
          )}
        </div>

        {/* Read-Only Grid / Schema */}
        {activeTab === 'data' ? (
          <DataTable
            columns={tableColumns}
            rows={tableRows}
            loading={loading}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSort={handleSort}
            onInspectRow={setInspectedRow}
            rowOffset={(currentPage - 1) * pageSize}
          />
        ) : (
          <SchemaTable columns={tableSchema} loading={loading} />
        )}

        {/* Pagination */}
        {activeTab === 'data' && totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100 bg-gray-50/50">
            <span className="text-xs text-gray-500 font-mono">
              Page {currentPage} of {totalPages} · {totalCount.toLocaleString()} rows
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-1.5 rounded-xl hover:bg-gray-200/70 text-gray-500 hover:text-gray-900 disabled:opacity-30 transition-colors"
              >
                <ChevronLeft size={15} />
              </button>
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                const start = Math.max(1, currentPage - 2);
                const p = start + i;
                if (p > totalPages) return null;
                return (
                  <button
                    key={p}
                    onClick={() => setCurrentPage(p)}
                    className={`w-8 h-8 rounded-xl text-xs font-bold transition-colors ${
                      p === currentPage
                        ? 'bg-neutral-900 text-white'
                        : 'text-gray-500 hover:bg-gray-200/70 hover:text-gray-900'
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded-xl hover:bg-gray-200/70 text-gray-500 hover:text-gray-900 disabled:opacity-30 transition-colors"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
