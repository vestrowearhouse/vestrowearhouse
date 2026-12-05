'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Send,
  RefreshCw,
  Loader2,
  Headset,
  MessageSquare,
  Search,
  CheckCircle,
  Ticket,
  Trash2,
  Mail,
  Package,
} from 'lucide-react';

const TICKET_STATUS_BADGE = {
  open: 'bg-black text-white border-black',
  in_progress: 'bg-amber-50 text-amber-800 border-amber-200',
  resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  closed: 'bg-neutral-100 text-neutral-600 border-neutral-200',
};

const CATEGORY_LABELS = {
  order: 'Order Issue',
  sizing: 'Sizing & Fit',
  return: 'Return / Exchange',
  payment: 'Payment / bKash',
  delivery: 'Delivery Status',
  other: 'Other',
};

export default function AdminSupportDashboard() {
  const [filterTab, setFilterTab] = useState('tickets'); // 'tickets' | 'human' | 'all'
  const [searchQuery, setSearchQuery] = useState('');

  // Support Tickets State (MongoDB support_tickets)
  const [tickets, setTickets] = useState([]);
  const [ticketCounts, setTicketCounts] = useState({ total: 0, open: 0, in_progress: 0, resolved: 0, closed: 0 });
  const [ticketStatusFilter, setTicketStatusFilter] = useState('all');
  const [selectedTicketId, setSelectedTicketId] = useState(null);
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [ticketReplyInput, setTicketReplyInput] = useState('');
  const [updatingTicket, setUpdatingTicket] = useState(false);

  // Live Chat Sessions State
  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [replyInput, setReplyInput] = useState('');
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);

  const messagesEndRef = useRef(null);
  const ticketEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  // Fetch Support Tickets from MongoDB
  const fetchTickets = useCallback(async (silent = false) => {
    if (!silent) setLoadingTickets(true);
    try {
      const res = await fetch(`/api/admin/support?t=${Date.now()}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        const nextList = Array.isArray(data.tickets) ? data.tickets : [];
        setTickets(nextList);
        if (data.counts) setTicketCounts(data.counts);
      }
    } catch (err) {
      console.error('Failed to load support tickets:', err);
    } finally {
      if (!silent) setLoadingTickets(false);
    }
  }, []);

  // Fetch Live Chat Sessions
  const fetchSessions = useCallback(async (silent = false) => {
    if (!silent) setLoadingSessions(true);
    try {
      const res = await fetch('/api/admin/chat/sessions', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        setSessions(data.sessions || []);
      }
    } catch (err) {
      console.error('Failed to load sessions:', err);
    } finally {
      if (!silent) setLoadingSessions(false);
    }
  }, []);

  // Fetch Messages for Selected Chat Session
  const fetchMessages = useCallback(async (sessionId, silent = false) => {
    if (!sessionId) return;
    if (!silent) setLoadingMessages(true);
    try {
      const res = await fetch(`/api/chat/session?sessionId=${sessionId}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        setMessages(data.messages || []);
      }
    } catch (err) {
      console.error('Failed to load messages:', err);
    } finally {
      if (!silent) setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    fetchTickets();
    fetchSessions();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchTickets(true);
      fetchSessions(true);
    }, 8000);
    return () => clearInterval(interval);
  }, [fetchTickets, fetchSessions]);

  useEffect(() => {
    if (!selectedSessionId || filterTab === 'tickets') return;
    const currentSession = sessions.find((s) => s.id === selectedSessionId);
    if (!currentSession) return;

    fetchMessages(currentSession.session_token);
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchMessages(currentSession.session_token, true);
    }, 5000);

    return () => clearInterval(interval);
  }, [selectedSessionId, filterTab, sessions, fetchMessages]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Ticket Actions (Admin Reply / Status Update / Delete)
  const handleTicketUpdate = async ({ status, reply }) => {
    if (!selectedTicketId || updatingTicket) return;
    setUpdatingTicket(true);
    try {
      const res = await fetch('/api/admin/support', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ticketId: selectedTicketId,
          ...(status ? { status } : {}),
          ...(reply ? { reply } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ticket) {
        setTickets((prev) => prev.map((t) => (t.id === data.ticket.id ? data.ticket : t)));
        if (reply) setTicketReplyInput('');
        fetchTickets(true);
        setTimeout(() => ticketEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
      } else {
        alert(data.error || 'Could not update ticket.');
      }
    } catch (err) {
      console.error('Ticket update failed:', err);
      alert('Failed to update support ticket.');
    } finally {
      setUpdatingTicket(false);
    }
  };

  const handleDeleteTicket = async (id) => {
    if (!id || !confirm('Permanently delete this support ticket?')) return;
    try {
      const res = await fetch(`/api/admin/support?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (res.ok) {
        if (selectedTicketId === id) setSelectedTicketId(null);
        fetchTickets();
      }
    } catch (err) {
      console.error('Delete ticket error:', err);
    }
  };

  // Send Live Chat Reply
  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!replyInput.trim() || sending || !selectedSessionId) return;

    setSending(true);
    const content = replyInput.trim();
    setReplyInput('');

    try {
      const res = await fetch('/api/admin/chat/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          sessionId: selectedSessionId,
          content,
        }),
      });

      if (res.ok) {
        setMessages((prev) => [
          ...prev,
          { role: 'admin', content, created_at: new Date().toISOString() },
        ]);
        fetchSessions(true);
      }
    } catch (err) {
      console.error('Failed to send reply:', err);
    } finally {
      setSending(false);
    }
  };

  const handleResolveSession = async (sessionToken, sessionId) => {
    try {
      await fetch('/api/chat/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          sessionId: sessionToken,
          action: 'resolve',
        }),
      });
      fetchSessions();
      if (selectedSessionId === sessionId) {
        setSelectedSessionId(null);
        setMessages([]);
      }
    } catch (err) {
      console.error('Failed to resolve session:', err);
    }
  };

  const filteredTickets = tickets.filter((t) => {
    if (ticketStatusFilter !== 'all' && t.status !== ticketStatusFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      t.ticketNumber?.toLowerCase().includes(q) ||
      t.subject?.toLowerCase().includes(q) ||
      t.userName?.toLowerCase().includes(q) ||
      t.userEmail?.toLowerCase().includes(q) ||
      t.orderNumber?.toLowerCase().includes(q) ||
      t.message?.toLowerCase().includes(q)
    );
  });

  const filteredSessions = sessions.filter((sess) => {
    const matchesSearch =
      !searchQuery.trim() ||
      sess.session_token?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      sess.user?.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      sess.user?.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      sess.lastMessage?.content?.toLowerCase().includes(searchQuery.toLowerCase());

    if (filterTab === 'human') {
      return matchesSearch && sess.status === 'human';
    }
    return matchesSearch;
  });

  const selectedTicket = tickets.find((t) => t.id === selectedTicketId) || null;
  const selectedSession = sessions.find((s) => s.id === selectedSessionId) || null;

  return (
    <div className="flex flex-col md:flex-row min-h-[calc(100vh-140px)] md:h-[calc(100vh-140px)] bg-neutral-50 border border-neutral-200 rounded-2xl md:overflow-hidden shadow-sm">
      {/* Left panel: Tickets / Live Chat List */}
      <div className="w-full md:w-88 lg:w-96 border-b md:border-b-0 md:border-r border-neutral-200 bg-white flex flex-col max-h-[45vh] md:max-h-full">
        {/* Search & Header */}
        <div className="p-4 border-b border-neutral-100 space-y-3">
          <div className="flex items-center justify-between">
            <h1 className="text-sm font-black uppercase tracking-wider text-black flex items-center gap-2">
              <Headset className="w-4 h-4 text-black" />
              Support &amp; Tickets
            </h1>
            <button
              onClick={() => {
                fetchTickets();
                fetchSessions();
              }}
              disabled={loadingTickets || loadingSessions}
              className="p-1.5 hover:bg-neutral-100 rounded-lg text-neutral-500 hover:text-black transition-colors"
              title="Refresh"
            >
              <RefreshCw
                className={`w-4 h-4 ${(loadingTickets || loadingSessions) ? 'animate-spin' : ''}`}
              />
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={filterTab === 'tickets' ? 'Search ticket, email, order...' : 'Search chat or user...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs outline-none focus:border-black transition-all"
            />
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="flex border-b border-neutral-100 bg-neutral-50 p-1 gap-1">
          <button
            onClick={() => setFilterTab('tickets')}
            className={`flex-1 py-1.5 px-2 text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
              filterTab === 'tickets' ? 'bg-black text-white shadow-sm' : 'text-neutral-500 hover:text-black'
            }`}
          >
            <Ticket className="w-3.5 h-3.5" />
            <span>Tickets</span>
            {ticketCounts.open > 0 && (
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold ${
                  filterTab === 'tickets' ? 'bg-white text-black' : 'bg-black text-white'
                }`}
              >
                {ticketCounts.open}
              </span>
            )}
          </button>
          <button
            onClick={() => setFilterTab('human')}
            className={`flex-1 py-1.5 px-2 text-xs font-bold rounded-lg transition-colors ${
              filterTab === 'human' ? 'bg-black text-white shadow-sm' : 'text-neutral-500 hover:text-black'
            }`}
          >
            Live Chat
          </button>
          <button
            onClick={() => setFilterTab('all')}
            className={`flex-1 py-1.5 px-2 text-xs font-bold rounded-lg transition-colors ${
              filterTab === 'all' ? 'bg-black text-white shadow-sm' : 'text-neutral-500 hover:text-black'
            }`}
          >
            All Chats
          </button>
        </div>

        {/* Ticket Sub-Filter */}
        {filterTab === 'tickets' && (
          <div className="flex gap-1 px-3 py-2 border-b border-neutral-100 bg-neutral-50/50 overflow-x-auto">
            {[
              { key: 'all', label: `All (${ticketCounts.total})` },
              { key: 'open', label: `Open (${ticketCounts.open})` },
              { key: 'in_progress', label: `Active (${ticketCounts.in_progress})` },
              { key: 'resolved', label: `Resolved (${ticketCounts.resolved})` },
            ].map((pill) => (
              <button
                key={pill.key}
                onClick={() => setTicketStatusFilter(pill.key)}
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase whitespace-nowrap transition-colors ${
                  ticketStatusFilter === pill.key
                    ? 'bg-neutral-900 text-white'
                    : 'bg-white text-neutral-600 border border-neutral-200 hover:border-black'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        )}

        {/* Sidebar List */}
        <div className="flex-1 overflow-y-auto divide-y divide-neutral-100">
          {filterTab === 'tickets' ? (
            loadingTickets && tickets.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12">
                <Loader2 className="w-7 h-7 animate-spin text-black mb-2" />
                <span className="text-xs text-neutral-400">Loading tickets...</span>
              </div>
            ) : filteredTickets.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center px-4">
                <Ticket className="w-10 h-10 text-neutral-300 mb-2" />
                <h3 className="text-sm font-bold text-neutral-700">No support tickets</h3>
                <p className="text-xs text-neutral-400 mt-1">
                  Submitted customer support tickets will appear here.
                </p>
              </div>
            ) : (
              filteredTickets.map((t) => {
                const isSelected = t.id === selectedTicketId;
                return (
                  <div
                    key={t.id}
                    onClick={() => setSelectedTicketId(t.id)}
                    className={`p-3.5 cursor-pointer transition-colors space-y-1.5 ${
                      isSelected ? 'bg-neutral-100 border-l-4 border-black' : 'hover:bg-neutral-50 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-extrabold text-black">
                        {t.ticketNumber}
                      </span>
                      <span
                        className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                          TICKET_STATUS_BADGE[t.status] || TICKET_STATUS_BADGE.open
                        }`}
                      >
                        {String(t.status || 'open').replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-neutral-900 truncate">{t.subject}</p>
                    <p className="text-[11px] text-neutral-500 truncate">
                      {t.userName} {t.userEmail ? `(${t.userEmail})` : ''}
                    </p>
                    <div className="flex items-center justify-between text-[10px] text-neutral-400">
                      <span>{CATEGORY_LABELS[t.category] || t.category}</span>
                      <span>
                        {t.createdAt
                          ? new Date(t.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
                          : ''}
                      </span>
                    </div>
                  </div>
                );
              })
            )
          ) : loadingSessions && sessions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-black mb-2" />
              <span className="text-xs text-neutral-400">Loading chats...</span>
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center px-4">
              <MessageSquare className="w-10 h-10 text-neutral-300 mb-2" />
              <h3 className="text-sm font-bold text-neutral-700">No support requests</h3>
              <p className="text-xs text-neutral-400 mt-1">
                There are no live chat sessions waiting right now.
              </p>
            </div>
          ) : (
            filteredSessions.map((sess) => {
              const isSelected = sess.id === selectedSessionId;
              const hasUser = sess.user;
              const sessionName = hasUser ? sess.user.name : `Guest (${sess.session_token.slice(5, 12)})`;
              const sessionEmail = hasUser ? sess.user.email : 'Anonymous';

              return (
                <div
                  key={sess.id}
                  onClick={() => setSelectedSessionId(sess.id)}
                  className={`p-4 cursor-pointer transition-colors relative flex items-start gap-3 ${
                    isSelected ? 'bg-neutral-100 border-l-4 border-black' : 'hover:bg-neutral-50 bg-white'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 font-bold text-xs ${
                      sess.session_type === 'vendor'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-black text-white'
                    }`}
                  >
                    {sess.session_type === 'vendor' ? 'V' : 'C'}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-black truncate">{sessionName}</p>
                      <span className="text-[10px] text-neutral-400">
                        {sess.updated_at
                          ? new Date(sess.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                          : ''}
                      </span>
                    </div>
                    <p className="text-[10px] text-neutral-500 truncate mb-1">{sessionEmail}</p>
                    {sess.lastMessage ? (
                      <p
                        className={`text-xs truncate ${
                          sess.lastMessage.sender === 'user' ? 'font-semibold text-neutral-800' : 'text-neutral-400'
                        }`}
                      >
                        {sess.lastMessage.sender === 'user' ? 'User: ' : 'Agent: '}
                        {sess.lastMessage.content}
                      </p>
                    ) : (
                      <p className="text-xs text-neutral-400 italic">No messages yet</p>
                    )}
                  </div>

                  {sess.status === 'human' && (
                    <span className="w-2.5 h-2.5 bg-amber-500 rounded-full animate-pulse flex-shrink-0 mt-1.5" />
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right panel: Ticket Detail OR Chat Viewport */}
      <div className="flex-1 bg-white flex flex-col min-h-0">
        {filterTab === 'tickets' ? (
          selectedTicket ? (
            <>
              {/* Ticket Header */}
              <div className="p-4 border-b border-neutral-200 bg-white flex flex-wrap justify-between items-start gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-black bg-neutral-100 border border-neutral-200 px-2 py-0.5 rounded">
                      {selectedTicket.ticketNumber}
                    </span>
                    <span className="text-[11px] font-bold uppercase text-neutral-600 bg-neutral-100 px-2 py-0.5 rounded">
                      {CATEGORY_LABELS[selectedTicket.category] || selectedTicket.category}
                    </span>
                    {selectedTicket.orderNumber && (
                      <span className="text-[11px] font-bold text-black inline-flex items-center gap-1 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                        <Package className="w-3 h-3" /> #{selectedTicket.orderNumber}
                      </span>
                    )}
                  </div>
                  <h2 className="text-sm sm:text-base font-extrabold text-black">{selectedTicket.subject}</h2>
                  <p className="text-xs text-neutral-500 flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-neutral-800">{selectedTicket.userName}</span>
                    {selectedTicket.userEmail && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3 h-3" /> {selectedTicket.userEmail}
                      </span>
                    )}
                    <span>
                      ·{' '}
                      {selectedTicket.createdAt
                        ? new Date(selectedTicket.createdAt).toLocaleString('en-GB', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : ''}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={selectedTicket.status}
                    disabled={updatingTicket}
                    onChange={(e) => handleTicketUpdate({ status: e.target.value })}
                    className="px-3 py-1.5 border border-neutral-300 rounded-lg text-xs font-bold uppercase bg-white focus:border-black outline-none"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleDeleteTicket(selectedTicket.id)}
                    className="p-2 border border-red-200 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    title="Delete ticket"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Ticket Thread */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-neutral-50 space-y-4">
                {/* Initial customer message */}
                <div className="flex justify-start">
                  <div className="max-w-[82%] bg-white border border-neutral-200 rounded-2xl rounded-bl-sm px-4 py-3 text-sm text-neutral-800 shadow-xs space-y-1">
                    <div className="flex items-center justify-between gap-4 text-[10px] font-bold uppercase text-neutral-500">
                      <span>{selectedTicket.userName} (Customer Ticket)</span>
                      <span>
                        {selectedTicket.createdAt
                          ? new Date(selectedTicket.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : ''}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed">{selectedTicket.message}</p>
                  </div>
                </div>

                {(Array.isArray(selectedTicket.replies) ? selectedTicket.replies : []).map((rep) => {
                  const isAdmin = rep.senderRole === 'admin';
                  return (
                    <div key={rep.id} className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm shadow-xs space-y-1 ${
                          isAdmin
                            ? 'bg-black text-white rounded-br-sm'
                            : 'bg-white text-neutral-800 border border-neutral-200 rounded-bl-sm'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4 text-[10px] font-bold uppercase opacity-65">
                          <span>{isAdmin ? rep.senderName || 'Vestro Support' : selectedTicket.userName}</span>
                          <span>
                            {rep.createdAt
                              ? new Date(rep.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : ''}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed">{rep.message}</p>
                      </div>
                    </div>
                  );
                })}
                <div ref={ticketEndRef} />
              </div>

              {/* Admin Ticket Reply Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (ticketReplyInput.trim()) {
                    handleTicketUpdate({ reply: ticketReplyInput.trim() });
                  }
                }}
                className="p-3 sm:p-4 border-t border-neutral-200 bg-white space-y-2"
              >
                <textarea
                  rows={2}
                  value={ticketReplyInput}
                  onChange={(e) => setTicketReplyInput(e.target.value)}
                  placeholder="Write a reply to the customer (saved in MongoDB & visible in their Profile → Support)..."
                  disabled={updatingTicket}
                  className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-black focus:bg-white transition-all resize-none"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={!ticketReplyInput.trim() || updatingTicket}
                    onClick={() => handleTicketUpdate({ reply: ticketReplyInput.trim(), status: 'resolved' })}
                    className="px-4 py-2 border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-xl text-xs font-bold uppercase tracking-wider disabled:opacity-40 transition-all"
                  >
                    Reply &amp; Resolve
                  </button>
                  <button
                    type="submit"
                    disabled={!ticketReplyInput.trim() || updatingTicket}
                    className="bg-black hover:bg-neutral-800 text-white rounded-xl px-5 py-2 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 disabled:bg-neutral-400 transition-all"
                  >
                    {updatingTicket ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    <span>Send Reply</span>
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 bg-neutral-50">
              <div className="w-16 h-16 bg-black text-white rounded-full flex items-center justify-center mb-4">
                <Ticket className="w-7 h-7" />
              </div>
              <h2 className="text-sm font-black uppercase tracking-wider text-black">
                {tickets.length > 0 ? 'Select a support ticket' : 'No ticket selected'}
              </h2>
              <p className="text-xs text-neutral-400 mt-1 text-center max-w-sm">
                Choose a customer ticket from the left list to view full details, reply, or update its status.
              </p>
            </div>
          )
        ) : selectedSessionId && selectedSession ? (
          <>
            {/* Chat Header */}
            <div className="p-4 border-b border-neutral-200 bg-white flex justify-between items-center">
              <div>
                <h2 className="text-sm font-bold text-black flex items-center gap-2">
                  {selectedSession.user
                    ? selectedSession.user.name
                    : `Guest (${selectedSession.session_token.substring(0, 10)})`}
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      selectedSession.session_type === 'vendor'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-neutral-100 text-black border border-neutral-200'
                    }`}
                  >
                    {selectedSession.session_type === 'vendor' ? 'Vendor Account' : 'Customer'}
                  </span>
                </h2>
                <p className="text-xs text-neutral-500">
                  ID: {selectedSession.id} | Status:{' '}
                  {selectedSession.status === 'human' ? 'Waiting for Agent' : 'AI Assisted'}
                </p>
              </div>

              <button
                onClick={() => handleResolveSession(selectedSession.session_token, selectedSession.id)}
                className="px-3 py-1.5 border border-emerald-200 text-emerald-700 hover:bg-emerald-50 text-xs font-bold uppercase tracking-wider rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <CheckCircle className="w-3.5 h-3.5" />
                Resolve Chat
              </button>
            </div>

            {/* Chat Conversation */}
            <div className="flex-1 overflow-y-auto p-4 bg-neutral-50 space-y-4">
              {loadingMessages ? (
                <div className="flex items-center justify-center py-20">
                  <Loader2 className="w-8 h-8 animate-spin text-black" />
                </div>
              ) : messages.length === 0 ? (
                <div className="text-center py-16 text-neutral-400 text-sm">
                  No messages in this conversation.
                </div>
              ) : (
                messages.map((msg, idx) => {
                  const isUser = msg.role === 'user';
                  const isAdmin = msg.role === 'admin';

                  if (isAdmin && msg.content.startsWith('[System]')) {
                    return (
                      <div key={idx} className="flex justify-center my-2">
                        <span className="text-[10px] font-semibold bg-neutral-100 text-neutral-500 px-3 py-1 rounded-full border border-neutral-200">
                          {msg.content.replace('[System] ', '')}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <div key={idx} className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}>
                      <div
                        className={`max-w-[70%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                          isUser
                            ? 'bg-white text-neutral-800 border border-neutral-200 rounded-bl-sm'
                            : isAdmin
                            ? 'bg-black text-white rounded-br-sm'
                            : 'bg-neutral-100 text-neutral-900 border border-neutral-200 rounded-br-sm'
                        }`}
                      >
                        <div className="flex justify-between items-center gap-4 mb-0.5">
                          <span className="text-[10px] font-bold opacity-60">
                            {isUser ? 'User' : isAdmin ? 'You (Agent)' : 'AI Assistant'}
                          </span>
                          <span className="text-[9px] opacity-40">
                            {msg.created_at
                              ? new Date(msg.created_at).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : ''}
                          </span>
                        </div>
                        <p className="leading-relaxed">{msg.content}</p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Chat Input */}
            <div className="p-3 border-t border-neutral-200 bg-white">
              <form onSubmit={handleSendReply} className="flex gap-2">
                <input
                  type="text"
                  value={replyInput}
                  onChange={(e) => setReplyInput(e.target.value)}
                  placeholder="Type a support reply to the user..."
                  className="flex-1 bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-black focus:bg-white transition-all"
                  disabled={sending}
                />
                <button
                  type="submit"
                  disabled={!replyInput.trim() || sending}
                  className="bg-black hover:bg-neutral-800 text-white rounded-xl px-5 py-2 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 disabled:bg-neutral-400 transition-all"
                >
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Send
                </button>
              </form>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 bg-neutral-50">
            <div className="w-16 h-16 bg-black text-white rounded-full flex items-center justify-center mb-4">
              <Headset className="w-7 h-7" />
            </div>
            <h2 className="text-sm font-black uppercase tracking-wider text-black">No chat selected</h2>
            <p className="text-xs text-neutral-400 mt-1 text-center max-w-sm">
              Select a conversation from the sidebar list to interact in real-time with users.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
