"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  MessageCircle,
  Mail,
  Send,
  Loader2,
  Clock,
  ChevronDown,
  Ruler,
  RotateCcw,
  LifeBuoy,
  CheckCircle2,
  X,
  RefreshCw,
  ChevronRight,
  MessageSquare,
} from "lucide-react";

const STATUS_BADGE = {
  open: "bg-neutral-900 text-white border-neutral-900",
  in_progress: "bg-amber-50 text-amber-800 border-amber-200",
  resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  closed: "bg-neutral-100 text-neutral-600 border-neutral-200",
};

const CATEGORY_LABELS = {
  order: "Order Issue",
  sizing: "Sizing & Fit",
  return: "Return / Exchange",
  payment: "Payment / bKash",
  delivery: "Delivery Status",
  other: "Other",
};

const FAQS = [
  {
    q: "How long does delivery take across Bangladesh?",
    a: "Inside Dhaka metro delivery typically arrives within 24–48 hours. Nationwide orders outside Dhaka arrive within 2–4 business days.",
  },
  {
    q: "Can I check my parcel before paying Cash on Delivery?",
    a: "Yes. You can inspect the exterior package and verify your ordered size/color with the delivery rider present.",
  },
  {
    q: "What is Vestro Wear House's exchange & return window?",
    a: "You can request a size exchange or return within 7 days of delivery as long as the garment is unwashed, unworn, and has original brand tags attached.",
  },
  {
    q: "Which orders can be cancelled directly from My Account?",
    a: "Orders in pending or confirmed status can be cancelled directly from My Orders before dispatch. Once packed or handed to courier, please open a ticket here or message WhatsApp.",
  },
];

const SIZE_CHART = [
  { size: "S", chest: '38"', length: '27"', bottom: '28–29"' },
  { size: "M", chest: '40"', length: '28"', bottom: '30–31"' },
  { size: "L", chest: '42"', length: '29"', bottom: '32–33"' },
  { size: "XL", chest: '44"', length: '30"', bottom: '34–35"' },
  { size: "2XL", chest: '46"', length: '31"', bottom: '36–38"' },
];

