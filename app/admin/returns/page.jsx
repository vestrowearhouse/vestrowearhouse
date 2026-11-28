'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Loader2,
  Package,
  Plus,
  RotateCcw,
  Search,
  Truck,
  X,
  XCircle,
} from 'lucide-react';

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'requested', label: 'Requested' },
  { id: 'approved', label: 'Approved' },
  { id: 'picked_up', label: 'Picked Up' },
  { id: 'received', label: 'Received' },
  { id: 'refunded', label: 'Refunded' },
  { id: 'rejected', label: 'Rejected' },
];

const STATUS_STYLES = {
  requested: 'bg-amber-50 text-amber-800 border-amber-200',
  approved: 'bg-sky-50 text-sky-800 border-sky-200',
  picked_up: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  received: 'bg-violet-50 text-violet-800 border-violet-200',
  refunded: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-800 border-rose-200',
};

export default function ReturnsPage() {
  const [returnsList, setReturnsList] = useState([]);
  const [summary, setSummary] = useState({ all: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [banner, setBanner] = useState(null);

  const [statusTab, setStatusTab] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  // Create Return modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [orderLookupInput, setOrderLookupInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState(null);
  const [lookedUpOrder, setLookedUpOrder] = useState(null);
  const [selectedOrderItems, setSelectedOrderItems] = useState({});
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [refundMethod, setRefundMethod] = useState('bkash');
  const [refundAmount, setRefundAmount] = useState('');
  const [creating, setCreating] = useState(false);

  // Detail Drawer state
  const [activeReturn, setActiveReturn] = useState(null);
  const [refundRefInput, setRefundRefInput] = useState('');
  const [statusError, setStatusError] = useState(null);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchReturns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ status: statusTab, page: String(page), limit: '25' });
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      if (query) qs.set('q', query);

      const res = await fetch(`/api/admin/returns?${qs.toString()}`, { credentials: 'include' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Failed to load returns (HTTP ${res.status})`);
      }
      setReturnsList(data.returns || []);
      setSummary(data.summary || { all: 0 });
      setPagination(data.pagination || { page: 1, limit: 25, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err?.message || 'Unable to load returns');
    } finally {
      setLoading(false);
    }
  }, [statusTab, fromDate, toDate, query, page]);

  useEffect(() => {
    fetchReturns();
  }, [fetchReturns]);

  const notify = (type, text) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4000);
  };

  const handleLookupOrder = async () => {
    if (!orderLookupInput.trim()) return;
    setLookupLoading(true);
    setLookupError(null);
    setLookedUpOrder(null);
    try {
      const res = await fetch(`/api/admin/returns?lookupOrder=${encodeURIComponent(orderLookupInput.trim())}`, {
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Order not found');
      setLookedUpOrder(data.order);
      const initialSel = {};
      let sum = 0;
      (data.order.items || []).forEach((it, idx) => {
        initialSel[idx] = { checked: true, quantity: it.quantity, condition_note: '' };
        sum += it.quantity * it.unit_price;
      });
      setSelectedOrderItems(initialSel);
      setRefundAmount(String(sum));
    } catch (err) {
      setLookupError(err?.message || 'Failed to find order');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleCreateReturn = async (e) => {
    e.preventDefault();
    if (!lookedUpOrder) return;
    const picked = (lookedUpOrder.items || [])
      .map((it, idx) => ({ ...it, sel: selectedOrderItems[idx] }))
      .filter((x) => x.sel?.checked)
      .map((x) => ({
        product_id: x.product_id,
        name: x.name,
        sku: x.sku,
        quantity: Number(x.sel.quantity || 1),
        unit_price: Number(x.unit_price || 0),
        condition_note: x.sel.condition_note || '',
      }));

    if (picked.length === 0) {
      setLookupError('Please select at least one item to return.');
      return;
    }

    setCreating(true);
    setLookupError(null);
    try {
      const res = await fetch('/api/admin/returns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          order_id: lookedUpOrder.id,
          reason,
          note,
          refund_method: refundMethod,
          refund_amount: refundAmount === '' ? undefined : Number(refundAmount),
          items: picked,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Failed to create return');
      setCreateOpen(false);
      setOrderLookupInput('');
      setLookedUpOrder(null);
      setReason('');
      setNote('');
      notify('success', `Created return ${data.returnRequest.return_number}.`);
      fetchReturns();
    } catch (err) {
      setLookupError(err?.message || 'Failed to create return');
    } finally {
      setCreating(false);
    }
  };

  const handleStatusTransition = async (ret, nextStatus) => {
    setStatusError(null);
    if (nextStatus === 'refunded' && !refundRefInput.trim()) {
      setStatusError('Please enter a refund transaction reference (refund_ref) before marking as Refunded.');
      return;
    }
    setUpdating(true);
    try {
      const res = await fetch('/api/admin/returns', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          id: ret.id,
          status: nextStatus,
          refund_ref: nextStatus === 'refunded' ? refundRefInput.trim() : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Status update failed');
      setActiveReturn(data.returnRequest);
      notify('success', `Return ${data.returnRequest.return_number} marked as ${nextStatus}.`);
      fetchReturns();
    } catch (err) {
      setStatusError(err?.message || 'Update failed');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-10">
      {/* Header */}
      <div className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-neutral-400 mb-1">Sales &amp; After-Care</p>
          <h1 className="text-2xl font-black uppercase tracking-wider text-black">Returns &amp; Refunds</h1>
          <p className="text-xs text-neutral-500 mt-1">Manage customer return requests, pickups, inspection, and verified refunds.</p>
        </div>
        <button
          onClick={() => {
            setLookupError(null);
            setLookedUpOrder(null);
            setOrderLookupInput('');
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Create Return
        </button>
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

      {/* Status Tabs + Filters */}
      <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => { setStatusTab(t.id); setPage(1); }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer ${
                statusTab === t.id ? 'bg-black text-white' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
              }`}
            >
              {t.label} ({summary[t.id] ?? 0})
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2 border-t border-neutral-100">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search return number, order number, or order ID..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs focus:outline-none focus:border-black"
            />
          </div>
          <div className="flex items-center gap-2 text-xs">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => { setFromDate(e.target.value); setPage(1); }}
              className="px-3 py-1.5 bg-neutral-50 border border-neutral-200 rounded-xl"
            />
            <span className="text-neutral-400">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => { setToDate(e.target.value); setPage(1); }}
              className="px-3 py-1.5 bg-neutral-50 border border-neutral-200 rounded-xl"
            />
          </div>
        </div>
      </div>

      {/* Table */}
      {error ? (
        <div className="bg-white rounded-2xl p-8 border border-rose-200 text-center space-y-3">
          <p className="text-xs font-bold text-rose-800">{error}</p>
          <button onClick={fetchReturns} className="px-4 py-2 bg-black text-white rounded-xl text-xs font-bold uppercase">
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="bg-white rounded-2xl p-12 border border-neutral-200 text-center">
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-black mb-2" />
          <p className="text-xs text-neutral-500 font-semibold">Loading return requests...</p>
        </div>
      ) : returnsList.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 border border-neutral-200 text-center space-y-2">
          <RotateCcw className="w-8 h-8 text-neutral-400 mx-auto" />
          <p className="text-sm font-bold text-neutral-900">No returns found</p>
          <p className="text-xs text-neutral-500">Create a return from any customer order using Order ID or Order Number.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 text-neutral-500 font-bold uppercase tracking-wider text-[10px] border-b border-neutral-200">
                <tr>
                  <th className="px-5 py-3.5">Return #</th>
                  <th className="px-4 py-3.5">Order</th>
                  <th className="px-4 py-3.5">Reason &amp; Items</th>
                  <th className="px-4 py-3.5">Refund</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Created (Dhaka)</th>
                  <th className="px-5 py-3.5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-medium">
                {returnsList.map((r) => (
                  <tr key={r.id} className="hover:bg-neutral-50 transition-colors">
                    <td className="px-5 py-3.5 font-mono font-bold text-black">{r.return_number}</td>
                    <td className="px-4 py-3.5">
                      <div className="font-bold text-neutral-900">{r.order_number || r.order_id.slice(0, 8)}</div>
                      <div className="text-[11px] text-neutral-500">{r.customer_name}</div>
                    </td>
                    <td className="px-4 py-3.5 max-w-xs">
                      <div className="text-neutral-800 line-clamp-1">{r.reason || '—'}</div>
                      <div className="text-[11px] text-neutral-500">{r.items?.length || 0} item(s)</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-bold text-neutral-900">৳{Number(r.refund_amount || 0).toLocaleString()}</div>
                      <div className="text-[10px] uppercase text-neutral-500">{r.refund_method || '—'}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border ${STATUS_STYLES[r.status] || STATUS_STYLES.requested}`}>
                        {r.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-neutral-600">
                      {r.created_at ? new Date(r.created_at).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }) : '—'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => {
                          setStatusError(null);
                          setRefundRefInput(r.refund_ref || '');
                          setActiveReturn(r);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-neutral-300 hover:border-black text-[11px] font-bold uppercase cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pagination.totalPages > 1 && (
            <div className="px-5 py-3 border-t border-neutral-100 flex items-center justify-between text-xs">
              <span className="text-neutral-600">
                Page {pagination.page} of {pagination.totalPages}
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

      {/* Create Return Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleCreateReturn} className="bg-white rounded-2xl border border-neutral-200 shadow-2xl max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase tracking-wider text-black">Create Return From Order</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="p-1.5 rounded-lg hover:bg-neutral-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {lookupError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">{lookupError}</div>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                value={orderLookupInput}
                onChange={(e) => setOrderLookupInput(e.target.value)}
                placeholder="Enter Order ID (UUID) or Order Number (ORD-...)"
                className="flex-1 px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl text-xs focus:outline-none focus:border-black"
              />
              <button
                type="button"
                onClick={handleLookupOrder}
                disabled={lookupLoading}
                className="px-4 py-2 rounded-xl bg-neutral-900 text-white text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                {lookupLoading ? 'Finding...' : 'Lookup'}
              </button>
            </div>

            {lookedUpOrder && (
              <div className="space-y-4 pt-2 border-t border-neutral-100 text-xs">
                <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-black">{lookedUpOrder.order_number || lookedUpOrder.id}</div>
                    <div className="text-neutral-600">{lookedUpOrder.customer_name} • {lookedUpOrder.customer_phone}</div>
                  </div>
                  <div className="font-bold text-black">৳{lookedUpOrder.total.toLocaleString()}</div>
                </div>

                <div className="space-y-2">
                  <span className="font-bold uppercase text-[10px] text-neutral-600 block">Select Order Items</span>
                  {(lookedUpOrder.items || []).map((it, idx) => {
                    const sel = selectedOrderItems[idx] || { checked: false, quantity: 1 };
                    return (
                      <div key={idx} className="p-2.5 rounded-xl border border-neutral-200 flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 font-semibold cursor-pointer flex-1">
                          <input
                            type="checkbox"
                            checked={sel.checked}
                            onChange={(e) =>
                              setSelectedOrderItems((prev) => ({
                                ...prev,
                                [idx]: { ...sel, checked: e.target.checked },
                              }))
                            }
                            className="accent-black"
                          />
                          <span>{it.name} (৳{it.unit_price})</span>
                        </label>
                        <input
                          type="number"
                          min="1"
                          max={it.quantity}
                          value={sel.quantity}
                          onChange={(e) =>
                            setSelectedOrderItems((prev) => ({
                              ...prev,
                              [idx]: { ...sel, quantity: e.target.value },
                            }))
                          }
                          className="w-16 px-2 py-1 border border-neutral-300 rounded-lg text-center"
                        />
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold uppercase text-[10px] text-neutral-600 mb-1">Refund Method</label>
                    <select
                      value={refundMethod}
                      onChange={(e) => setRefundMethod(e.target.value)}
                      className="w-full px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl font-semibold"
                    >
                      <option value="bkash">bKash</option>
                      <option value="nagad">Nagad</option>
                      <option value="bank">Bank Transfer</option>
                      <option value="store_credit">Store Credit</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold uppercase text-[10px] text-neutral-600 mb-1">Refund Amount (৳)</label>
                    <input
                      type="number"
                      min="0"
                      value={refundAmount}
                      onChange={(e) => setRefundAmount(e.target.value)}
                      className="w-full px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold uppercase text-[10px] text-neutral-600 mb-1">Reason *</label>
                  <input
                    type="text"
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Size mismatch / Damaged item / Wrong product"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold uppercase text-[10px] text-neutral-600 mb-1">Internal Note</label>
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-neutral-100">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-bold cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || !lookedUpOrder}
                className="px-5 py-2 rounded-xl bg-black text-white text-xs font-bold uppercase tracking-wider disabled:opacity-40 cursor-pointer"
              >
                {creating ? 'Creating...' : 'Submit Return'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Detail Drawer */}
      {activeReturn && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-neutral-200 flex flex-col">
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between bg-neutral-50">
              <div>
                <h2 className="text-sm font-black font-mono text-black">{activeReturn.return_number}</h2>
                <p className="text-[11px] text-neutral-600">Order {activeReturn.order_number || activeReturn.order_id}</p>
              </div>
              <button onClick={() => setActiveReturn(null)} className="p-1.5 rounded-lg hover:bg-neutral-200 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {statusError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">{statusError}</div>
              )}

              {/* Order Summary */}
              <div className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-neutral-500">Customer:</span>
                  <strong className="text-black">{activeReturn.customer_name} ({activeReturn.customer_phone || '—'})</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">Order Total:</span>
                  <strong className="text-black">৳{Number(activeReturn.order_total || 0).toLocaleString()}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">Refund Target:</span>
                  <strong className="text-black uppercase">৳{Number(activeReturn.refund_amount || 0).toLocaleString()} via {activeReturn.refund_method || '—'}</strong>
                </div>
                {activeReturn.refund_ref && (
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Refund Ref:</span>
                    <strong className="font-mono text-emerald-800">{activeReturn.refund_ref}</strong>
                  </div>
                )}
              </div>

              {/* Items */}
              <div className="space-y-2">
                <h3 className="font-bold uppercase text-[10px] tracking-wider text-neutral-500">Return Items</h3>
                {(activeReturn.items || []).map((it, i) => (
                  <div key={i} className="p-3 rounded-xl border border-neutral-200 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-neutral-900">{it.name}</div>
                      {it.sku && <div className="font-mono text-[10px] text-neutral-500">SKU: {it.sku}</div>}
                    </div>
                    <div className="text-right font-bold">
                      {it.quantity} × ৳{Number(it.unit_price || 0).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>

              {/* Refund Ref + Workflow Actions */}
              <div className="p-4 rounded-2xl border border-neutral-200 space-y-3">
                <h3 className="font-bold uppercase text-[10px] tracking-wider text-neutral-500">Workflow Actions</h3>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-neutral-600 mb-1">
                    Refund Transaction Reference (Required for Refunded)
                  </label>
                  <input
                    type="text"
                    value={refundRefInput}
                    onChange={(e) => setRefundRefInput(e.target.value)}
                    placeholder="e.g. TRX-BKASH-998877"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl font-mono text-xs"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { s: 'approved', label: 'Approve' },
                    { s: 'rejected', label: 'Reject' },
                    { s: 'picked_up', label: 'Mark Picked Up' },
                    { s: 'received', label: 'Mark Received' },
                    { s: 'refunded', label: 'Mark Refunded' },
                  ].map((act) => (
                    <button
                      key={act.s}
                      disabled={updating || activeReturn.status === act.s}
                      onClick={() => handleStatusTransition(activeReturn, act.s)}
                      className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold uppercase cursor-pointer disabled:opacity-40 ${
                        act.s === 'rejected'
                          ? 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                          : act.s === 'refunded'
                            ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                            : 'bg-white text-black border-neutral-300 hover:border-black'
                      }`}
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Timeline */}
              <div className="space-y-2">
                <h3 className="font-bold uppercase text-[10px] tracking-wider text-neutral-500">Status Timeline</h3>
                <div className="space-y-2">
                  {(activeReturn.timeline || []).map((ev, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold uppercase text-[11px] text-black">{ev.status.replace('_', ' ')}</span>
                        {ev.note && <p className="text-neutral-600 text-[11px]">{ev.note}</p>}
                      </div>
                      <div className="text-right text-[10px] text-neutral-500">
                        <div>{ev.actor}</div>
                        <div>{ev.at ? new Date(ev.at).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }) : ''}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
