'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Papa from 'papaparse';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Mail,
  Plus,
  Search,
  UserCheck,
  UserMinus,
  Users,
  X,
  XCircle,
} from 'lucide-react';

function sanitizeFormulaCell(val) {
  const s = val === null || val === undefined ? '' : String(val);
  return /^[=+\-@\t\r]/.test(s.trimStart()) ? `'${s}` : s;
}

export default function SubscribersPage() {
  const [subscribers, setSubscribers] = useState([]);
  const [summary, setSummary] = useState({ total: 0, active: 0, unsubscribed: 0, newLast30Days: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [banner, setBanner] = useState(null);

  const [statusFilter, setStatusFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchSubscribers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ status: statusFilter, sort, page: String(page), limit: '25' });
      if (query) qs.set('q', query);
      const res = await fetch(`/api/admin/subscribers?${qs.toString()}`, { credentials: 'include' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Failed to load subscribers (HTTP ${res.status})`);
      }
      setSubscribers(data.subscribers || []);
      setSummary(data.summary || { total: 0, active: 0, unsubscribed: 0, newLast30Days: 0 });
      setPagination(data.pagination || { page: 1, limit: 25, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err?.message || 'Unable to load subscribers');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, sort, query, page]);

  useEffect(() => {
    fetchSubscribers();
  }, [fetchSubscribers]);

  const notify = (type, text) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4000);
  };

  const handleAddSubscriber = async (e) => {
    e.preventDefault();
    setAdding(true);
    setAddError(null);
    try {
      const res = await fetch('/api/admin/subscribers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: newEmail, source: 'manual' }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Failed to add subscriber');
      setAddModalOpen(false);
      setNewEmail('');
      notify('success', `Added ${data.subscriber.email}.`);
      fetchSubscribers();
    } catch (err) {
      setAddError(err?.message || 'Could not add subscriber');
    } finally {
      setAdding(false);
    }
  };

  const handleToggleSubscription = async (sub) => {
    const nextVal = !sub.is_subscribed;
    try {
      const res = await fetch('/api/admin/subscribers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ id: sub.id, is_subscribed: nextVal }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Update failed');
      notify('success', `${data.subscriber.email} marked as ${nextVal ? 'Subscribed' : 'Unsubscribed'}.`);
      fetchSubscribers();
    } catch (err) {
      notify('error', err?.message || 'Action failed');
    }
  };

  const handleExportCsv = async () => {
    try {
      const qs = new URLSearchParams({ status: statusFilter, sort, page: '1', limit: '200' });
      if (query) qs.set('q', query);
      const res = await fetch(`/api/admin/subscribers?${qs.toString()}`, { credentials: 'include' });
      const data = await res.json().catch(() => null);
      const rows = (data?.subscribers || subscribers).map((s) => ({
        email: sanitizeFormulaCell(s.email),
        status: s.is_subscribed ? 'Active' : 'Unsubscribed',
        source: sanitizeFormulaCell(s.source),
        subscribed_at: s.subscribed_at || '',
        unsubscribed_at: s.unsubscribed_at || '',
      }));

      const csv = Papa.unparse(rows);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vestro-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      notify('error', 'Failed to export subscribers CSV');
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-10">
      {/* Header */}
      <div className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-neutral-400 mb-1">Customers</p>
          <h1 className="text-2xl font-black uppercase tracking-wider text-black">Subscribers</h1>
          <p className="text-xs text-neutral-500 mt-1">Manage newsletter subscribers, manual additions, and CSV exports.</p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white hover:bg-neutral-50 text-black border border-neutral-300 hover:border-black rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            onClick={() => { setAddError(null); setNewEmail(''); setAddModalOpen(true); }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Subscriber
          </button>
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
            <Users className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block">Total</span>
            <span className="text-lg font-black text-black">{summary.total}</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block">Active</span>
            <span className="text-lg font-black text-black">{summary.active}</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-neutral-100 text-neutral-700 border border-neutral-200 flex items-center justify-center shrink-0">
            <UserMinus className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block">Unsubscribed</span>
            <span className="text-lg font-black text-black">{summary.unsubscribed}</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-800 border border-sky-200 flex items-center justify-center shrink-0">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block">New (30 Days)</span>
            <span className="text-lg font-black text-black">{summary.newLast30Days}</span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by email..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs focus:outline-none focus:border-black"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all', label: 'All' },
            { id: 'active', label: 'Active' },
            { id: 'unsubscribed', label: 'Unsubscribed' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => { setStatusFilter(t.id); setPage(1); }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer ${
                statusFilter === t.id ? 'bg-black text-white' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
              }`}
            >
              {t.label}
            </button>
          ))}
          <select
            value={sort}
            onChange={(e) => { setSort(e.target.value); setPage(1); }}
            className="px-3 py-1.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-black"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
          </select>
        </div>
      </div>

      {/* Table */}
      {error ? (
        <div className="bg-white rounded-2xl p-8 border border-rose-200 text-center space-y-3">
          <p className="text-xs font-bold text-rose-800">{error}</p>
          <button onClick={fetchSubscribers} className="px-4 py-2 bg-black text-white rounded-xl text-xs font-bold uppercase">
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="bg-white rounded-2xl p-12 border border-neutral-200 text-center">
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-black mb-2" />
          <p className="text-xs text-neutral-500 font-semibold">Loading subscribers...</p>
        </div>
      ) : subscribers.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 border border-neutral-200 text-center space-y-2">
          <Mail className="w-8 h-8 text-neutral-400 mx-auto" />
          <p className="text-sm font-bold text-neutral-900">No subscribers found</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 text-neutral-500 font-bold uppercase tracking-wider text-[10px] border-b border-neutral-200">
                <tr>
                  <th className="px-5 py-3.5">Email</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Source</th>
                  <th className="px-4 py-3.5">Subscribed At</th>
                  <th className="px-4 py-3.5">Unsubscribed At</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-medium">
                {subscribers.map((sub) => (
                  <tr key={sub.id} className="hover:bg-neutral-50 transition-colors">
                    <td className="px-5 py-3.5 font-bold text-neutral-900">{sub.email}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                          sub.is_subscribed
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-neutral-100 text-neutral-600 border-neutral-300'
                        }`}
                      >
                        {sub.is_subscribed ? 'Active' : 'Unsubscribed'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-neutral-600">{sub.source}</td>
                    <td className="px-4 py-3.5 text-neutral-700">
                      {sub.subscribed_at ? new Date(sub.subscribed_at).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }) : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-neutral-500">
                      {sub.unsubscribed_at ? new Date(sub.unsubscribed_at).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }) : '—'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => handleToggleSubscription(sub)}
                        className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold uppercase tracking-wider cursor-pointer ${
                          sub.is_subscribed
                            ? 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                        }`}
                      >
                        {sub.is_subscribed ? 'Unsubscribe' : 'Resubscribe'}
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

      {/* Add Subscriber Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleAddSubscriber} className="bg-white rounded-2xl border border-neutral-200 shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase tracking-wider text-black">Add Subscriber</h2>
              <button type="button" onClick={() => setAddModalOpen(false)} className="p-1.5 rounded-lg hover:bg-neutral-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {addError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">{addError}</div>
            )}
            <div>
              <label className="block font-bold uppercase text-[10px] text-neutral-600 mb-1">Email Address *</label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="customer@example.com"
                className="w-full px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl text-xs focus:outline-none focus:border-black"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAddModalOpen(false)} className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-bold cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={adding} className="px-5 py-2 rounded-xl bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider disabled:opacity-50 cursor-pointer">
                {adding ? 'Adding...' : 'Add Subscriber'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