export default function SupportSection({
  orders = [],
  supportSettings,
  showToast,
  handleExpiredSession,
}) {
  const [tickets, setTickets] = useState([]);
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [replySending, setReplySending] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);
  const [form, setForm] = useState({
    orderNumber: "",
    category: "order",
    subject: "",
    message: "",
  });

  const loadTickets = useCallback(async () => {
    try {
      setLoadingTickets(true);
      const res = await fetch(`/api/user/support?t=${Date.now()}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        const nextTickets = Array.isArray(data.tickets) ? data.tickets : [];
        setTickets(nextTickets);
        setSelectedTicket((prev) =>
          prev ? nextTickets.find((item) => item.id === prev.id) || prev : null
        );
      }
    } catch (_) {
    } finally {
      setLoadingTickets(false);
    }
  }, [handleExpiredSession]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const handleSubmitTicket = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const res = await fetch("/api/user/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to submit ticket.");
      }
      setForm({ orderNumber: "", category: "order", subject: "", message: "" });
      showToast("success", `Support ticket ${data.ticket?.ticketNumber} submitted.`);
      await loadTickets();
    } catch (err) {
      showToast("error", err.message || "Could not submit ticket.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendFollowUp = async (e) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim() || replySending) return;
    try {
      setReplySending(true);
      const res = await fetch("/api/user/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ticketId: selectedTicket.id,
          action: "reply",
          message: replyText.trim(),
        }),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to send reply.");
      }
      setReplyText("");
      setSelectedTicket(data.ticket);
      setTickets((prev) => prev.map((t) => (t.id === data.ticket.id ? data.ticket : t)));
      showToast("success", "Reply sent.");
    } catch (err) {
      showToast("error", err.message || "Could not send reply.");
    } finally {
      setReplySending(false);
    }
  };

  const handleCloseTicket = async () => {
    if (!selectedTicket || replySending) return;
    try {
      setReplySending(true);
      const res = await fetch("/api/user/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ticketId: selectedTicket.id,
          action: "close",
        }),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to close ticket.");
      }
      setSelectedTicket(data.ticket);
      setTickets((prev) => prev.map((t) => (t.id === data.ticket.id ? data.ticket : t)));
      showToast("success", "Ticket marked as closed.");
    } catch (err) {
      showToast("error", err.message || "Could not close ticket.");
    } finally {
      setReplySending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Direct Channels + Real Confirmed Hours */}
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
        <div className="pb-4 mb-5 border-b border-neutral-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-wider text-neutral-900">
              Customer Support
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              <span>Support Hours: Everyday, 10:00 AM – 10:00 PM (BST)</span>
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3.5">
          {(() => {
            const rawDigits = String(supportSettings.whatsapp || "+880 1345-447500").replace(/[^0-9]/g, "");
            const waNumber = rawDigits.startsWith("01") ? `88${rawDigits}` : rawDigits;
            return (
              <a
                href={`https://wa.me/${waNumber}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2.5 px-6 py-3 text-xs font-bold uppercase tracking-wider text-white bg-[#25D366] rounded-lg hover:bg-[#1ebd5b] transition-colors shadow-sm w-full sm:w-auto"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp Support</span>
              </a>
            );
          })()}
          <a
            href={`mailto:${supportSettings.email}`}
            className="inline-flex items-center justify-center gap-2.5 px-6 py-3 text-xs font-bold uppercase tracking-wider text-neutral-900 bg-white border border-neutral-300 rounded-lg hover:border-black hover:bg-neutral-50 transition-colors w-full sm:w-auto"
          >
            <Mail className="w-4 h-4" />
            <span>Email Support</span>
          </a>
        </div>
      </div>

      {/* Submit Ticket + Live Ticket Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleSubmitTicket}
          className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2 pb-3 border-b border-neutral-100">
            <LifeBuoy className="w-4 h-4 text-neutral-900" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900">
              Submit a Support Ticket
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 block mb-1.5">
                Related Order (Optional)
              </label>
              <select
                value={form.orderNumber}
                onChange={(e) => setForm((p) => ({ ...p, orderNumber: e.target.value }))}
                className="w-full px-3 py-2.5 bg-white border border-neutral-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:border-black"
              >
                <option value="">General Inquiry</option>
                {orders.map((o) => {
                  const num = o.orderNumber || o.order_number;
                  if (!num) return null;
                  return (
                    <option key={o.id || num} value={num}>
                      #{num} ({String(o.status || "pending").toUpperCase()})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 block mb-1.5">
                Category
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                className="w-full px-3 py-2.5 bg-white border border-neutral-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:border-black"
              >
                <option value="order">Order Issue</option>
                <option value="sizing">Sizing &amp; Fit</option>
                <option value="return">Return / Exchange</option>
                <option value="payment">Payment / bKash</option>
                <option value="delivery">Delivery Status</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 block mb-1.5">
              Subject <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={140}
              value={form.subject}
              onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
              placeholder="Briefly describe your question"
              className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 block mb-1.5">
              Message <span className="text-red-600">*</span>
            </label>
            <textarea
              rows={4}
              required
              minLength={10}
              maxLength={2000}
              value={form.message}
              onChange={(e) => setForm((p) => ({ ...p, message: e.target.value }))}
              placeholder="Include order ID, item name, or sizing question details..."
              className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800 disabled:opacity-60"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>{submitting ? "Submitting..." : "Submit Ticket"}</span>
          </button>
        </form>

        {/* User Ticket History */}
        <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-neutral-100">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900">
              My Support Tickets
            </h3>
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] font-bold uppercase text-neutral-500">{tickets.length} Total</span>
              <button
                type="button"
                onClick={loadTickets}
                disabled={loadingTickets}
                className="p-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:border-black hover:text-black transition-colors"
                title="Refresh tickets"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingTickets ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          {loadingTickets ? (
            <div className="space-y-3 animate-pulse">
              {[...Array(2)].map((_, i) => (
                <div key={i} className="h-24 bg-neutral-100 rounded-xl" />
              ))}
            </div>
          ) : tickets.length > 0 ? (
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {tickets.map((t) => {
                const replyCount = Array.isArray(t.replies) ? t.replies.length : (t.adminReply ? 1 : 0);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedTicket(t);
                      setReplyText("");
                    }}
                    className="w-full text-left p-3.5 border border-neutral-200 hover:border-black rounded-xl space-y-1.5 transition-all bg-white hover:bg-neutral-50/50 cursor-pointer group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-extrabold text-neutral-900">{t.ticketNumber}</span>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                          STATUS_BADGE[t.status] || STATUS_BADGE.open
                        }`}
                      >
                        {String(t.status || "open").replace("_", " ")}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-neutral-900">{t.subject}</p>
                    {t.orderNumber && (
                      <p className="text-[11px] text-neutral-500">Order: #{t.orderNumber}</p>
                    )}
                    <p className="text-xs text-neutral-600 line-clamp-2">{t.message}</p>
                    <div className="flex items-center justify-between pt-1.5 border-t border-neutral-100 text-[11px] text-neutral-500">
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="w-3 h-3" />
                        <span>{replyCount > 0 ? `${replyCount} ${replyCount === 1 ? "reply" : "replies"}` : "Awaiting reply"}</span>
                      </span>
                      <span className="inline-flex items-center gap-0.5 font-bold text-neutral-800 group-hover:translate-x-0.5 transition-transform">
                        View Ticket
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-10 bg-neutral-50/70 rounded-xl border border-neutral-200 text-xs text-neutral-500">
              No support tickets submitted yet.
            </div>
          )}
        </div>
      </div>

      {/* Size Guide & 7-Day Return Policy */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
          <div className="flex items-center gap-2 pb-3 mb-4 border-b border-neutral-100">
            <Ruler className="w-4 h-4 text-neutral-900" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900">
              Apparel Size Guide
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 text-[11px] uppercase tracking-wider text-neutral-500">
                  <th className="py-2 pr-3 font-bold">Size</th>
                  <th className="py-2 pr-3 font-bold">Chest</th>
                  <th className="py-2 pr-3 font-bold">Length</th>
                  <th className="py-2 font-bold">Bottom Waist</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-neutral-800">
                {SIZE_CHART.map((row) => (
                  <tr key={row.size}>
                    <td className="py-2.5 pr-3 font-extrabold">{row.size}</td>
                    <td className="py-2.5 pr-3">{row.chest}</td>
                    <td className="py-2.5 pr-3">{row.length}</td>
                    <td className="py-2.5">{row.bottom}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 pb-3 mb-4 border-b border-neutral-100">
              <RotateCcw className="w-4 h-4 text-neutral-900" />
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900">
                7-Day Return &amp; Exchange Policy
              </h3>
            </div>
            <ul className="space-y-2 text-xs text-neutral-700">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-neutral-900 flex-shrink-0 mt-0.5" />
                <span>Eligible within 7 days of delivery for size mismatch, defect, or wrong item.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-neutral-900 flex-shrink-0 mt-0.5" />
                <span>Items must remain unwashed, unworn, and with original brand tags attached.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-neutral-900 flex-shrink-0 mt-0.5" />
                <span>Submit Return / Exchange directly from any eligible order in My Orders.</span>
              </li>
            </ul>
          </div>
          <Link
            href="/return-policy"
            className="text-xs font-bold uppercase tracking-wider text-black underline w-fit"
          >
            Read Full Return Policy
          </Link>
        </div>
      </div>

      {/* FAQ Accordion */}
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
        <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900 pb-3 mb-4 border-b border-neutral-100">
          Frequently Asked Questions
        </h3>
        <div className="divide-y divide-neutral-100">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={idx} className="py-3">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                  className="w-full flex items-center justify-between gap-3 text-left text-xs sm:text-sm font-bold text-neutral-900"
                >
                  <span>{item.q}</span>
                  <ChevronDown className={`w-4 h-4 text-neutral-500 flex-shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && <p className="text-xs text-neutral-600 mt-2 leading-relaxed">{item.a}</p>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Support Ticket Conversation Modal */}
      {selectedTicket && (
        <div
          className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={() => setSelectedTicket(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-neutral-200 rounded-2xl max-w-lg w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
          >
            <div className="p-5 border-b border-neutral-100 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-extrabold text-neutral-900">
                    {selectedTicket.ticketNumber}
                  </span>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                      STATUS_BADGE[selectedTicket.status] || STATUS_BADGE.open
                    }`}
                  >
                    {String(selectedTicket.status || "open").replace("_", " ")}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 border border-neutral-200">
                    {CATEGORY_LABELS[selectedTicket.category] || selectedTicket.category}
                  </span>
                </div>
                <h4 className="text-sm font-extrabold text-neutral-900 mt-1.5">
                  {selectedTicket.subject}
                </h4>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  {selectedTicket.orderNumber ? `Order #${selectedTicket.orderNumber} · ` : ""}
                  {selectedTicket.createdAt
                    ? new Date(selectedTicket.createdAt).toLocaleString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="p-1.5 text-neutral-400 hover:text-black rounded-lg hover:bg-neutral-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 bg-neutral-50/70 space-y-3">
              {/* Initial ticket message */}
              <div className="flex justify-end">
                <div className="max-w-[85%] bg-neutral-900 text-white rounded-2xl rounded-br-sm px-4 py-3 text-xs space-y-1 shadow-xs">
                  <div className="flex items-center justify-between gap-4 text-[10px] opacity-70 font-bold uppercase">
                    <span>You (Initial Ticket)</span>
                    <span>
                      {selectedTicket.createdAt
                        ? new Date(selectedTicket.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : ""}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">{selectedTicket.message}</p>
                </div>
              </div>

              {/* Conversation Replies */}
              {(Array.isArray(selectedTicket.replies) ? selectedTicket.replies : []).map((rep) => {
                const isAdmin = rep.senderRole === "admin";
                return (
                  <div
                    key={rep.id}
                    className={`flex ${isAdmin ? "justify-start" : "justify-end"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs space-y-1 shadow-xs ${
                        isAdmin
                          ? "bg-white text-neutral-900 border border-neutral-200 rounded-bl-sm"
                          : "bg-neutral-900 text-white rounded-br-sm"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-4 text-[10px] opacity-65 font-bold uppercase">
                        <span>{isAdmin ? rep.senderName || "Vestro Support" : "You"}</span>
                        <span>
                          {rep.createdAt
                            ? new Date(rep.createdAt).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : ""}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed">{rep.message}</p>
                    </div>
                  </div>
                );
              })}

              {(!selectedTicket.replies || selectedTicket.replies.length === 0) && (
                <p className="text-center text-[11px] text-neutral-500 pt-2">
                  Our support team will review your ticket and reply here shortly.
                </p>
              )}
            </div>

            <form
              onSubmit={handleSendFollowUp}
              className="p-4 border-t border-neutral-200 bg-white space-y-2.5"
            >
              <textarea
                rows={2}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write a follow-up message to support..."
                className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl text-xs focus:outline-none focus:border-black resize-none"
                disabled={replySending}
              />
              <div className="flex items-center justify-between gap-2">
                {selectedTicket.status !== "closed" ? (
                  <button
                    type="button"
                    onClick={handleCloseTicket}
                    disabled={replySending}
                    className="px-3.5 py-2 border border-neutral-300 rounded-lg text-[11px] font-bold uppercase tracking-wider text-neutral-700 hover:border-black"
                  >
                    Close Ticket
                  </button>
                ) : (
                  <span className="text-[11px] text-neutral-500">
                    Sending a reply will reopen this ticket.
                  </span>
                )}
                <button
                  type="submit"
                  disabled={!replyText.trim() || replySending}
                  className="px-5 py-2 bg-black hover:bg-neutral-800 text-white rounded-lg text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {replySending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Send Reply</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
