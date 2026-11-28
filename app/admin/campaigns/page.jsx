'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Loader2,
  Mail,
  Megaphone,
  MessageSquare,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'paused', label: 'Paused' },
  { id: 'draft', label: 'Draft' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'completed', label: 'Completed' },
];

const STATUS_STYLES = {
  active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  paused: 'bg-amber-50 text-amber-800 border-amber-200',
  draft: 'bg-neutral-100 text-neutral-700 border-neutral-200',
  scheduled: 'bg-sky-50 text-sky-800 border-sky-200',
  completed: 'bg-violet-50 text-violet-800 border-violet-200',
};

const CHANNEL_BADGES = {
  email: 'bg-blue-50 text-blue-700 border-blue-200',
  sms: 'bg-purple-50 text-purple-700 border-purple-200',
  both: 'bg-neutral-900 text-white border-neutral-900',
};

const EMPTY_FORM = {
  id: null,
  name: '',
  channel: 'email',
  audience_type: 'subscribers',
  status: 'draft',
  subject: '',
  message: '',
  budget: '0',
  scheduled_at: '',
};

function computeAudienceEstimate(audienceType, channel, audience) {
  const emailCount = Number(audience?.emailSubscribersCount || 0);
  const smsCount = Number(audience?.smsUsersCount || 0);

  if (audienceType === 'subscribers') return emailCount;
  if (audienceType === 'registered_users') return smsCount;
  if (channel === 'email') return emailCount;
  if (channel === 'sms') return smsCount;
  return emailCount + smsCount;
}

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState([]);
  const [summary, setSummary] = useState({
    all: 0,
    draft: 0,
    active: 0,
    paused: 0,
    scheduled: 0,
    completed: 0,
    totalBudget: 0,
  });
  const [audience, setAudience] = useState({
    emailSubscribersCount: 0,
    smsUsersCount: 0,
    smsCountError: false,
  });
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [banner, setBanner] = useState(null);

  const [statusTab, setStatusTab] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const notify = (type, text) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4000);
  };

  const fetchCampaigns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        status: statusTab,
        channel: channelFilter,
        q: query,
        page: String(page),
        limit: '20',
      });
      const res = await fetch(`/api/admin/campaigns?${qs.toString()}`, { credentials: 'include' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Failed to load campaigns (HTTP ${res.status})`);
      }
      setCampaigns(data.campaigns || []);
      setSummary(data.summary || { all: 0, draft: 0, active: 0, paused: 0, scheduled: 0, completed: 0, totalBudget: 0 });
      setAudience(data.audience || { emailSubscribersCount: 0, smsUsersCount: 0, smsCountError: false });
      setPagination(data.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err?.message || 'Unable to load campaigns');
    } finally {
      setLoading(false);
    }
  }, [statusTab, channelFilter, query, page]);

  useEffect(() => {
    fetchCampaigns();
  }, [fetchCampaigns]);

  const modalEstimate = useMemo(
    () => computeAudienceEstimate(form.audience_type, form.channel, audience),
    [form.audience_type, form.channel, audience]
  );

  const openCreateModal = () => {
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (c) => {
    setForm({
      id: c.id,
      name: c.name || '',
      channel: c.channel || 'email',
      audience_type: c.audience_type || 'subscribers',
      status: c.status || 'draft',
      subject: c.subject || '',
      message: c.message || '',
      budget: String(c.budget ?? 0),
      scheduled_at: c.scheduled_at ? c.scheduled_at.slice(0, 16) : '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleChannelChange = (nextChannel) => {
    const defaultAudience =
      nextChannel === 'sms' ? 'registered_users' : nextChannel === 'both' ? 'all' : 'subscribers';
    setForm((prev) => ({
      ...prev,
      channel: nextChannel,
      audience_type: defaultAudience,
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError('Campaign name is required.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const isEdit = Boolean(form.id);
      const res = await fetch('/api/admin/campaigns', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...(isEdit ? { id: form.id } : {}),
          name: form.name.trim(),
          channel: form.channel,
          audience_type: form.audience_type,
          status: form.status,
          subject: form.subject.trim(),
          message: form.message.trim(),
          budget: Number(form.budget || 0),
          scheduled_at: form.scheduled_at || null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Failed to save campaign');

      setModalOpen(false);
      notify('success', isEdit ? `Updated "${data.campaign.name}"` : `Created "${data.campaign.name}"`);
      fetchCampaigns();
    } catch (err) {
      setFormError(err?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePause = async (c) => {
    setBusyId(c.id);
    try {
      const res = await fetch('/api/admin/campaigns', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ id: c.id, action: 'toggle_pause' }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Status update failed');
      notify('success', `Campaign "${data.campaign.name}" is now ${data.campaign.status}.`);
      fetchCampaigns();
    } catch (err) {
      notify('error', err?.message || 'Failed to toggle status');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (c) => {
    if (!window.confirm(`Delete campaign "${c.name}"? This cannot be undone.`)) return;
    setBusyId(c.id);
    try {
      const res = await fetch(`/api/admin/campaigns?id=${encodeURIComponent(c.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Delete failed');
      notify('success', `Deleted campaign "${c.name}".`);
      fetchCampaigns();
    } catch (err) {
      notify('error', err?.message || 'Failed to delete campaign');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-8">
      {/* Header */}
      <div className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-neutral-400 mb-1">
            Marketing Automation
          </p>
          <h1 className="text-2xl font-black uppercase tracking-wider text-black flex items-center gap-2.5">
            <Megaphone className="w-6 h-6" />
            Marketing Campaigns
          </h1>
          <p className="text-xs text-neutral-500 mt-1">
            Create email and SMS campaigns, preview live audience reach, and pause or resume schedules.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Campaign
        </button>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`p-4 rounded-2xl flex items-center justify-between text-xs font-bold border ${
            banner.type === 'success'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Audience & Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-neutral-200 shadow-sm">
          <div className="flex items-center justify-between text-neutral-400 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total Campaigns</span>
            <Megaphone className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-black">{summary.all || 0}</p>
          <p className="text-xs text-neutral-500 mt-1">
            {summary.active || 0} active · {summary.paused || 0} paused
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-neutral-200 shadow-sm">
          <div className="flex items-center justify-between text-neutral-400 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider">Email Audience Preview</span>
            <Mail className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-black text-black">
            {(audience.emailSubscribersCount || 0).toLocaleString()}
          </p>
          <p className="text-xs text-neutral-500 mt-1">Active newsletter subscribers</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-neutral-200 shadow-sm">
          <div className="flex items-center justify-between text-neutral-400 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider">SMS Audience Preview</span>
            <MessageSquare className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-2xl font-black text-black">
            {audience.smsCountError ? '—' : (audience.smsUsersCount || 0).toLocaleString()}
          </p>
          <p className="text-xs text-neutral-500 mt-1">
            {audience.smsCountError ? 'Supabase users temporarily unreachable' : 'Registered store users'}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-neutral-200 shadow-sm">
          <div className="flex items-center justify-between text-neutral-400 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider">Planned Budget</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-black">
            ৳{Number(summary.totalBudget || 0).toLocaleString()}
          </p>
          <p className="text-xs text-neutral-500 mt-1">Across all stored campaigns</p>
        </div>
      </div>

      {/* Filters & Tabs */}
      <div className="bg-white rounded-2xl p-4 border border-neutral-200 shadow-sm space-y-4">
        <div className="flex flex-wrap gap-2">
          {STATUS_TABS.map((t) => {
            const count = summary[t.id] ?? 0;
            const active = statusTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setStatusTab(t.id);
                  setPage(1);
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors border ${
                  active
                    ? 'bg-black text-white border-black'
                    : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                }`}
              >
                {t.label} <span className="opacity-75">({count})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(searchInput);
              setPage(1);
            }}
            className="flex-1 flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search campaign name, subject, or message..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-neutral-200 rounded-xl focus:outline-none focus:border-black"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-black text-white text-xs font-bold rounded-xl hover:bg-neutral-800"
            >
              Search
            </button>
          </form>

          <select
            value={channelFilter}
            onChange={(e) => {
              setChannelFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs font-semibold border border-neutral-200 rounded-xl bg-white focus:outline-none focus:border-black"
          >
            <option value="all">All Channels</option>
            <option value="email">Email Only</option>
            <option value="sms">SMS Only</option>
            <option value="both">Email + SMS</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 flex items-center justify-center gap-2 text-xs font-bold text-neutral-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading campaigns...
          </div>
        ) : error ? (
          <div className="p-8 text-center text-xs font-bold text-rose-600">{error}</div>
        ) : campaigns.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Megaphone className="w-8 h-8 text-neutral-300 mx-auto" />
            <p className="text-sm font-bold text-neutral-700">No campaigns found</p>
            <p className="text-xs text-neutral-500">
              Create your first campaign to stage audiences and copy for upcoming launches.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  <th className="py-3 px-4">Campaign</th>
                  <th className="py-3 px-4">Channel</th>
                  <th className="py-3 px-4">Audience Reach</th>
                  <th className="py-3 px-4">Budget</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {campaigns.map((c) => {
                  const estReach = computeAudienceEstimate(c.audience_type, c.channel, audience);
                  const isBusy = busyId === c.id;
                  return (
                    <tr key={c.id} className="hover:bg-neutral-50/70 transition-colors">
                      <td className="py-3.5 px-4 max-w-xs">
                        <p className="font-bold text-black truncate">{c.name}</p>
                        <p className="text-[11px] text-neutral-500 truncate mt-0.5">
                          {c.subject || c.message || 'No subject or preview text'}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase border ${
                            CHANNEL_BADGES[c.channel] || CHANNEL_BADGES.email
                          }`}
                        >
                          {c.channel}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-black">{estReach.toLocaleString()} recipients</p>
                        <p className="text-[11px] text-neutral-500 capitalize">
                          {(c.audience_type || 'subscribers').replace('_', ' ')}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-neutral-800">
                        ৳{Number(c.budget || 0).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase border ${
                            STATUS_STYLES[c.status] || STATUS_STYLES.draft
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Disabled Send button with explicit tooltip */}
                          <span
                            title="Sending will be enabled later"
                            className="inline-block cursor-not-allowed"
                          >
                            <button
                              type="button"
                              disabled
                              aria-label="Sending will be enabled later"
                              title="Sending will be enabled later"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-neutral-100 text-neutral-400 text-[11px] font-bold opacity-75 pointer-events-none"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Send
                            </button>
                          </span>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleTogglePause(c)}
                            title={c.status === 'active' ? 'Pause campaign' : 'Resume / Activate campaign'}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:border-black text-neutral-700 text-[11px] font-bold disabled:opacity-50"
                          >
                            {c.status === 'active' ? (
                              <>
                                <Pause className="w-3.5 h-3.5" />
                                Pause
                              </>
                            ) : (
                              <>
                                <Play className="w-3.5 h-3.5" />
                                Resume
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openEditModal(c)}
                            title="Edit campaign"
                            className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:border-black text-neutral-700 disabled:opacity-50"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(c)}
                            title="Delete campaign"
                            className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:border-rose-500 hover:text-rose-600 text-neutral-600 disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="px-4 py-3 border-t border-neutral-200 flex items-center justify-between text-xs">
            <span className="text-neutral-500">
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={pagination.page <= 1}
                className="p-1.5 rounded-lg border border-neutral-200 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                disabled={pagination.page >= pagination.totalPages}
                className="p-1.5 rounded-lg border border-neutral-200 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-neutral-200 sticky top-0 bg-white">
              <h2 className="text-sm font-black uppercase tracking-wider text-black">
                {form.id ? 'Edit Campaign' : 'Create Marketing Campaign'}
              </h2>
              <button onClick={() => setModalOpen(false)} className="text-neutral-400 hover:text-black">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 text-xs">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">
                  {formError}
                </div>
              )}

              <div>
                <label className="block font-bold text-neutral-700 mb-1">Campaign Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g., Winter Eid Flash Drop"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl focus:outline-none focus:border-black"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-neutral-700 mb-1">Channel</label>
                  <select
                    value={form.channel}
                    onChange={(e) => handleChannelChange(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-white focus:outline-none focus:border-black"
                  >
                    <option value="email">Email</option>
                    <option value="sms">SMS</option>
                    <option value="both">Email + SMS</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-neutral-700 mb-1">Target Audience</label>
                  <select
                    value={form.audience_type}
                    onChange={(e) => setForm((f) => ({ ...f, audience_type: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-white focus:outline-none focus:border-black"
                  >
                    <option value="subscribers">Newsletter Subscribers (Email)</option>
                    <option value="registered_users">Registered Users (SMS)</option>
                    <option value="all">Combined Audience</option>
                  </select>
                </div>
              </div>

              {/* Live Audience Preview Box */}
              <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                    Estimated Audience Size
                  </p>
                  <p className="text-[11px] text-neutral-500 mt-0.5">
                    Subscribers: {(audience.emailSubscribersCount || 0).toLocaleString()} · Users:{' '}
                    {audience.smsCountError ? 'Unavailable' : (audience.smsUsersCount || 0).toLocaleString()}
                  </p>
                </div>
                <span className="text-lg font-black text-black">
                  {modalEstimate.toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-neutral-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-white focus:outline-none focus:border-black"
                  >
                    <option value="draft">Draft</option>
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-neutral-700 mb-1">Budget (BDT)</label>
                  <input
                    type="number"
                    min="0"
                    value={form.budget}
                    onChange={(e) => setForm((f) => ({ ...f, budget: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl focus:outline-none focus:border-black"
                  />
                </div>

                <div>
                  <label className="block font-bold text-neutral-700 mb-1">Scheduled At</label>
                  <input
                    type="datetime-local"
                    value={form.scheduled_at}
                    onChange={(e) => setForm((f) => ({ ...f, scheduled_at: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl focus:outline-none focus:border-black"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-neutral-700 mb-1">Subject / Headline</label>
                <input
                  type="text"
                  value={form.subject}
                  onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                  placeholder="Optional email subject or campaign tagline"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl focus:outline-none focus:border-black"
                />
              </div>

              <div>
                <label className="block font-bold text-neutral-700 mb-1">Campaign Message</label>
                <textarea
                  rows={4}
                  value={form.message}
                  onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                  placeholder="Write your promotional copy here..."
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl focus:outline-none focus:border-black resize-y"
                />
              </div>

              <div className="pt-2 flex items-center justify-between gap-3 border-t border-neutral-100">
                <span
                  title="Sending will be enabled later"
                  className="text-[11px] font-semibold text-neutral-500 flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  Sending will be enabled later
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-neutral-200 font-bold text-neutral-700 hover:bg-neutral-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 text-white font-bold disabled:opacity-50"
                  >
                    {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {form.id ? 'Save Changes' : 'Create Campaign'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
