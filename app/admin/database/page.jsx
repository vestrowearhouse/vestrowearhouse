'use client';

import { useState, useEffect, useCallback } from 'react';
import { databaseService } from '@/lib/database-service';
import {
  Database, Table2, Search, ChevronLeft, ChevronRight,
  RefreshCw, ChevronUp, ChevronDown, Eye, Layers,
  Activity, HardDrive, Users, Hash, Wifi, WifiOff,
  Lock, ArrowUpDown, BarChart3, Rows3, Server, Circle
} from 'lucide-react';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const TABLE_COLORS = [
  '#6366f1','#8b5cf6','#ec4899','#f59e0b','#10b981',
  '#3b82f6','#f97316','#14b8a6','#e11d48','#84cc16',
  '#06b6d4','#a855f7','#eab308','#22c55e','#ef4444','#64748b'
];

function typeTag(type = '') {
  const t = type.toLowerCase();
  if (t.includes('uuid'))      return { label: type, cls: 'bg-violet-50 text-violet-700 border-violet-200' };
  if (t.includes('int') || t.includes('serial')) return { label: type, cls: 'bg-blue-50 text-blue-700 border-blue-200' };
  if (t.includes('text') || t.includes('varchar')) return { label: type, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  if (t.includes('bool'))      return { label: type, cls: 'bg-amber-50 text-amber-700 border-amber-200' };
  if (t.includes('timestamp') || t.includes('date')) return { label: type, cls: 'bg-sky-50 text-sky-700 border-sky-200' };
  if (t.includes('json'))      return { label: type, cls: 'bg-orange-50 text-orange-700 border-orange-200' };
  if (t.includes('numeric') || t.includes('float')) return { label: type, cls: 'bg-pink-50 text-pink-700 border-pink-200' };
  return { label: type, cls: 'bg-gray-100 text-gray-600 border-gray-200' };
}

function formatCell(val) {
  if (val === null || val === undefined)
    return <span className="text-gray-300 italic text-[11px]">null</span>;
  if (typeof val === 'boolean')
    return <span className={`text-[11px] font-semibold ${val ? 'text-emerald-600' : 'text-red-500'}`}>{val ? 'true' : 'false'}</span>;
  const str = String(val);
  if (str.length > 70)
    return <span title={str} className="cursor-help">{str.slice(0, 70)}<span className="text-gray-400">…</span></span>;
  return str;
}

function ConstraintBadge({ label, color }) {
  const cls = {
    violet: 'bg-violet-50 text-violet-700 border-violet-200',
    sky:    'bg-sky-50 text-sky-700 border-sky-200',
    amber:  'bg-amber-50 text-amber-700 border-amber-200',
    gray:   'bg-gray-100 text-gray-500 border-gray-200',
    emerald:'bg-emerald-50 text-emerald-700 border-emerald-200',
  }[color] || 'bg-gray-100 text-gray-500 border-gray-200';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${cls}`}>
      {label}
    </span>
  );
}

// ─── Storage Breakdown Panel ──────────────────────────────────────────────────

function StorageBreakdown({ tables, totalRows, dbSize }) {
  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-5 mb-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 flex items-center justify-center">
            <BarChart3 size={15} className="text-indigo-600" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-900">Row Distribution</h3>
            <p className="text-xs text-gray-400">{totalRows?.toLocaleString() ?? '—'} total rows across all tables</p>
          </div>
        </div>
        {dbSize && (
          <div className="text-right">
            <p className="text-xs text-gray-400">DB Size</p>
            <p className="text-sm font-bold text-gray-700">{(dbSize / 1048576).toFixed(2)} MB</p>
          </div>
        )}
      </div>

      {/* Stacked bar */}
      {tables.length > 0 && (
        <div className="w-full h-3 rounded-full overflow-hidden flex gap-[1px] bg-gray-100 mb-5">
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

      {/* Per-table */}
      <div className="grid grid-cols-2 gap-x-6 gap-y-3">
        {tables.map((t, i) => {
          const rows = Number(t.total_rows || t.rowCount || 0);
          const pct = totalRows ? ((rows / totalRows) * 100) : 0;
          const color = TABLE_COLORS[i % TABLE_COLORS.length];
          return (
            <div key={t.name} className="flex items-center gap-2.5 group">
              <span style={{ backgroundColor: color }} className="w-2 h-2 rounded-full shrink-0" />
              <span className="text-xs font-mono text-gray-500 w-28 truncate group-hover:text-gray-900 transition-colors">{t.name}</span>
              <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div
                  style={{ width: `${Math.max(pct, 0.5)}%`, backgroundColor: color }}
                  className="h-full rounded-full transition-all duration-500 opacity-70"
                />
              </div>
              <span className="text-[11px] font-mono text-gray-400 w-10 text-right shrink-0">{rows.toLocaleString()}</span>
              <span className="text-[11px] font-mono font-semibold w-9 text-right shrink-0" style={{ color }}>
                {pct < 1 ? '<1' : pct.toFixed(0)}%
              </span>
            </div>
          );
        })}
      </div>

      {/* DB size bar */}
      {dbSize && (
        <div className="mt-5 pt-4 border-t border-gray-100 flex items-center gap-3">
          <HardDrive size={13} className="text-gray-400 shrink-0" />
          <span className="text-xs text-gray-400">Storage used</span>
          <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
            <div
              style={{ width: `${Math.min((dbSize / (500 * 1048576)) * 100, 100)}%` }}
              className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full"
            />
          </div>
          <span className="text-xs font-semibold text-gray-600 shrink-0">
            {((dbSize / (500 * 1048576)) * 100).toFixed(1)}% of 500MB
          </span>
        </div>
      )}
    </div>
  );
}

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({ icon: Icon, label, value, sub, iconBg, iconColor }) {
  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-5 flex items-center gap-4">
      <div className={`w-12 h-12 rounded-2xl ${iconBg} flex items-center justify-center shrink-0`}>
        <Icon size={20} className={iconColor} />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-gray-400 font-medium">{label}</p>
        <p className="text-2xl font-bold text-gray-900 leading-tight">{value ?? <span className="text-gray-200">—</span>}</p>
        {sub && <p className="text-[11px] text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────

function TableSidebar({ tables, selected, onSelect, loading }) {
  const [search, setSearch] = useState('');
  const filtered = tables.filter(t => t.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <aside className="w-56 shrink-0 flex flex-col bg-white border-r border-gray-100">
      <div className="px-4 pt-4 pb-3 border-b border-gray-100">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-7 h-7 rounded-xl bg-gray-900 flex items-center justify-center">
            <Server size={12} className="text-white" />
          </div>
          <span className="text-xs font-bold text-gray-900 tracking-wide">Tables</span>
          <span className="ml-auto text-[10px] font-semibold text-gray-400 bg-gray-100 rounded px-1.5 py-0.5">{tables.length}</span>
        </div>
        <div className="relative">
          <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter tables…"
            className="w-full pl-7 pr-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-700 placeholder-gray-400 focus:outline-none focus:border-gray-400 focus:bg-white transition-all"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5">
        {loading && !tables.length ? (
          <div className="py-8 text-center text-xs text-gray-400">Loading tables…</div>
        ) : filtered.map((t, i) => {
          const rows = Number(t.total_rows || t.rowCount || 0);
          const isActive = selected === t.name;
          return (
            <button
              key={t.name}
              onClick={() => onSelect(t.name)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-2xl text-left transition-all ${
                isActive
                  ? 'bg-gray-900 text-white shadow-sm'
                  : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'
              }`}
            >
              <span
                style={{ backgroundColor: TABLE_COLORS[tables.indexOf(t) % TABLE_COLORS.length] }}
                className="w-1.5 h-1.5 rounded-full shrink-0"
              />
              <span className="text-xs font-mono truncate flex-1">{t.name}</span>
              <span className={`text-[10px] font-mono shrink-0 ${isActive ? 'text-gray-400' : 'text-gray-300'}`}>{rows}</span>
            </button>
          );
        })}
      </div>

      <div className="px-4 py-3 border-t border-gray-100 flex items-center gap-2">
        <Circle size={7} className="text-emerald-500 fill-emerald-500 animate-pulse" />
        <span className="text-[10px] text-gray-400">Connected · Read-Only</span>
      </div>
    </aside>
  );
}

