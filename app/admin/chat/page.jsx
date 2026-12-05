'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Loader2,
  Send,
  User,
  Search,
  MessageSquare,
  RefreshCw,
  Headset,
  Bot,
} from 'lucide-react';

export default function AdminChat() {
  const [sessions, setSessions] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'human' | 'ai'
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState('');
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);

  const messagesEndRef = useRef(null);

  const fetchSessions = useCallback(async (silent = false) => {
    if (!silent) setLoadingSessions(true);
    try {
      const res = await fetch(`/api/admin/chat/sessions?t=${Date.now()}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      }
    } catch (err) {
      console.error('Failed to fetch chat sessions', err);
    } finally {
      if (!silent) setLoadingSessions(false);
    }
  }, []);

  const fetchMessages = useCallback(async (sessionToken, silent = false) => {
    if (!sessionToken) return;
    if (!silent) setLoadingMessages(true);
    try {
      const res = await fetch(`/api/chat/session?sessionId=${encodeURIComponent(sessionToken)}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        setMessages(Array.isArray(data.messages) ? data.messages : []);
      }
    } catch (err) {
      console.error('Failed to fetch messages', err);
    } finally {
      if (!silent) setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    fetchSessions();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchSessions(true);
    }, 8000);
    return () => clearInterval(interval);
  }, [fetchSessions]);

  const activeSession = sessions.find((s) => s.id === selectedSessionId) || null;

  useEffect(() => {
    if (!activeSession?.session_token) return;
    fetchMessages(activeSession.session_token);
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchMessages(activeSession.session_token, true);
    }, 5000);
    return () => clearInterval(interval);
  }, [activeSession?.session_token, fetchMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const filteredSessions = sessions.filter((s) => {
    if (statusFilter === 'human' && s.status !== 'human') return false;
    if (statusFilter === 'ai' && s.status !== 'ai') return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const name = (s.user?.name || 'Guest Customer').toLowerCase();
    const email = (s.user?.email || '').toLowerCase();
    const preview = (s.last_message?.content || '').toLowerCase();
    return name.includes(q) || email.includes(q) || preview.includes(q);
  });

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!inputMessage.trim() || !selectedSessionId || sending) return;

    const text = inputMessage.trim();
    setSending(true);
    try {
      const res = await fetch('/api/admin/chat/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          sessionId: selectedSessionId,
          content: text,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.message) {
          setMessages((prev) => [...prev, data.message]);
        }
        setInputMessage('');
        fetchSessions(true);
      }
    } catch (err) {
      console.error('Send error', err);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm min-h-[560px] md:h-[calc(100vh-140px)] flex flex-col md:flex-row md:overflow-hidden">
      {/* Left Sidebar: Customer Live Chat Sessions */}
      <div className="w-full md:w-80 border-b md:border-b-0 md:border-r border-neutral-200 flex flex-col bg-neutral-50/40 shrink-0 max-h-[42vh] md:max-h-full">
        <div className="p-4 border-b border-neutral-200 bg-white space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black uppercase tracking-wider text-black flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-black" />
              Customer Chats
            </h2>
            <button
              type="button"
              onClick={() => fetchSessions(false)}
              className="p-1.5 text-neutral-500 hover:text-black rounded-lg hover:bg-neutral-100"
              title="Refresh sessions"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingSessions ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search customer or message..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs focus:outline-none focus:border-black"
            />
          </div>

          <div className="grid grid-cols-3 gap-1 bg-neutral-100 p-1 rounded-xl text-[11px] font-bold">
            {[
              { id: 'all', label: 'All' },
              { id: 'human', label: 'Human' },
              { id: 'ai', label: 'AI Chat' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`py-1 rounded-lg transition ${
                  statusFilter === tab.id ? 'bg-black text-white shadow-xs' : 'text-neutral-600 hover:text-black'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-neutral-100">
          {loadingSessions ? (
            <div className="flex justify-center p-8">
              <Loader2 className="w-6 h-6 animate-spin text-black" />
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className="p-6 text-center text-neutral-400 text-xs">
              No live customer chat sessions yet.
            </div>
          ) : (
            filteredSessions.map((session) => {
              const isSelected = selectedSessionId === session.id;
              const customerName = session.user?.name || `Guest (${String(session.session_token || '').slice(0, 6)})`;
              return (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => setSelectedSessionId(session.id)}
                  className={`w-full p-4 flex items-start gap-3 text-left transition ${
                    isSelected ? 'bg-neutral-100 border-l-4 border-black' : 'hover:bg-neutral-50'
                  }`}
                >
                  <div className="w-9 h-9 rounded-full bg-black text-white flex items-center justify-center shrink-0">
                    {session.status === 'human' ? <Headset className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-xs text-neutral-900 truncate">{customerName}</p>
                      <span
                        className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                          session.status === 'human'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-neutral-200 text-neutral-700'
                        }`}
                      >
                        {session.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-500 truncate mt-0.5">
                      {session.last_message?.content || 'Conversation started'}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Chat Window */}
      <div className="flex-1 flex flex-col bg-white min-w-0">
        {activeSession ? (
          <>
            <div className="p-4 border-b border-neutral-200 flex items-center justify-between bg-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-black text-white flex items-center justify-center shrink-0">
                  <User className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-sm text-neutral-900 truncate">
                    {activeSession.user?.name || 'Guest Customer'}
                  </h3>
                  <p className="text-[11px] text-neutral-500 truncate">
                    {activeSession.user?.email || `Session #${String(activeSession.session_token || '').slice(0, 8)}`}
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-neutral-100 text-neutral-700 border border-neutral-200">
                {activeSession.status === 'human' ? 'Needs Human Support' : 'AI Assisted'}
              </span>
            </div>

            <div className="flex-1 p-5 overflow-y-auto overscroll-contain space-y-3 bg-neutral-50/40">
              {loadingMessages ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="w-6 h-6 animate-spin text-black" />
                </div>
              ) : messages.length === 0 ? (
                <p className="text-center text-neutral-400 py-10 text-xs">No messages in this session.</p>
              ) : (
                messages.map((msg) => {
                  const isAdmin = msg.sender === 'admin';
                  const isBot = msg.sender === 'ai';
                  return (
                    <div
                      key={msg.id || msg._id}
                      className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm ${
                          isAdmin
                            ? 'bg-black text-white rounded-br-none'
                            : isBot
                            ? 'bg-neutral-100 border border-neutral-200 text-neutral-800 rounded-bl-none'
                            : 'bg-white border border-neutral-200 text-neutral-900 rounded-bl-none shadow-2xs'
                        }`}
                      >
                        <span className="block text-[9px] font-bold uppercase tracking-wider opacity-60 mb-0.5">
                          {isAdmin ? 'Support Agent' : isBot ? 'AI Assistant' : 'Customer'}
                        </span>
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                        {msg.created_at && (
                          <span className="block text-[10px] mt-1 opacity-60">
                            {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleSendMessage} className="p-4 border-t border-neutral-200 flex gap-3 bg-white">
              <input
                type="text"
                placeholder="Write a reply as support agent..."
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                disabled={sending}
                className="flex-1 px-4 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-sm focus:outline-none focus:border-black"
              />
              <button
                type="submit"
                disabled={sending || !inputMessage.trim()}
                className="px-5 py-2.5 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition disabled:opacity-50"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Send
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-neutral-400 p-8 text-center">
            <MessageSquare className="w-14 h-14 text-neutral-200 mb-3" />
            <p className="text-sm font-bold text-neutral-700">Select a customer conversation</p>
            <p className="text-xs text-neutral-400 mt-1">
              Live customer chatbot & human-handoff conversations appear here automatically.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
