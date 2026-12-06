'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Star, MessageSquare, CheckCircle2, XCircle, Trash2,
  Reply, Search, RefreshCw, ChevronLeft, ChevronRight,
} from 'lucide-react';
import ModerationStatusBadge from './StatusBadge';

function StarRow({ rating, size = 'sm' }) {
  const sz = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((s) => (
        <Star
          key={s}
          className={`${sz} ${s <= rating ? 'fill-amber-400 text-amber-400' : 'text-gray-200 fill-gray-200'}`}
        />
      ))}
    </div>
  );
}

export default function ReviewsAdminPage() {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [replyModal, setReplyModal] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [saving, setSaving] = useState(false);
  const LIMIT = 15;

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ page, limit: LIMIT });
    if (filterStatus) params.set('status', filterStatus);
    const res = await fetch(`/api/admin/reviews?${params}`);
    const data = await res.json();
    setReviews(data.reviews || []);
    setTotal(data.total || 0);
    setLoading(false);
  }, [page, filterStatus]);

  useEffect(() => {
    load();
  }, [load]);

  const updateReview = async (id, updates) => {
    setSaving(true);
    await fetch(`/api/admin/reviews/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    setSaving(false);
    load();
  };

  const deleteReview = async (id) => {
    if (!confirm('এই review টি delete করবেন?')) return;
    await fetch(`/api/admin/reviews/${id}`, { method: 'DELETE' });
    load();
  };

  const handleReply = async () => {
    if (!replyText.trim()) return;
    await updateReview(replyModal.id, { admin_reply: replyText.trim() });
    setReplyModal(null);
    setReplyText('');
  };

  const filtered = reviews.filter(
    (r) =>
      !search ||
      r.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
      r.comment?.toLowerCase().includes(search.toLowerCase())
  );

  const totalPages = Math.ceil(total / LIMIT);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-8">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-neutral-400 mb-1">
            Review Moderation
          </p>
          <h1 className="text-2xl font-black uppercase tracking-wider text-black">Customer Reviews</h1>
          <p className="text-xs text-neutral-500 mt-1">Approve, reply to, or moderate customer product reviews</p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-2 px-4 py-2 border border-neutral-200 rounded-xl text-xs font-bold uppercase tracking-wider hover:border-black hover:bg-neutral-50 transition-colors w-fit"
        >
          <RefreshCw className="w-3.5 h-3.5 text-neutral-700" />
          Refresh
        </button>
      </div>

      {/* Content */}
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm p-6">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              className="w-full pl-9 pr-3 py-2 text-xs border border-neutral-200 rounded-xl focus:outline-none focus:border-black"
              placeholder="Search reviews..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="px-3 py-2 text-xs font-bold border border-neutral-200 rounded-xl focus:outline-none focus:border-black bg-white"
            value={filterStatus}
            onChange={(e) => {
              setFilterStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Status</option>
            <option value="approved">Approved</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-3 mb-5">
          {[
            { label: 'Total', val: total, cls: 'bg-neutral-50 border-neutral-200 text-black' },
            { label: 'Pending', val: reviews.filter((r) => r.status === 'pending').length, cls: 'bg-amber-50 border-amber-200 text-amber-900' },
            { label: 'Approved', val: reviews.filter((r) => r.status === 'approved').length, cls: 'bg-emerald-50 border-emerald-200 text-emerald-900' },
          ].map((s) => (
            <div key={s.label} className={`p-3.5 rounded-xl border ${s.cls}`}>
              <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">{s.label}</p>
              <p className="text-2xl font-black mt-0.5">{s.val}</p>
            </div>
          ))}
        </div>

        {/* List */}
        {loading ? (
          <div className="flex items-center justify-center py-16 text-gray-400">
            <RefreshCw className="w-5 h-5 animate-spin mr-2" /> Loading...
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <MessageSquare className="w-10 h-10 mx-auto mb-2 opacity-30" />
            <p>No reviews found</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((rev) => (
              <div key={rev.id} className="bg-white border border-gray-100 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className="font-semibold text-sm text-gray-800">{rev.customer_name}</span>
                      {rev.verified_purchase && (
                        <span className="flex items-center gap-1 text-[10px] text-green-600 bg-green-50 border border-green-200 px-1.5 py-0.5 rounded-full font-medium">
                          <CheckCircle2 className="w-2.5 h-2.5" /> Verified
                        </span>
                      )}
                      <ModerationStatusBadge status={rev.status} />
                      <StarRow rating={rev.rating} />
                    </div>
                    <p className="text-sm text-gray-700 mb-1 line-clamp-2">{rev.comment}</p>
                    {Array.isArray(rev.media) && rev.media.length > 0 && (
                      <div className="flex flex-wrap gap-2 my-2">
                        {rev.media.map((m, idx) => (
                          <a
                            key={idx}
                            href={m.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-14 h-14 rounded-lg overflow-hidden border border-gray-200 bg-gray-100 block"
                            title={m.type === 'video' ? 'Play uploaded review video' : 'View uploaded review photo'}
                          >
                            {m.type === 'video' ? (
                              <video src={m.url} muted playsInline preload="metadata" className="w-full h-full object-cover" />
                            ) : (
                              <img src={m.url} alt="Review attachment" className="w-full h-full object-cover" />
                            )}
                          </a>
                        ))}
                      </div>
                    )}
                    <p className="text-xs text-gray-400">
                      {new Date(rev.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                      {' · Product ID: '}
                      {rev.product_id?.slice(0, 8)}...
                    </p>
                    {rev.admin_reply && (
                      <div className="mt-2 p-2.5 bg-neutral-100 border border-neutral-200 rounded-lg">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-black mb-0.5">Admin Reply:</p>
                        <p className="text-xs text-neutral-700">{rev.admin_reply}</p>
                      </div>
                    )}
                  </div>
                  {/* Actions */}
                  <div className="flex gap-1.5 flex-shrink-0">
                    {rev.status !== 'approved' && (
                      <button
                        title="Approve"
                        onClick={() => updateReview(rev.id, { status: 'approved' })}
                        className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-600 rounded-lg transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                    )}
                    {rev.status !== 'rejected' && (
                      <button
                        title="Reject"
                        onClick={() => updateReview(rev.id, { status: 'rejected' })}
                        className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg transition-colors"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      title="Reply"
                      onClick={() => {
                        setReplyModal(rev);
                        setReplyText(rev.admin_reply || '');
                      }}
                      className="p-1.5 bg-neutral-100 hover:bg-black hover:text-white text-black rounded-lg transition-colors"
                    >
                      <Reply className="w-4 h-4" />
                    </button>
                    <button
                      title="Delete"
                      onClick={() => deleteReview(rev.id)}
                      className="p-1.5 bg-red-50 hover:bg-red-100 text-red-500 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-100">
            <p className="text-xs text-gray-500">
              Page {page} of {totalPages}
            </p>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="p-1.5 border border-gray-200 rounded-lg disabled:opacity-40 hover:bg-gray-50"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="p-1.5 border border-gray-200 rounded-lg disabled:opacity-40 hover:bg-gray-50"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Reply Modal */}
        {replyModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-md mx-4">
              <h3 className="font-bold text-gray-800 mb-1">Reply to Review</h3>
              <p className="text-xs text-gray-500 mb-3">by {replyModal.customer_name}</p>
              <div className="bg-gray-50 rounded-lg p-3 mb-3 text-sm text-gray-700 italic">
                &ldquo;{replyModal.comment}&rdquo;
              </div>
              <textarea
                rows={4}
                className="w-full border border-neutral-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-black"
                placeholder="Type your reply..."
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
              />
              <div className="flex gap-2 mt-3">
                <button
                  onClick={() => {
                    setReplyModal(null);
                    setReplyText('');
                  }}
                  className="flex-1 py-2 border border-neutral-200 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleReply}
                  disabled={saving || !replyText.trim()}
                  className="flex-1 py-2 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Reply'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