// ─── Data Table ───────────────────────────────────────────────────────────────

function DataTable({ columns, rows, loading, sortBy, sortOrder, onSort }) {
  if (loading) return (
    <div className="flex flex-col items-center justify-center h-48 gap-3">
      <RefreshCw size={20} className="text-gray-300 animate-spin" />
      <p className="text-sm text-gray-400">Fetching rows…</p>
    </div>
  );
  if (!rows.length) return (
    <div className="flex flex-col items-center justify-center h-48 gap-2">
      <Rows3 size={28} className="text-gray-200" />
      <p className="text-sm text-gray-400">No rows in this table</p>
    </div>
  );
  return (
    <div className="overflow-auto h-full">
      <table className="min-w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-gray-50 border-b border-gray-100">
          <tr>
            <th className="text-left px-4 py-3 text-gray-400 font-mono font-semibold w-10 border-r border-gray-100">#</th>
            {columns.map(col => (
              <th
                key={col}
                onClick={() => onSort(col)}
                className="text-left px-4 py-3 text-gray-500 font-semibold whitespace-nowrap cursor-pointer hover:text-gray-900 hover:bg-gray-100 transition-colors select-none group"
              >
                <div className="flex items-center gap-1.5">
                  {col}
                  {sortBy === col
                    ? (sortOrder === 'asc'
                        ? <ChevronUp size={12} className="text-indigo-500" />
                        : <ChevronDown size={12} className="text-indigo-500" />)
                    : <ArrowUpDown size={11} className="text-gray-200 group-hover:text-gray-400 transition-colors" />}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {rows.map((row, ri) => (
            <tr key={ri} className="hover:bg-gray-50/70 transition-colors">
              <td className="px-4 py-2.5 text-gray-300 font-mono border-r border-gray-100 text-[10px]">{ri + 1}</td>
              {columns.map(col => (
                <td key={col} className="px-4 py-2.5 text-gray-600 font-mono whitespace-nowrap max-w-xs overflow-hidden text-ellipsis text-[11px]">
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
      <RefreshCw size={20} className="text-gray-300 animate-spin" />
      <p className="text-sm text-gray-400">Loading schema…</p>
    </div>
  );
  if (!columns.length) return (
    <div className="flex flex-col items-center justify-center h-48 gap-2">
      <Layers size={28} className="text-gray-200" />
      <p className="text-sm text-gray-400">No schema info available</p>
    </div>
  );
  return (
    <div className="overflow-auto h-full">
      <table className="min-w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-gray-50 border-b border-gray-100">
          <tr>
            {['Column', 'Type', 'Nullable', 'Default', 'Constraints'].map(h => (
              <th key={h} className="text-left px-4 py-3 text-gray-500 font-semibold whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {columns.map((col, i) => {
            const { label, cls } = typeTag(col.data_type || col.type || '');
            return (
              <tr key={i} className="hover:bg-gray-50/70 transition-colors">
                <td className="px-4 py-3 text-gray-800 font-semibold font-mono text-[11px]">{col.column_name || col.name}</td>
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold border ${cls}`}>{label}</span>
                </td>
                <td className="px-4 py-3">
                  {col.is_nullable === 'YES' || col.nullable
                    ? <ConstraintBadge label="nullable" color="amber" />
                    : <ConstraintBadge label="not null" color="emerald" />}
                </td>
                <td className="px-4 py-3 text-gray-400 font-mono text-[10px]">
                  {col.column_default || col.default_value || <span className="text-gray-200">—</span>}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {(col.is_primary || col.constraint_type === 'PRIMARY KEY') && <ConstraintBadge label="PK" color="violet" />}
                    {(col.is_foreign || col.constraint_type === 'FOREIGN KEY') && <ConstraintBadge label="FK" color="sky" />}
                    {(col.is_unique || col.constraint_type === 'UNIQUE') && <ConstraintBadge label="UNIQUE" color="amber" />}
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
  const totalRows = dbStats?.totalRows ?? tables.reduce((s, t) => s + Number(t.total_rows || t.rowCount || 0), 0);
  const sortedTables = [...tables].sort((a, b) =>
    Number(b.total_rows || b.rowCount || 0) - Number(a.total_rows || a.rowCount || 0)
  );

  return (
    <div className="flex h-[calc(100vh-56px)] bg-neutral-50 overflow-hidden -m-6 sm:-m-8">

      {/* Sidebar */}
      <TableSidebar
        tables={tables}
        selected={selectedTable}
        onSelect={name => { setSelectedTable(name); setCurrentPage(1); setSearchQuery(''); setSortBy(null); }}
        loading={tablesLoading}
      />

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">

        {/* Top header bar */}
        <div className="shrink-0 flex items-center justify-between px-6 py-3 bg-white border-b border-gray-100 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Table2 size={15} className="text-gray-400" />
              <h1 className="text-sm font-bold text-gray-900">{selectedTable || 'Database'}</h1>
            </div>
            {activeTab === 'data' && totalCount > 0 && (
              <span className="text-xs text-gray-400 bg-gray-100 rounded-lg px-2 py-0.5 font-mono">
                {totalCount.toLocaleString()} rows
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Usage toggle */}
            <button
              onClick={() => setShowBreakdown(v => !v)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                showBreakdown
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                  : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300 hover:text-gray-700'
              }`}
            >
              <BarChart3 size={13} />
              Usage
            </button>

            {/* Read-Only badge */}
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200">
              <Lock size={11} className="text-amber-600" />
              <span className="text-xs font-bold text-amber-700">Read-Only</span>
            </div>

            {/* Connection */}
            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border ${
              connected ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'
            }`}>
              {connected ? <Wifi size={12} className="text-emerald-600" /> : <WifiOff size={12} className="text-red-500" />}
              <span className={`text-xs font-bold ${connected ? 'text-emerald-700' : 'text-red-600'}`}>
                {connected ? 'Live' : 'Offline'}
              </span>
            </div>

            {/* Refresh */}
            <button
              onClick={() => activeTab === 'data' ? loadTableData() : loadTableSchema()}
              disabled={loading}
              className="p-2 rounded-xl hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors disabled:opacity-30 border border-transparent hover:border-gray-200"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Scrollable content area */}
        <div className="flex-1 overflow-y-auto">
          <div className="p-6">

            {/* Stats cards */}
            <div className="grid grid-cols-4 gap-4 mb-6">
              <StatCard icon={Users}     label="Total Users" value={dbStats?.totalUsers ?? '—'}
                iconBg="bg-indigo-50" iconColor="text-indigo-600" />
              <StatCard icon={Hash}      label="Total Rows" value={totalRows?.toLocaleString() ?? '—'}
                iconBg="bg-violet-50" iconColor="text-violet-600" />
              <StatCard icon={HardDrive} label="DB Size"
                value={dbStats?.totalSize ? `${(dbStats.totalSize / 1048576).toFixed(2)} MB` : '—'}
                sub={dbStats?.totalSize ? `${((dbStats.totalSize / (500 * 1048576)) * 100).toFixed(1)}% of 500MB` : undefined}
                iconBg="bg-emerald-50" iconColor="text-emerald-600" />
              <StatCard icon={Activity}  label="Tables" value={tables.length || '—'}
                iconBg="bg-sky-50" iconColor="text-sky-600" />
            </div>

            {/* Storage Breakdown */}
            {showBreakdown && sortedTables.length > 0 && (
              <StorageBreakdown tables={sortedTables} totalRows={totalRows} dbSize={dbStats?.totalSize} />
            )}

            {/* Error */}
            {error && (
              <div className="mb-4 px-4 py-3 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-between">
                <span className="text-sm text-red-700">{error}</span>
                <button onClick={() => setError('')} className="text-red-400 hover:text-red-700 text-lg leading-none ml-3">×</button>
              </div>
            )}

            {/* Table card */}
            <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
              {/* Tabs + search */}
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100 bg-gray-50/50">
                <div className="flex items-center gap-1 p-0.5 bg-white border border-gray-200 rounded-2xl shadow-sm">
                  {[
                    { id: 'data',      label: 'Table Data', icon: Eye },
                    { id: 'structure', label: 'Schema',     icon: Layers },
                  ].map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      onClick={() => { setActiveTab(id); setCurrentPage(1); }}
                      className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                        activeTab === id
                          ? 'bg-gray-900 text-white shadow-sm'
                          : 'text-gray-500 hover:text-gray-900'
                      }`}
                    >
                      <Icon size={12} />
                      {label}
                    </button>
                  ))}
                </div>

                {activeTab === 'data' && (
                  <div className="relative">
                    <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={e => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                      placeholder="Search rows…"
                      className="pl-9 pr-4 py-2 bg-white border border-gray-200 rounded-2xl text-xs text-gray-700 placeholder-gray-400 focus:outline-none focus:border-gray-400 transition-all w-56 shadow-sm"
                    />
                  </div>
                )}
              </div>

              {/* Data */}
              <div className="overflow-hidden" style={{ height: '400px' }}>
                {activeTab === 'data'
                  ? <DataTable columns={tableColumns} rows={tableRows} loading={loading} sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
                  : <SchemaTable columns={tableSchema} loading={loading} />
                }
              </div>

              {/* Pagination */}
              {activeTab === 'data' && totalPages > 1 && (
                <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100 bg-gray-50/50">
                  <span className="text-xs text-gray-400 font-mono">
                    Page {currentPage} of {totalPages} · {totalCount.toLocaleString()} rows
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className="p-1.5 rounded-xl hover:bg-gray-100 text-gray-400 hover:text-gray-700 disabled:opacity-30 transition-colors"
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
                          className={`w-8 h-8 rounded-xl text-xs font-semibold transition-colors ${
                            p === currentPage ? 'bg-gray-900 text-white' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900'
                          }`}
                        >
                          {p}
                        </button>
                      );
                    })}
                    <button
                      onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                      disabled={currentPage === totalPages}
                      className="p-1.5 rounded-xl hover:bg-gray-100 text-gray-400 hover:text-gray-700 disabled:opacity-30 transition-colors"
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>
                </div>
              )}
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}
