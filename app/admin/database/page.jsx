'use client';

import { useState, useEffect, useCallback } from 'react';
import { databaseService } from '@/lib/database-service';
import {
  Database, Table2, Search, ChevronLeft, ChevronRight,
  RefreshCw, ChevronUp, ChevronDown, Eye, Layers,
  Activity, HardDrive, Users, Hash, Wifi, WifiOff,
  Lock, ArrowUpDown, Circle
} from 'lucide-react';

// ─── Utility ──────────────────────────────────────────────────────────────────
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
  if (val === null || val === undefined) return <span className="text-zinc-600 italic text-xs">null</span>;
  if (typeof val === 'boolean') return (
    <span className={val ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
      {val ? 'true' : 'false'}
    </span>
  );
  const str = String(val);
  if (str.length > 60) return <span title={str} className="cursor-help">{str.slice(0, 60)}<span className="text-zinc-500">…</span></span>;
  return str;
}

function Badge({ children, color = 'zinc' }) {
  const colors = {
    zinc: 'bg-zinc-800 text-zinc-300 border-zinc-700',
    violet: 'bg-violet-900/40 text-violet-300 border-violet-700/50',
    emerald: 'bg-emerald-900/40 text-emerald-300 border-emerald-700/50',
    amber: 'bg-amber-900/40 text-amber-300 border-amber-700/50',
    sky: 'bg-sky-900/40 text-sky-300 border-sky-700/50',
  };
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border ${colors[color]}`}>
      {children}
    </span>
  );
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────
function Sidebar({ tables, selected, onSelect, loading }) {
  const [search, setSearch] = useState('');
  const filtered = tables.filter(t => t.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <aside className="w-56 shrink-0 flex flex-col bg-[#0f0f10] border-r border-zinc-800 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-zinc-800">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-6 h-6 rounded bg-zinc-700 flex items-center justify-center">
            <Database size={12} className="text-zinc-300" />
          </div>
          <span className="text-xs font-bold text-zinc-200 tracking-wider uppercase">Tables</span>
        </div>
        <div className="relative">
          <Search size={11} className="absolute left-2 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter tables..."
            className="w-full pl-6 pr-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-xs text-zinc-300 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
          />
        </div>
      </div>

      {/* Table list */}
      <div className="flex-1 overflow-y-auto py-1">
        {loading && tables.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-zinc-600">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-zinc-600">No tables found</div>
        ) : filtered.map(t => (
          <button
            key={t.name}
            onClick={() => onSelect(t.name)}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors ${
              selected === t.name
                ? 'bg-zinc-800 text-white border-l-2 border-indigo-500'
                : 'text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200 border-l-2 border-transparent'
            }`}
          >
            <Table2 size={12} className="shrink-0 opacity-70" />
            <span className="text-xs font-mono truncate">{t.name}</span>
            {t.row_count !== undefined && (
              <span className="ml-auto text-[10px] text-zinc-600 font-mono">{t.row_count}</span>
            )}
          </button>
        ))}
      </div>

      {/* Footer */}
      <div className="px-3 py-2.5 border-t border-zinc-800 flex items-center gap-1.5">
        <Circle size={7} className="text-emerald-400 fill-emerald-400 animate-pulse" />
        <span className="text-[10px] text-zinc-500">Connected · Read-Only</span>
      </div>
    </aside>
  );
}

// ─── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({ icon: Icon, label, value, accent }) {
  const accents = {
    indigo: 'border-indigo-500/30 bg-indigo-500/5',
    violet: 'border-violet-500/30 bg-violet-500/5',
    emerald: 'border-emerald-500/30 bg-emerald-500/5',
    sky: 'border-sky-500/30 bg-sky-500/5',
  };
  const iconColors = {
    indigo: 'text-indigo-400',
    violet: 'text-violet-400',
    emerald: 'text-emerald-400',
    sky: 'text-sky-400',
  };
  return (
    <div className={`rounded-xl border p-4 flex items-center gap-3 ${accents[accent]}`}>
      <div className={`${iconColors[accent]}`}>
        <Icon size={18} />
      </div>
      <div>
        <p className="text-[10px] text-zinc-500 uppercase tracking-widest font-semibold">{label}</p>
        <p className="text-lg font-bold text-zinc-100 font-mono leading-tight">{value ?? '—'}</p>
      </div>
    </div>
  );
}

