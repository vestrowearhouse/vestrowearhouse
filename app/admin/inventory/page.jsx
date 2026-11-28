'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  DollarSign,
  Loader2,
  PackageX,
  Save,
  Search,
  XCircle,
} from 'lucide-react';

const TABS = [
  { id: 'all', label: 'All SKUs' },
  { id: 'low_stock', label: 'Low Stock' },
  { id: 'out_of_stock', label: 'Out of Stock' },
  { id: 'pre_order', label: 'Pre-order' },
];

export default function InventoryPage() {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [summary, setSummary] = useState({
    totalSKUs: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    totalStockValue: 0,
  });
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [banner, setBanner] = useState(null);

  const [tab, setTab] = useState('all');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState('stock_asc');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  // Inline row edits: { [id]: { stock_quantity, low_stock_threshold, stock_status } }
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState(null);

  // Bulk selection & bulk bar
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkQty, setBulkQty] = useState('');
  const [bulkMode, setBulkMode] = useState('set');
  const [bulkThreshold, setBulkThreshold] = useState('');
  const [bulkSaving, setBulkSaving] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchInventory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        tab,
        category,
        sort,
        page: String(page),
        limit: '25',
      });
      if (query) qs.set('q', query);
      const res = await fetch(`/api/admin/inventory?${qs.toString()}`, { credentials: 'include' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Failed to load inventory (HTTP ${res.status})`);
      }
      setItems(data.items || []);
      setCategories(data.categories || []);
      setSummary(data.summary || summary);
      setPagination(data.pagination || { page: 1, limit: 25, total: 0, totalPages: 1 });
      setDrafts({});
      setSelectedIds([]);
    } catch (err) {
      setError(err?.message || 'Failed to load inventory');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, category, sort, query, page]);

  useEffect(() => {
    fetchInventory();
  }, [fetchInventory]);

  const notify = (type, text) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4000);
  };

  const getDraft = (item) => drafts[item.id] || {
    stock_quantity: item.stock_quantity,
    low_stock_threshold: item.low_stock_threshold,
    stock_status: item.stock_status,
  };

  const setDraftField = (item, field, value) => {
    const cur = getDraft(item);
    setDrafts((prev) => ({
      ...prev,
      [item.id]: { ...cur, [field]: value },
    }));
  };

  const saveSingleRow = async (item) => {
    const draft = drafts[item.id];
    if (!draft) return;
    setSavingId(item.id);
    try {
      const res = await fetch('/api/admin/inventory', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          id: item.id,
          stock_quantity: Number(draft.stock_quantity),
          low_stock_threshold: Number(draft.low_stock_threshold),
          stock_status: draft.stock_status,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Update failed');
      notify('success', `Updated stock for "${item.name}".`);
      fetchInventory();
    } catch (err) {
      notify('error', err?.message || 'Failed to update product');
    } finally {
      setSavingId(null);
    }
  };

  const handleBulkApply = async () => {
    if (selectedIds.length === 0) return;
    if (bulkQty === '' && bulkThreshold === '') {
      notify('error', 'Enter a stock quantity or threshold value to update.');
      return;
    }
    setBulkSaving(true);
    try {
      const payload = { ids: selectedIds, mode: bulkMode };
      if (bulkQty !== '') payload.stock_quantity = Number(bulkQty);
      if (bulkThreshold !== '') payload.low_stock_threshold = Number(bulkThreshold);

      const res = await fetch('/api/admin/inventory', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Bulk update failed');
      notify('success', `Bulk updated ${data.updatedCount} item(s).`);
      setBulkQty('');
      setBulkThreshold('');
      fetchInventory();
    } catch (err) {
      notify('error', err?.message || 'Bulk update failed');
    } finally {
      setBulkSaving(false);
    }
  };

  const allSelected = items.length > 0 && items.every((i) => selectedIds.includes(i.id));

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-10">
      {/* Header */}
      <div className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-neutral-400 mb-1">Catalog Control</p>
          <h1 className="text-2xl font-black uppercase tracking-wider text-black">Inventory Management</h1>
          <p className="text-xs text-neutral-500 mt-1">
            Monitor live SKU stock levels, low-stock thresholds, and bulk quantity adjustments.
          </p>
        </div>
      </div>

      {banner && (
        <div
          className={`p-4 rounded-xl text-xs font-bold flex items-center gap-2.5 border ${
            banner.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          {banner.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
          <span>{banner.text}</span>
        </div>
      )}

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
            <Boxes className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block">Total SKUs</span>
            <span className="text-lg font-black text-black">{summary.totalSKUs}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => { setTab('low_stock'); setPage(1); }}
          className="text-left bg-white p-4 rounded-2xl border border-neutral-200 hover:border-amber-400 shadow-sm flex items-center gap-3 cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 border border-amber-200 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block">Low Stock</span>
            <span className="text-lg font-black text-black">{summary.lowStockCount}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => { setTab('out_of_stock'); setPage(1); }}
          className="text-left bg-white p-4 rounded-2xl border border-neutral-200 hover:border-rose-400 shadow-sm flex items-center gap-3 cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-800 border border-rose-200 flex items-center justify-center shrink-0">
            <PackageX className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block">Out of Stock</span>
            <span className="text-lg font-black text-black">{summary.outOfStockCount}</span>
          </div>
        </button>

        <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-neutral-100 text-black border border-neutral-200 flex items-center justify-center shrink-0">
            <DollarSign className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block">Stock Value</span>
            <span className="text-lg font-black text-black">৳{Number(summary.totalStockValue || 0).toLocaleString()}</span>
          </div>
        </div>
      </div>

      {/* Tabs + Filters */}
      <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => { setTab(t.id); setPage(1); }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer transition-all ${
                tab === t.id ? 'bg-black text-white' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2 border-t border-neutral-100">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by product name or SKU..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs focus:outline-none focus:border-black"
            />
          </div>

          <select
            value={category}
            onChange={(e) => { setCategory(e.target.value); setPage(1); }}
            className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-black"
          >
            <option value="all">Category: All</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => { setSort(e.target.value); setPage(1); }}
            className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-black"
          >
            <option value="stock_asc">Sort: Stock Low → High</option>
            <option value="stock_desc">Sort: Stock High → Low</option>
            <option value="name_asc">Sort: Name A → Z</option>
          </select>
        </div>
      </div>

      {/* Bulk Update Toolbar */}
      {selectedIds.length > 0 && (
        <div className="bg-black text-white p-4 rounded-2xl shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-bold uppercase tracking-wider">
            {selectedIds.length} product(s) selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkMode}
              onChange={(e) => setBulkMode(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-neutral-800 border border-neutral-700 text-white font-semibold"
            >
              <option value="set">Set Stock =</option>
              <option value="delta">Adjust Stock +/-</option>
            </select>
            <input
              type="number"
              placeholder="Qty"
              value={bulkQty}
              onChange={(e) => setBulkQty(e.target.value)}
              className="w-24 px-2.5 py-1.5 rounded-lg bg-neutral-800 border border-neutral-700 text-white"
            />
            <input
              type="number"
              min="0"
              placeholder="Threshold"
              value={bulkThreshold}
              onChange={(e) => setBulkThreshold(e.target.value)}
              className="w-28 px-2.5 py-1.5 rounded-lg bg-neutral-800 border border-neutral-700 text-white"
            />
            <button
              onClick={handleBulkApply}
              disabled={bulkSaving}
              className="px-4 py-1.5 rounded-lg bg-white text-black font-bold uppercase tracking-wider hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
            >
              {bulkSaving ? 'Applying...' : 'Apply Bulk'}
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      {error ? (
        <div className="bg-white rounded-2xl p-8 border border-rose-200 text-center space-y-3">
          <p className="text-xs font-bold text-rose-800">{error}</p>
          <button
            onClick={fetchInventory}
            className="px-4 py-2 bg-black text-white rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="bg-white rounded-2xl p-12 border border-neutral-200 text-center">
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-black mb-2" />
          <p className="text-xs text-neutral-500 font-semibold">Loading inventory...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 border border-neutral-200 text-center space-y-2">
          <Boxes className="w-8 h-8 text-neutral-400 mx-auto" />
          <p className="text-sm font-bold text-neutral-900">No inventory items match filters</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 text-neutral-500 font-bold uppercase tracking-wider text-[10px] border-b border-neutral-200">
                <tr>
                  <th className="px-4 py-3.5 w-10">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={() => setSelectedIds(allSelected ? [] : items.map((i) => i.id))}
                      className="accent-black cursor-pointer"
                    />
                  </th>
                  <th className="px-4 py-3.5">Product</th>
                  <th className="px-3 py-3.5">SKU</th>
                  <th className="px-3 py-3.5">Category</th>
                  <th className="px-3 py-3.5">Stock Qty</th>
                  <th className="px-3 py-3.5">Low Threshold</th>
                  <th className="px-3 py-3.5">Status</th>
                  <th className="px-3 py-3.5 text-right">Price</th>
                  <th className="px-4 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-medium">
                {items.map((item) => {
                  const draft = getDraft(item);
                  const isDirty = Boolean(drafts[item.id]);
                  return (
                    <tr key={item.id} className="hover:bg-neutral-50 transition-colors">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(item.id)}
                          onChange={() =>
                            setSelectedIds((prev) =>
                              prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]
                            )
                          }
                          className="accent-black cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-neutral-900">{item.name}</div>
                        {item.is_out_of_stock ? (
                          <span className="text-[10px] font-bold text-rose-700">Out of stock</span>
                        ) : item.is_low_stock ? (
                          <span className="text-[10px] font-bold text-amber-700">Low stock (&le; {item.low_stock_threshold})</span>
                        ) : item.is_preorder ? (
                          <span className="text-[10px] font-bold text-sky-700 flex items-center gap-1"><Clock className="w-3 h-3" /> Pre-order</span>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-neutral-600">{item.sku}</td>
                      <td className="px-3 py-3 text-neutral-700">{item.category_name}</td>
                      <td className="px-3 py-3">
                        <input
                          type="number"
                          min="0"
                          value={draft.stock_quantity}
                          onChange={(e) => setDraftField(item, 'stock_quantity', e.target.value)}
                          className="w-20 px-2.5 py-1 bg-neutral-50 border border-neutral-300 rounded-lg font-bold text-neutral-900 focus:outline-none focus:border-black"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <input
                          type="number"
                          min="0"
                          value={draft.low_stock_threshold}
                          onChange={(e) => setDraftField(item, 'low_stock_threshold', e.target.value)}
                          className="w-20 px-2.5 py-1 bg-neutral-50 border border-neutral-300 rounded-lg font-semibold text-neutral-800 focus:outline-none focus:border-black"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <select
                          value={draft.stock_status}
                          onChange={(e) => setDraftField(item, 'stock_status', e.target.value)}
                          className="px-2.5 py-1 bg-neutral-50 border border-neutral-300 rounded-lg text-[11px] font-bold focus:outline-none focus:border-black"
                        >
                          <option value="in_stock">in_stock</option>
                          <option value="out_of_stock">out_of_stock</option>
                          <option value="pre_order">pre_order</option>
                        </select>
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-neutral-900">
                        ৳{Number(item.price || 0).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          disabled={!isDirty || savingId === item.id}
                          onClick={() => saveSingleRow(item)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all ${
                            isDirty
                              ? 'bg-black text-white hover:bg-neutral-800 cursor-pointer'
                              : 'bg-neutral-100 text-neutral-400 cursor-not-allowed'
                          }`}
                        >
                          <Save className="w-3 h-3" />
                          {savingId === item.id ? 'Saving' : 'Save'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {pagination.totalPages > 1 && (
            <div className="px-5 py-3 border-t border-neutral-100 flex items-center justify-between text-xs">
              <span className="text-neutral-600">
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} items)
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-neutral-200 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <button
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-neutral-200 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
