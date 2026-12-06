'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  MessageSquare, XCircle, Trash2, Reply, Search, RefreshCw,
  ChevronLeft, ChevronRight, AlertCircle,
} from 'lucide-react';
import ModerationStatusBadge from '../reviews/StatusBadge';

export default function QnaAdminPage() {
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState({ total: 0, pending: 0, answered: 0 });
  const [answerModal, setAnswerModal] = useState(null);
  const [answerText, setAnswerText] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const LIMIT = 15;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: LIMIT });
      if (filterStatus) params.set('status', filterStatus);
      const res = await fetch(`/api/admin/questions?${params}`, { cache: 'no-store' });
      const data = await res.json();
      setQuestions(data.questions || []);
      setTotal(data.total || 0);
      if (data.stats) setStats(data.stats);
    } finally {
      setLoading(false);
    }
  }, [page, filterStatus]);

  useEffect(() => {
    load();
  }, [load]);

  const updateQuestion = async (id, updates) => {
    setSaving(true);
    setSaveError('');
    try {
      const res = await fetch(`/api/admin/questions/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveError(data.error || 'Failed to save answer');
        return false;
      }
      await load();
      return true;
    } catch (err) {
      setSaveError(err.message || 'Network error saving answer');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const deleteQuestion = async (id) => {
    if (!confirm('এই question টি delete করবেন?')) return;
    await fetch(`/api/admin/questions/${id}`, { method: 'DELETE' });
    load();
  };

  const handleAnswer = async () => {
    if (!answerText.trim() || !answerModal?.id) return;
    const ok = await updateQuestion(answerModal.id, {
      answer: answerText.trim(),
      answerer: 'Vestro Wear House',
      answered_by: 'admin',
    });
    if (ok) {
      setAnswerModal(null);
      setAnswerText('');
    }
  };

  const filtered = questions.filter(
    (q) =>
      !search ||
      q.question?.toLowerCase().includes(search.toLowerCase()) ||
      q.asker_name?.toLowerCase().includes(search.toLowerCase())
  );

  const totalPages = Math.ceil(total / LIMIT);
  const pendingCount = stats.pending ?? questions.filter((q) => q.status === 'pending').length;
  const answeredCount = stats.answered ?? questions.filter((q) => q.status === 'answered').length;
  const totalCount = stats.total || total;

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-8">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-neutral-400 mb-1">
            Customer Inquiries
          </p>
          <h1 className="text-2xl font-black uppercase tracking-wider text-black">Product Q&amp;A</h1>
          <p className="text-xs text-neutral-500 mt-1">Answer and manage customer questions on product pages</p>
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
              placeholder="Search questions..."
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
            <option value="pending">Pending</option>
            <option value="answered">Answered</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-3 mb-5">
          {[
            { label: 'Total', val: totalCount, cls: 'bg-neutral-50 border-neutral-200 text-black' },
            { label: 'Unanswered', val: pendingCount, cls: 'bg-amber-50 border-amber-200 text-amber-900' },
            { label: 'Answered', val: answeredCount, cls: 'bg-emerald-50 border-emerald-200 text-emerald-900' },
          ].map((s) => (
            <div key={s.label} className={`p-3.5 rounded-xl border ${s.cls}`}>
              <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">{s.label}</p>
              <p className="text-2xl font-black mt-0.5">{s.val}</p>
            </div>
          ))}
        </div>

        {pendingCount > 0 && (
          <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2 text-sm text-amber-700">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>
              <strong>{pendingCount}</strong> টি প্রশ্নের উত্তর এখনো দেওয়া হয়নি।
            </span>
          </div>
        )}

        {/* List */}
        {loading ? (
          <div className="flex items-center justify-center py-16 text-gray-400">
            <RefreshCw className="w-5 h-5 animate-spin mr-2" /> Loading...
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <MessageSquare className="w-10 h-10 mx-auto mb-2 opacity-30" />
            <p>No questions found</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((q) => (
              <div
                key={q.id}
                className={`bg-white border rounded-xl p-4 shadow-sm transition-shadow hover:shadow-md ${
                  q.status === 'pending' ? 'border-amber-200' : 'border-gray-100'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className="font-semibold text-sm text-gray-800">{q.asker_name}</span>
                      <ModerationStatusBadge status={q.status} />
                    </div>
                    <p className="text-sm text-gray-800 font-medium mb-1">Q: {q.question}</p>
                    <p className="text-xs text-gray-400 mb-2">
                      {q.created_at
                        ? new Date(q.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                        : 'Recent'}
                      {' · Product: '}
                      {q.product_slug || (q.product_id ? `${q.product_id.slice(0, 8)}...` : 'N/A')}
                    </p>

                    {q.answer ? (
                      <div className="p-2.5 bg-green-50 border border-green-100 rounded-lg">
                        <p className="text-xs font-semibold text-green-700 mb-0.5">
                          A: {q.answerer} {q.answered_by === 'vendor' ? '(Vendor)' : '(Admin)'}
                        </p>
                        <p className="text-xs text-green-800">{q.answer}</p>
                      </div>
                    ) : (
                      <p className="text-xs text-amber-600 italic">— No answer yet</p>
                    )}
                  </div>
                  {/* Actions */}
                  <div className="flex gap-1.5 flex-shrink-0">
                    <button
                      title="Answer"
                      onClick={() => {
                        setAnswerModal(q);
                        setAnswerText(q.answer || '');
                      }}
                      className="p-1.5 bg-green-50 hover:bg-green-100 text-green-600 rounded-lg transition-colors"
                    >
                      <Reply className="w-4 h-4" />
                    </button>
                    {q.status !== 'rejected' && (
                      <button
                        title="Reject"
                        onClick={() => updateQuestion(q.id, { status: 'rejected' })}
                        className="p-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg transition-colors"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      title="Delete"
                      onClick={() => deleteQuestion(q.id)}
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

        {/* Answer Modal */}
        {answerModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-md mx-4">
              <h3 className="font-bold text-gray-800 mb-1">Answer Question</h3>
              <p className="text-xs text-gray-500 mb-3">by {answerModal.asker_name}</p>
              <div className="bg-gray-50 rounded-lg p-3 mb-3 text-sm text-gray-700 font-medium">
                Q: {answerModal.question}
              </div>
              {saveError && (
                <div className="mb-3 p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs">
                  {saveError}
                </div>
              )}
              <textarea
                rows={4}
                className="w-full border border-neutral-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-black"
                placeholder="Type your answer..."
                value={answerText}
                onChange={(e) => setAnswerText(e.target.value)}
              />
              <div className="flex gap-2 mt-3">
                <button
                  onClick={() => {
                    setAnswerModal(null);
                    setAnswerText('');
                  }}
                  className="flex-1 py-2 border border-neutral-200 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAnswer}
                  disabled={saving || !answerText.trim()}
                  className="flex-1 py-2 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Submit Answer'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
