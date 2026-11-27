'use client';

import { useState, useEffect, useCallback } from 'react';
import { databaseService } from '@/lib/database-service';
import {
  Database, Table2, Search, ChevronLeft, ChevronRight,
  RefreshCw, ChevronUp, ChevronDown, Eye, Layers,
  Activity, HardDrive, Users, Hash, Wifi, WifiOff,
  Lock, ArrowUpDown, BarChart3, Rows3, Server
} from 'lucide-react';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const TABLE_COLORS = [
  '#6366f1','#8b5cf6','#ec4899','#f59e0b','#10b981',
  '#3b82f6','#f97316','#14b8a6','#e11d48','#84cc16',
  '#06b6d4','#a855f7','#eab308','#22c55e','#ef4444','#64748b'
];

function typeColor(type = '') {
  const t = type.toLowerCase();
  if (t.includes('uuid') || t.includes('int') || t.includes('serial')) return 'text-violet-400';
  if (t.includes('text') || t.includes('varchar') || t.includes('char')) return 'text-emerald-400';
  if (t.includes('bool')) return 'text-amber-400';
  if (t.includes('timestamp') || t.includes('date') || t.includes('time')) return 'text-sky-400';
  if (t.includes('json') || t.includes('array')) return 'text-orange-400';
  if (t.includes('numeric') || t.includes('float') || t.includes('decimal')) return 'text-pink-400';
  return 'text-zinc-400';
}