// ─── Data Table ───────────────────────────────────────────────────────────────
function DataTable({ columns, rows, loading, sortBy, sortOrder, onSort }) {
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-48 gap-3">
        <RefreshCw size={22} className="text-zinc-500 animate-spin" />
        <p className="text-xs text-zinc-500">Fetching rows…</p>
      </div>
    );
  }
  if (!rows.length) {
    return (
      <div className="flex flex-col items-center justify-center h-48 gap-2">
        <Table2 size={28} className="text-zinc-700" />
        <p className="text-sm text-zinc-500">No rows in this table</p>
      </div>
    );
  }

  return (
    <div className="overflow-auto h-full">
      <table className="min-w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10">
          <tr className="bg-[#111113] border-b border-zinc-800">
            <th className="text-left px-3 py-2.5 text-zinc-600 font-mono font-semibold w-10 border-r border-zinc-800">#</th>
            {columns.map(col => (
              <th
                key={col}
                onClick={() => onSort(col)}
                className="text-left px-3 py-2.5 text-zinc-400 font-mono font-semibold whitespace-nowrap cursor-pointer hover:text-zinc-200 hover:bg-zinc-800/60 transition-colors select-none group"
              >
                <div className="flex items-center gap-1.5">
                  <span>{col}</span>
                  {sortBy === col ? (
                    sortOrder === 'asc'
                      ? <ChevronUp size={11} className="text-indigo-400" />
                      : <ChevronDown size={11} className="text-indigo-400" />
                  ) : (
                    <ArrowUpDown size={10} className="text-zinc-700 group-hover:text-zinc-500 transition-colors" />
                  )}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr
              key={ri}
              className="border-b border-zinc-800/60 hover:bg-zinc-800/30 transition-colors"
            >
              <td className="px-3 py-2 text-zinc-700 font-mono border-r border-zinc-800/40 text-[10px]">{ri + 1}</td>
              {columns.map(col => (
                <td key={col} className="px-3 py-2 text-zinc-300 font-mono whitespace-nowrap max-w-xs overflow-hidden text-ellipsis">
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
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-48 gap-3">
        <RefreshCw size={22} className="text-zinc-500 animate-spin" />
        <p className="text-xs text-zinc-500">Loading schema…</p>
      </div>
    );
  }
  if (!columns.length) {
    return (
      <div className="flex flex-col items-center justify-center h-48 gap-2">
        <Layers size={28} className="text-zinc-700" />
        <p className="text-sm text-zinc-500">No schema information</p>
      </div>
    );
  }
  return (
    <div className="overflow-auto h-full">
      <table className="min-w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10">
          <tr className="bg-[#111113] border-b border-zinc-800">
            {['Column', 'Type', 'Nullable', 'Default', 'Constraints'].map(h => (
              <th key={h} className="text-left px-4 py-2.5 text-zinc-500 font-mono font-semibold whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {columns.map((col, i) => (
            <tr key={i} className="border-b border-zinc-800/60 hover:bg-zinc-800/30 transition-colors">
              <td className="px-4 py-2.5 text-zinc-200 font-mono font-semibold">{col.column_name || col.name}</td>
              <td className={`px-4 py-2.5 font-mono font-semibold ${typeColor(col.data_type || col.type)}`}>
                {col.data_type || col.type || '—'}
              </td>
              <td className="px-4 py-2.5">
                {col.is_nullable === 'YES' || col.nullable
                  ? <Badge color="amber">nullable</Badge>
                  : <Badge color="emerald">not null</Badge>}
              </td>
              <td className="px-4 py-2.5 text-zinc-500 font-mono text-[10px]">
                {col.column_default || col.default_value || <span className="text-zinc-700">—</span>}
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

  // Load tables & stats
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
        setError(result.error || 'Failed to connect');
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

  // Load table data or schema when selection changes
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
      limit: pageSize,
      offset: (currentPage - 1) * pageSize,
      sortBy, sortOrder,
      search: searchQuery || undefined,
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

  const handleSort = (col) => {
    if (sortBy === col) setSortOrder(o => o === 'asc' ? 'desc' : 'asc');
    else { setSortBy(col); setSortOrder('asc'); }
  };

  const handleSearch = (e) => {
    setSearchQuery(e.target.value);
    setCurrentPage(1);
  };

  const handleRefresh = () => {
    if (activeTab === 'data') loadTableData();
    else loadTableSchema();
  };

  const totalPages = Math.ceil(totalCount / pageSize);

  return (
    <div className="flex h-[calc(100vh-56px)] bg-[#0d0d0f] text-zinc-200 overflow-hidden">

      {/* Sidebar */}
      <Sidebar
        tables={tables}
        selected={selectedTable}
        onSelect={(name) => { setSelectedTable(name); setCurrentPage(1); setSearchQuery(''); setSortBy(null); }}
        loading={tablesLoading}
      />

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* Top bar */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3 border-b border-zinc-800 bg-[#0f0f11]">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Table2 size={15} className="text-indigo-400" />
              <span className="text-sm font-bold text-zinc-100 font-mono">{selectedTable || 'Select a table'}</span>
            </div>
            {totalCount > 0 && activeTab === 'data' && (
              <span className="text-[10px] text-zinc-500 font-mono">{totalCount.toLocaleString()} rows</span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Read-only badge */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-800 border border-zinc-700">
              <Lock size={10} className="text-amber-400" />
              <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">Read-Only</span>
            </div>

            {/* Connection status */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-800 border border-zinc-700">
              {connected
                ? <Wifi size={11} className="text-emerald-400" />
                : <WifiOff size={11} className="text-red-400" />}
              <span className={`text-[10px] font-bold ${connected ? 'text-emerald-400' : 'text-red-400'}`}>
                {connected ? 'Live' : 'Offline'}
              </span>
            </div>

            {/* Refresh */}
            <button
              onClick={handleRefresh}
              disabled={loading}
              className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-500 hover:text-zinc-200 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Stats row */}
        <div className="shrink-0 grid grid-cols-4 gap-3 p-4 border-b border-zinc-800 bg-[#0f0f11]">
          <StatCard icon={Users} label="Total Users" value={dbStats?.totalUsers} accent="indigo" />
          <StatCard icon={Hash} label="Total Rows" value={dbStats?.totalRows?.toLocaleString()} accent="violet" />
          <StatCard icon={HardDrive} label="DB Size" value={dbStats?.totalSize ? `${(dbStats.totalSize / 1048576).toFixed(2)} MB` : '—'} accent="emerald" />
          <StatCard icon={Activity} label="Tables" value={tables.length} accent="sky" />
        </div>

        {/* Error */}
        {error && (
          <div className="shrink-0 mx-4 mt-3 px-4 py-2.5 rounded-lg bg-red-900/20 border border-red-700/30 flex items-center justify-between">
            <span className="text-xs text-red-300">{error}</span>
            <button onClick={() => setError('')} className="text-red-500 hover:text-red-300 text-lg leading-none">×</button>
          </div>
        )}

        {/* Tabs + Search */}
        <div className="shrink-0 flex items-center justify-between px-4 py-2.5 border-b border-zinc-800 bg-[#0f0f11] gap-4">
          {/* Tabs */}
          <div className="flex items-center gap-1 p-0.5 bg-zinc-800 rounded-lg">
            {[
              { id: 'data', label: 'Table Data', icon: Eye },
              { id: 'structure', label: 'Schema', icon: Layers },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => { setActiveTab(id); setCurrentPage(1); }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  activeTab === id
                    ? 'bg-zinc-700 text-white shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <Icon size={12} />
                {label}
              </button>
            ))}
          </div>

          {/* Search (only for data tab) */}
          {activeTab === 'data' && (
            <div className="relative flex-1 max-w-sm">
              <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={handleSearch}
                placeholder="Search rows…"
                className="w-full pl-8 pr-3 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-xs text-zinc-300 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
              />
            </div>
          )}
        </div>

        {/* Content area */}
        <div className="flex-1 overflow-hidden">
          {activeTab === 'data' ? (
            <DataTable
              columns={tableColumns}
              rows={tableRows}
              loading={loading}
              sortBy={sortBy}
              sortOrder={sortOrder}
              onSort={handleSort}
            />
          ) : (
            <SchemaTable columns={tableSchema} loading={loading} />
          )}
        </div>

        {/* Pagination (data tab only) */}
        {activeTab === 'data' && totalPages > 1 && (
          <div className="shrink-0 flex items-center justify-between px-5 py-2.5 border-t border-zinc-800 bg-[#0f0f11]">
            <span className="text-[11px] text-zinc-500 font-mono">
              Page {currentPage} of {totalPages} · {totalCount.toLocaleString()} total rows
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-1.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 disabled:opacity-30 transition-colors"
              >
                <ChevronLeft size={15} />
              </button>
              {/* Page pills */}
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                const start = Math.max(1, currentPage - 2);
                const p = start + i;
                if (p > totalPages) return null;
                return (
                  <button
                    key={p}
                    onClick={() => setCurrentPage(p)}
                    className={`w-7 h-7 rounded text-xs font-mono font-semibold transition-colors ${
                      p === currentPage
                        ? 'bg-indigo-600 text-white'
                        : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 disabled:opacity-30 transition-colors"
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