function formatCell(val) {
  if (val === null || val === undefined)
    return <span className="text-zinc-600 italic text-[11px]">null</span>;
  if (typeof val === 'boolean')
    return <span className={val ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>{val ? 'true' : 'false'}</span>;
  const str = String(val);
  if (str.length > 70)
    return <span title={str} className="cursor-help">{str.slice(0, 70)}<span className="text-zinc-600">…</span></span>;
  return str;
}

function Badge({ children, color = 'zinc' }) {
  const cls = {
    zinc:   'bg-zinc-800 text-zinc-400 border-zinc-700',
    violet: 'bg-violet-900/40 text-violet-300 border-violet-700/40',
    emerald:'bg-emerald-900/40 text-emerald-300 border-emerald-700/40',
    amber:  'bg-amber-900/40 text-amber-300 border-amber-700/40',
    sky:    'bg-sky-900/40 text-sky-300 border-sky-700/40',
  }[color];
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${cls}`}>
      {children}
    </span>
  );
}

// ─── Storage Breakdown Panel ──────────────────────────────────────────────────

function StorageBreakdown({ tables, totalRows, dbSize }) {
  const max = Math.max(...tables.map(t => Number(t.total_rows || t.rowCount || 0)), 1);

  return (
    <div className="bg-[#111113] border border-zinc-800 rounded-2xl p-5 flex flex-col gap-4">
      {/* Title row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BarChart3 size={15} className="text-indigo-400" />
          <span className="text-xs font-bold text-zinc-200 tracking-wide uppercase">Row Distribution</span>
        </div>
        <span className="text-[10px] text-zinc-500 font-mono">{totalRows?.toLocaleString() ?? '—'} total rows</span>
      </div>

      {/* Stacked bar */}
      {tables.length > 0 && (
        <div className="w-full h-2.5 rounded-full overflow-hidden flex gap-px bg-zinc-800">
          {tables.map((t, i) => {
            const rows = Number(t.total_rows || t.rowCount || 0);
            const pct = totalRows ? (rows / totalRows) * 100 : 0;
            if (pct < 0.3) return null;
            return (
              <div
                key={t.name}
                title={`${t.name}: ${rows} rows (${pct.toFixed(1)}%)`}
                style={{ width: `${pct}%`, backgroundColor: TABLE_COLORS[i % TABLE_COLORS.length] }}
                className="h-full transition-all"
              />
            );
          })}
        </div>
      )}

      {/* Per-table rows */}
      <div className="flex flex-col gap-2.5 max-h-56 overflow-y-auto pr-1">
        {tables.map((t, i) => {
          const rows = Number(t.total_rows || t.rowCount || 0);
          const pct = totalRows ? ((rows / totalRows) * 100) : 0;
          const color = TABLE_COLORS[i % TABLE_COLORS.length];
          return (
            <div key={t.name} className="flex items-center gap-2.5 group">
              <span style={{ backgroundColor: color }} className="w-2 h-2 rounded-full shrink-0" />
              <span className="text-[11px] font-mono text-zinc-400 w-28 truncate group-hover:text-zinc-200 transition-colors">{t.name}</span>
              <div className="flex-1 h-1 bg-zinc-800 rounded-full overflow-hidden">
                <div
                  style={{ width: `${Math.max(pct, 0.5)}%`, backgroundColor: color }}
                  className="h-full rounded-full transition-all duration-500"
                />
              </div>
              <span className="text-[10px] font-mono text-zinc-500 w-10 text-right">{rows.toLocaleString()}</span>
              <span className="text-[10px] font-mono w-9 text-right" style={{ color }}>
                {pct < 1 ? '<1' : pct.toFixed(0)}%
              </span>
            </div>
          );
        })}
      </div>

      {/* DB size */}
      {dbSize && (
        <div className="mt-1 pt-3 border-t border-zinc-800 flex items-center gap-2">
          <HardDrive size={12} className="text-zinc-500" />
          <span className="text-[11px] text-zinc-500">Database size:</span>
          <span className="text-[11px] font-mono font-bold text-zinc-300">
            {(dbSize / 1048576).toFixed(2)} MB
          </span>
          {dbSize && (
            <>
              <div className="flex-1 h-1.5 bg-zinc-800 rounded-full overflow-hidden ml-2">
                {/* Supabase free tier = 500MB */}
                <div
                  style={{ width: `${Math.min((dbSize / (500 * 1048576)) * 100, 100)}%` }}
                  className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full"
                />
              </div>
              <span className="text-[10px] font-mono text-zinc-500">
                {((dbSize / (500 * 1048576)) * 100).toFixed(1)}% of 500MB
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Stat Cards ───────────────────────────────────────────────────────────────

function StatCard({ icon: Icon, label, value, sub, accent = 'indigo' }) {
  const ring = {
    indigo: 'border-indigo-500/20 shadow-indigo-500/5',
    violet: 'border-violet-500/20 shadow-violet-500/5',
    emerald:'border-emerald-500/20 shadow-emerald-500/5',
    sky:    'border-sky-500/20 shadow-sky-500/5',
  }[accent];
  const iconCls = {
    indigo: 'text-indigo-400 bg-indigo-500/10',
    violet: 'text-violet-400 bg-violet-500/10',
    emerald:'text-emerald-400 bg-emerald-500/10',
    sky:    'text-sky-400 bg-sky-500/10',
  }[accent];
  return (
    <div className={`bg-[#111113] border ${ring} rounded-2xl p-4 flex items-center gap-3.5 shadow-lg`}>
      <div className={`p-2.5 rounded-xl ${iconCls}`}>
        <Icon size={16} />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] text-zinc-500 uppercase tracking-widest font-semibold">{label}</p>
        <p className="text-xl font-bold text-zinc-100 font-mono leading-tight">{value ?? <span className="text-zinc-700">—</span>}</p>
        {sub && <p className="text-[10px] text-zinc-600 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────

function Sidebar({ tables, selected, onSelect, loading }) {
  const [search, setSearch] = useState('');
  const filtered = tables.filter(t => t.name.toLowerCase().includes(search.toLowerCase()));
  const totalRows = tables.reduce((s, t) => s + Number(t.total_rows || t.rowCount || 0), 0);

  return (
    <aside className="w-52 shrink-0 flex flex-col bg-[#0c0c0e] border-r border-zinc-800/70">
      {/* Logo / header */}
      <div className="px-3.5 pt-4 pb-3 border-b border-zinc-800/70">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-6 h-6 rounded-lg bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center">
            <Server size={11} className="text-indigo-400" />
          </div>
          <span className="text-[11px] font-bold text-zinc-300 tracking-widest uppercase">Tables</span>
          <span className="ml-auto text-[10px] text-zinc-600 font-mono">{tables.length}</span>
        </div>
        <div className="relative">
          <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-600" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter…"
            className="w-full pl-7 pr-2.5 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-[11px] text-zinc-300 placeholder-zinc-700 focus:outline-none focus:border-zinc-600 transition-colors"
          />
        </div>
      </div>

      {/* Table list */}
      <div className="flex-1 overflow-y-auto py-1.5 space-y-0.5 px-1.5">
        {loading && !tables.length ? (
          <div className="py-8 text-center text-[11px] text-zinc-700">Loading…</div>
        ) : filtered.map((t, i) => {
          const rows = Number(t.total_rows || t.rowCount || 0);
          const pct = totalRows ? Math.round((rows / totalRows) * 100) : 0;
          const isActive = selected === t.name;
          return (
            <button
              key={t.name}
              onClick={() => onSelect(t.name)}
              className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left transition-all ${
                isActive
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-500 hover:bg-zinc-800/50 hover:text-zinc-300'
              }`}
            >
              <span
                style={{ backgroundColor: TABLE_COLORS[tables.indexOf(t) % TABLE_COLORS.length] }}
                className="w-1.5 h-1.5 rounded-full shrink-0"
              />
              <span className="text-[11px] font-mono truncate flex-1">{t.name}</span>
              <span className="text-[10px] font-mono text-zinc-700 shrink-0">{rows}</span>
            </button>
          );
        })}
      </div>

      {/* Footer */}
      <div className="px-3.5 py-2.5 border-t border-zinc-800/70 flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
        <span className="text-[10px] text-zinc-600">Connected · Read-Only</span>
      </div>
    </aside>
  );
}

// ─── Data Table ───────────────────────────────────────────────────────────────

function DataTable({ columns, rows, loading, sortBy, sortOrder, onSort }) {
  if (loading) return (
    <div className="flex flex-col items-center justify-center h-48 gap-3">
      <RefreshCw size={20} className="text-zinc-600 animate-spin" />
      <p className="text-xs text-zinc-600">Fetching rows…</p>
    </div>
  );
  if (!rows.length) return (
    <div className="flex flex-col items-center justify-center h-48 gap-2">
      <Rows3 size={28} className="text-zinc-800" />
      <p className="text-sm text-zinc-600">No rows in this table</p>
    </div>
  );
  return (
    <div className="overflow-auto h-full">
      <table className="min-w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-[#0f0f11]">
          <tr className="border-b border-zinc-800">
            <th className="text-left px-3 py-2.5 text-zinc-700 font-mono w-9 border-r border-zinc-800/60">#</th>
            {columns.map(col => (
              <th
                key={col}
                onClick={() => onSort(col)}
                className="text-left px-3 py-2.5 text-zinc-500 font-mono font-semibold whitespace-nowrap cursor-pointer hover:text-zinc-200 hover:bg-zinc-800/40 transition-colors select-none group"
              >
                <div className="flex items-center gap-1.5">
                  {col}
                  {sortBy === col
                    ? (sortOrder === 'asc'
                        ? <ChevronUp size={11} className="text-indigo-400" />
                        : <ChevronDown size={11} className="text-indigo-400" />)
                    : <ArrowUpDown size={10} className="text-zinc-800 group-hover:text-zinc-600 transition-colors" />}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri} className="border-b border-zinc-800/40 hover:bg-zinc-800/20 transition-colors">
              <td className="px-3 py-2 text-zinc-700 font-mono border-r border-zinc-800/30 text-[10px]">{ri + 1}</td>
              {columns.map(col => (
                <td key={col} className="px-3 py-2 text-zinc-300 font-mono whitespace-nowrap max-w-xs overflow-hidden text-ellipsis text-[11px]">
                  {formatCell(row[col])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Schema Table ─────────────────────────────────────────────────────────────

function SchemaTable({ columns, loading }) {
  if (loading) return (
    <div className="flex flex-col items-center justify-center h-48 gap-3">
      <RefreshCw size={20} className="text-zinc-600 animate-spin" />
      <p className="text-xs text-zinc-600">Loading schema…</p>
    </div>
  );
  if (!columns.length) return (
    <div className="flex flex-col items-center justify-center h-48 gap-2">
      <Layers size={28} className="text-zinc-800" />
      <p className="text-sm text-zinc-600">No schema info available</p>
    </div>
  );
  return (
    <div className="overflow-auto h-full">
      <table className="min-w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-[#0f0f11]">
          <tr className="border-b border-zinc-800">
            {['Column', 'Type', 'Nullable', 'Default', 'Constraints'].map(h => (
              <th key={h} className="text-left px-4 py-2.5 text-zinc-500 font-mono font-semibold whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {columns.map((col, i) => (
            <tr key={i} className="border-b border-zinc-800/40 hover:bg-zinc-800/20 transition-colors">
              <td className="px-4 py-2.5 text-zinc-200 font-mono font-bold text-[11px]">{col.column_name || col.name}</td>
              <td className={`px-4 py-2.5 font-mono font-semibold text-[11px] ${typeColor(col.data_type || col.type)}`}>
                {col.data_type || col.type || '—'}
              </td>
              <td className="px-4 py-2.5">
                {col.is_nullable === 'YES' || col.nullable
                  ? <Badge color="amber">nullable</Badge>
                  : <Badge color="emerald">not null</Badge>}
              </td>
              <td className="px-4 py-2.5 text-zinc-600 font-mono text-[10px]">
                {col.column_default || col.default_value || <span className="text-zinc-800">—</span>}
              </td>
              <td className="px-4 py-2.5">
                <div className="flex flex-wrap gap-1">
                  {(col.is_primary || col.constraint_type === 'PRIMARY KEY') && <Badge color="violet">PK</Badge>}
                  {(col.is_foreign || col.constraint_type === 'FOREIGN KEY') && <Badge color="sky">FK</Badge>}
                  {(col.is_unique || col.constraint_type === 'UNIQUE') && <Badge color="amber">UNIQUE</Badge>}
                </div>
              </td>
            </tr>
          ))}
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
  const [showBreakdown, setShowBreakdown] = useState(false);

  const [tableRows, setTableRows] = useState([]);
  const [tableColumns, setTableColumns] = useState([]);
  const [tableSchema, setTableSchema] = useState([]);

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 50;
  const [totalCount, setTotalCount] = useState(0);
  const [sortBy, setSortBy] = useState(null);
  const [sortOrder, setSortOrder] = useState('asc');
  const [searchQuery, setSearchQuery] = useState('');

  const [loading, setLoading] = useState(false);
  const [tablesLoading, setTablesLoading] = useState(true);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    (async () => {
      setTablesLoading(true);
      const result = await databaseService.getTables();
      setTablesLoading(false);
      if (result.success) {
        setTables(result.data || []);
        setConnected(true);
        if (result.data?.length > 0) setSelectedTable(result.data[0].name);
      } else {
        setError(result.error || 'Connection failed');
        setConnected(false);
      }
    })();

    (async () => {
      try {
        const res = await fetch('/api/admin/database-stats');
        const json = await res.json();
        if (json.success) setDbStats(json.data);
      } catch {}
    })();
  }, []);

  useEffect(() => {
    if (!selectedTable) return;
    setTableRows([]); setTableColumns([]); setTableSchema([]); setError('');
    if (activeTab === 'data') loadTableData();
    else loadTableSchema();
    // eslint-disable-next-line
  }, [selectedTable, activeTab, currentPage, sortBy, sortOrder]);

  const loadTableData = useCallback(async () => {
    setLoading(true);
    const result = await databaseService.getTableRows(selectedTable, {
      limit: pageSize, offset: (currentPage - 1) * pageSize,
      sortBy, sortOrder, search: searchQuery || undefined,
    });
    setLoading(false);
    if (result.success) {
      setTableRows(result.data || []);
      setTotalCount(result.total || 0);
      setTableColumns(result.data?.length > 0 ? Object.keys(result.data[0]) : []);
    } else {
      setError(result.error || 'Failed to load data');
    }
  }, [selectedTable, currentPage, sortBy, sortOrder, searchQuery, pageSize]);

  const loadTableSchema = useCallback(async () => {
    setLoading(true);
    const result = await databaseService.getTableSchema(selectedTable);
    setLoading(false);
    if (result.success) setTableSchema(result.data || []);
    else setError(result.error || 'Failed to load schema');
  }, [selectedTable]);

  const handleSort = col => {
    if (sortBy === col) setSortOrder(o => o === 'asc' ? 'desc' : 'asc');
    else { setSortBy(col); setSortOrder('asc'); }
  };

  const totalPages = Math.ceil(totalCount / pageSize);
  const totalRows = dbStats?.totalRows || tables.reduce((s, t) => s + Number(t.total_rows || t.rowCount || 0), 0);

  // Sorted by rows desc for the breakdown
  const sortedTables = [...tables].sort((a, b) =>
    Number(b.total_rows || b.rowCount || 0) - Number(a.total_rows || a.rowCount || 0)
  );

  return (
    <div className="flex h-[calc(100vh-56px)] bg-[#0d0d0f] text-zinc-200 overflow-hidden">

      {/* Sidebar */}
      <Sidebar
        tables={tables}
        selected={selectedTable}
        onSelect={name => { setSelectedTable(name); setCurrentPage(1); setSearchQuery(''); setSortBy(null); }}
        loading={tablesLoading}
      />

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">

        {/* Top bar */}
        <div className="shrink-0 flex items-center justify-between px-5 py-2.5 border-b border-zinc-800/70 bg-[#0f0f11]">
          <div className="flex items-center gap-3">
            <Table2 size={14} className="text-indigo-400" />
            <span className="text-sm font-bold text-zinc-100 font-mono">{selectedTable || '—'}</span>
            {activeTab === 'data' && totalCount > 0 && (
              <span className="text-[10px] text-zinc-600 font-mono border border-zinc-800 rounded px-1.5 py-0.5">
                {totalCount.toLocaleString()} rows
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {/* Breakdown toggle */}
            <button
              onClick={() => setShowBreakdown(v => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all ${
                showBreakdown
                  ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-300'
                  : 'bg-zinc-800/60 border-zinc-700/50 text-zinc-500 hover:text-zinc-300 hover:border-zinc-600'
              }`}
            >
              <BarChart3 size={12} />
              Usage
            </button>

            {/* Read-Only badge */}
            <div className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800/60 border border-zinc-700/50">
              <Lock size={10} className="text-amber-400" />
              <span className="text-[10px] font-bold text-amber-400 tracking-wider">Read-Only</span>
            </div>

            {/* Connection */}
            <div className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border ${
              connected ? 'bg-emerald-900/20 border-emerald-700/30' : 'bg-red-900/20 border-red-700/30'
            }`}>
              {connected ? <Wifi size={11} className="text-emerald-400" /> : <WifiOff size={11} className="text-red-400" />}
              <span className={`text-[10px] font-bold ${connected ? 'text-emerald-400' : 'text-red-400'}`}>
                {connected ? 'Live' : 'Offline'}
              </span>
            </div>

            {/* Refresh */}
            <button
              onClick={() => activeTab === 'data' ? loadTableData() : loadTableSchema()}
              disabled={loading}
              className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-600 hover:text-zinc-300 transition-colors disabled:opacity-30"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Stats cards */}
        <div className="shrink-0 grid grid-cols-4 gap-3 p-4 pb-0">
          <StatCard icon={Users} label="Total Users" value={dbStats?.totalUsers ?? '—'} accent="indigo" />
          <StatCard icon={Hash} label="Total Rows" value={totalRows?.toLocaleString() ?? '—'} accent="violet" />
          <StatCard
            icon={HardDrive}
            label="DB Size"
            value={dbStats?.totalSize ? `${(dbStats.totalSize / 1048576).toFixed(2)} MB` : '—'}
            sub={dbStats?.totalSize ? `${((dbStats.totalSize / (500 * 1048576)) * 100).toFixed(1)}% of 500MB` : undefined}
            accent="emerald"
          />
          <StatCard icon={Activity} label="Tables" value={tables.length || '—'} accent="sky" />
        </div>

        {/* Storage Breakdown (collapsible) */}
        {showBreakdown && sortedTables.length > 0 && (
          <div className="shrink-0 px-4 pt-3">
            <StorageBreakdown
              tables={sortedTables}
              totalRows={totalRows}
              dbSize={dbStats?.totalSize}
            />
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="shrink-0 mx-4 mt-3 px-4 py-2 rounded-xl bg-red-900/15 border border-red-700/25 flex items-center justify-between">
            <span className="text-xs text-red-300">{error}</span>
            <button onClick={() => setError('')} className="text-red-600 hover:text-red-300 text-lg leading-none ml-3">×</button>
          </div>
        )}

        {/* Tabs + Search */}
        <div className="shrink-0 flex items-center justify-between px-4 py-2.5 border-b border-zinc-800/60 mt-3 gap-4">
          <div className="flex items-center gap-1 p-0.5 bg-zinc-900 border border-zinc-800 rounded-xl">
            {[
              { id: 'data', label: 'Table Data', icon: Eye },
              { id: 'structure', label: 'Schema', icon: Layers },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => { setActiveTab(id); setCurrentPage(1); }}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
                  activeTab === id
                    ? 'bg-zinc-700 text-white shadow-sm'
                    : 'text-zinc-600 hover:text-zinc-300'
                }`}
              >
                <Icon size={12} />
                {label}
              </button>
            ))}
          </div>

          {activeTab === 'data' && (
            <div className="relative flex-1 max-w-xs">
              <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                placeholder="Search rows…"
                className="w-full pl-8 pr-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-[11px] text-zinc-300 placeholder-zinc-700 focus:outline-none focus:border-zinc-600 transition-colors"
              />
            </div>
          )}
        </div>

        {/* Table content */}
        <div className="flex-1 overflow-hidden">
          {activeTab === 'data'
            ? <DataTable columns={tableColumns} rows={tableRows} loading={loading} sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
            : <SchemaTable columns={tableSchema} loading={loading} />
          }
        </div>

        {/* Pagination */}
        {activeTab === 'data' && totalPages > 1 && (
          <div className="shrink-0 flex items-center justify-between px-5 py-2.5 border-t border-zinc-800/60 bg-[#0f0f11]">
            <span className="text-[10px] text-zinc-600 font-mono">
              Page {currentPage} / {totalPages} · {totalCount.toLocaleString()} rows
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-500 hover:text-zinc-300 disabled:opacity-25 transition-colors"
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
                    className={`w-7 h-7 rounded text-[11px] font-mono font-semibold transition-colors ${
                      p === currentPage ? 'bg-indigo-600 text-white' : 'text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200'
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-500 hover:text-zinc-300 disabled:opacity-25 transition-colors"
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
