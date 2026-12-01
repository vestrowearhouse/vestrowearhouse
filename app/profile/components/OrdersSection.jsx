"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Package,
  Search,
  RotateCcw,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
  Loader2,
  MapPin,
  CreditCard,
  Clock,
  CheckCircle2,
  Truck,
  X,
  AlertCircle,
} from "lucide-react";
import { resolveOrderItemMeta } from "../../../lib/bangladeshLocations";

const PROCESSING_STATUSES = new Set(["pending", "confirmed", "processing", "shipped"]);
const PAGE_SIZE = 5;

const TIMELINE_STEPS = [
  { key: "pending", label: "Order Placed", icon: Clock },
  { key: "confirmed", label: "Confirmed", icon: CheckCircle2 },
  { key: "processing", label: "Packed", icon: Package },
  { key: "shipped", label: "Courier Dispatch", icon: Truck },
  { key: "delivered", label: "Delivered", icon: MapPin },
];

export default function OrdersSection({
  activeUser,
  orders = [],
  loadingOrders,
  ordersError,
  fetchOrders,
  fetchCart,
  showToast,
  handleExpiredSession,
}) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [reorderingId, setReorderingId] = useState(null);
  const [downloadingPdfId, setDownloadingPdfId] = useState(null);
  const [returnRequests, setReturnRequests] = useState([]);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnForm, setReturnForm] = useState({ requestType: "exchange", reason: "Size mismatch", note: "" });
  const [submittingReturn, setSubmittingReturn] = useState(false);

  const loadReturnRequests = useCallback(async () => {
    try {
      const res = await fetch(`/api/orders/return?t=${Date.now()}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setReturnRequests(Array.isArray(data.returns) ? data.returns : []);
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    loadReturnRequests();
  }, [loadReturnRequests]);

  const returnByOrderId = useMemo(() => {
    const map = new Map();
    for (const r of returnRequests) {
      if (r.order_id) map.set(String(r.order_id), r);
    }
    return map;
  }, [returnRequests]);

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    const orderKey = cancelTarget.orderNumber || cancelTarget.id || cancelTarget._id;
    try {
      setCancelling(true);
      const res = await fetch("/api/orders/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ orderId: orderKey, reason: cancelReason }),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Unable to cancel order.");
      }
      setCancelTarget(null);
      setCancelReason("");
      showToast("success", `Order #${orderKey} has been cancelled.`);
      if (fetchOrders) await fetchOrders();
    } catch (err) {
      showToast("error", err.message || "Could not cancel order.");
    } finally {
      setCancelling(false);
    }
  };

  const handleSubmitReturn = async (e) => {
    e.preventDefault();
    if (!returnTarget) return;
    const orderKey = returnTarget.orderNumber || returnTarget.id || returnTarget._id;
    try {
      setSubmittingReturn(true);
      const res = await fetch("/api/orders/return", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          orderId: orderKey,
          requestType: returnForm.requestType,
          reason: returnForm.reason,
          note: returnForm.note,
        }),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not submit request.");
      }
      setReturnTarget(null);
      setReturnForm({ requestType: "exchange", reason: "Size mismatch", note: "" });
      showToast("success", `Return/Exchange request (${data.returnRequest?.return_number}) submitted.`);
      await loadReturnRequests();
    } catch (err) {
      showToast("error", err.message || "Failed to submit return/exchange.");
    } finally {
      setSubmittingReturn(false);
    }
  };

  // Real order statistics based on actual DB statuses
  const stats = useMemo(() => {
    return orders.reduce(
      (acc, order) => {
        const st = String(order.status || order.orderStatus || "pending").toLowerCase();
        acc.total += 1;
        if (st === "delivered") acc.delivered += 1;
        else if (st === "cancelled") acc.cancelled += 1;
        else if (PROCESSING_STATUSES.has(st)) acc.processing += 1;
        return acc;
      },
      { total: 0, processing: 0, delivered: 0, cancelled: 0 }
    );
  }, [orders]);

  // Filtered + searched orders
  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      const st = String(order.status || order.orderStatus || "pending").toLowerCase();
      if (statusFilter === "processing" && !PROCESSING_STATUSES.has(st)) return false;
      if (statusFilter === "delivered" && st !== "delivered") return false;
      if (statusFilter === "cancelled" && st !== "cancelled") return false;

      if (!q) return true;
      const numMatch = String(order.orderNumber || order.order_number || order.id || "")
        .toLowerCase()
        .includes(q);
      const itemMatch =
        Array.isArray(order.items) &&
        order.items.some((it) => String(it?.name || it?.title || it?.product?.name || "").toLowerCase().includes(q));
      return numMatch || itemMatch;
    });
  }, [orders, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedOrders = filteredOrders.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleFilterChange = (val) => {
    setStatusFilter(val);
    setCurrentPage(1);
  };

  const handleSearchChange = (e) => {
    setSearchQuery(e.target.value);
    setCurrentPage(1);
  };

  // Reorder with live price & stock check on server
  const handleReorder = async (order) => {
    const orderKey = order.orderNumber || order.id || order._id;
    if (!orderKey) return;
    try {
      setReorderingId(orderKey);
      const res = await fetch("/api/orders/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ orderId: orderKey }),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      const summary = data.summary || {};

      if (res.ok && data.success) {
        if (fetchCart) await fetchCart();
        const notes = [];
        if (summary.adjustedCount > 0) notes.push(`${summary.adjustedCount} quantity adjusted to stock`);
        if (summary.priceChangedCount > 0) notes.push(`${summary.priceChangedCount} price updated to current rate`);
        if (summary.unavailableCount > 0) notes.push(`${summary.unavailableCount} out of stock`);
        showToast(
          "success",
          notes.length > 0
            ? `Added available items to your bag (${notes.join(", ")}).`
            : "All items added to your shopping bag at current prices."
        );
      } else {
        const firstReason = summary.items?.[0]?.reason || data.error || "Items from this order are currently unavailable.";
        showToast("error", firstReason);
      }
    } catch (err) {
      showToast("error", err.message || "Unable to reorder right now.");
    } finally {
      setReorderingId(null);
    }
  };

  // PDF Invoice Download via existing jsPDF + jspdf-autotable v5
  const handleDownloadInvoice = async (order) => {
    const orderNum = order.orderNumber || order.order_number || String(order.id || "").slice(0, 8).toUpperCase();
    try {
      setDownloadingPdfId(orderNum);
      const jspdfMod = await import("jspdf");
      const JsPDF = jspdfMod?.jsPDF || jspdfMod?.default?.jsPDF || jspdfMod?.default;
      const autoTableMod = await import("jspdf-autotable");
      const autoTable = autoTableMod?.default?.default || autoTableMod?.default || autoTableMod?.autoTable;

      const doc = new JsPDF();
      const addr = order.shipping_address || {};
      const parsedDate = new Date(order.createdAt || order.created_at || Date.now());
      const orderDate = Number.isNaN(parsedDate.getTime())
        ? "N/A"
        : parsedDate.toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
          });

      doc.setFontSize(18);
      doc.setFont("helvetica", "bold");
      doc.text("VESTRO WEAR HOUSE", 14, 20);

      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text("Customer Tax / Order Invoice", 14, 27);
      doc.text(`Invoice for Order: #${orderNum}`, 14, 38);
      doc.text(`Order Date: ${orderDate}`, 14, 44);
      doc.text(`Status: ${String(order.status || "pending").toUpperCase()}`, 14, 50);
      doc.text(
        `Payment: ${order.payment_method === "bkash" ? "bKash" : "Cash on Delivery"} (${String(
          order.payment_status || "unpaid"
        ).toUpperCase()})`,
        14,
        56
      );

      const addressFull = [addr.address || addr.street, addr.thana, addr.district || addr.city, addr.division]
        .filter(Boolean)
        .join(", ");
      const wrappedDest = doc.splitTextToSize(
        `Customer: ${addr.fullName || addr.recipientName || activeUser?.name || "Customer"}\nPhone: ${
          addr.phone || activeUser?.phone || "N/A"
        }\nAddress: ${addressFull || "Provided at checkout"}`,
        180
      );
      doc.text(wrappedDest, 14, 66);

      const tableStartY = Math.max(92, 66 + wrappedDest.length * 5 + 4);
      const tableRows = (order.items || []).map((item) => {
        const meta = resolveOrderItemMeta(item);
        const variantStr = [meta.size ? `Size: ${meta.size}` : null, meta.color ? `Color: ${meta.color}` : null]
          .filter(Boolean)
          .join(", ");
        return [
          meta.name + (variantStr ? ` (${variantStr})` : ""),
          String(meta.quantity),
          `BDT ${meta.unitPrice.toLocaleString()}`,
          `BDT ${meta.lineTotal.toLocaleString()}`,
        ];
      });

      const tableOptions = {
        startY: tableStartY,
        head: [["Item", "Qty", "Unit Price", "Line Total"]],
        body: tableRows,
        headStyles: { fillColor: [0, 0, 0], textColor: [255, 255, 255] },
        styles: { fontSize: 9 },
      };

      if (typeof autoTable === "function") {
        autoTable(doc, tableOptions);
      } else if (typeof doc.autoTable === "function") {
        doc.autoTable(tableOptions);
      }

      const finalY = (doc.lastAutoTable?.finalY ?? tableStartY + 25) + 10;
      const subtotal = Number(order.amounts?.subtotal ?? order.subtotal ?? 0);
      const shipping = Number(order.amounts?.shipping ?? order.shipping_cost ?? 0);
      const discount = Number(order.discount ?? 0);
      const total = Number(order.amounts?.total ?? order.total ?? 0);

      doc.setFontSize(10);
      doc.text(`Subtotal: BDT ${subtotal.toLocaleString()}`, 140, finalY);
      doc.text(`Shipping: BDT ${shipping.toLocaleString()}`, 140, finalY + 6);
      if (discount > 0) {
        doc.text(`Discount: -BDT ${discount.toLocaleString()}`, 140, finalY + 12);
      }
      doc.setFont("helvetica", "bold");
      doc.text(`Total: BDT ${total.toLocaleString()}`, 140, finalY + (discount > 0 ? 20 : 14));

      doc.save(`Vestro-Invoice-${orderNum}.pdf`);
      showToast("success", `Invoice downloaded (${orderNum}.pdf).`);
    } catch (err) {
      console.error("[OrdersSection] Invoice PDF error:", err);
      showToast("error", "Could not generate invoice PDF.");
    } finally {
      setDownloadingPdfId(null);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 mb-6 border-b border-neutral-100">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-wider text-neutral-900">
            My Orders
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Track order status, inspect item variants, download invoices, or reorder.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchOrders}
          disabled={loadingOrders}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-neutral-200 rounded-lg text-xs font-bold uppercase tracking-wider text-neutral-700 hover:border-black transition-colors w-fit"
        >
          <RotateCcw className={`w-3.5 h-3.5 ${loadingOrders ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {ordersError ? (
        <div className="p-6 text-center bg-red-50/50 border border-red-200 rounded-xl">
          <AlertCircle className="w-6 h-6 text-red-600 mx-auto mb-2" />
          <p className="text-xs font-extrabold uppercase tracking-wider text-neutral-900 mb-1">
            Could Not Load Orders
          </p>
          <p className="text-xs text-neutral-600 mb-4">{ordersError}</p>
          <button
            type="button"
            onClick={fetchOrders}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : loadingOrders ? (
        <div className="space-y-5 animate-pulse">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-20 bg-neutral-100 rounded-xl border border-neutral-200" />
            ))}
          </div>
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-32 bg-neutral-100 rounded-xl border border-neutral-200" />
          ))}
        </div>
      ) : (
        <>
          {/* 4 Order Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            <OrderStatCard label="Total" value={stats.total} tone="neutral" />
            <OrderStatCard label="Processing" value={stats.processing} tone="neutral" />
            <OrderStatCard label="Delivered" value={stats.delivered} tone="green" />
            <OrderStatCard label="Cancelled" value={stats.cancelled} tone="red" />
          </div>

          {/* Search & Status Filters */}
          <div className="flex flex-col sm:flex-row gap-3 mb-6">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder="Search by Order # or product name..."
                className="w-full pl-10 pr-4 py-2.5 bg-white border border-neutral-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:border-black focus:ring-2 focus:ring-black/10"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {[
                { key: "all", label: "All" },
                { key: "processing", label: "Processing" },
                { key: "delivered", label: "Delivered" },
                { key: "cancelled", label: "Cancelled" },
              ].map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => handleFilterChange(pill.key)}
                  className={`px-3.5 py-2 rounded-lg text-[11px] font-bold uppercase tracking-wider border whitespace-nowrap transition-colors ${
                    statusFilter === pill.key
                      ? "bg-black text-white border-black"
                      : "bg-white text-neutral-700 border-neutral-200 hover:border-black"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          {/* Order Cards */}
          {pagedOrders.length > 0 ? (
            <div className="space-y-4">
              {pagedOrders.map((order) => {
                const rawStatus = String(order.status || order.orderStatus || "pending").toLowerCase();
                const isCancelled = rawStatus === "cancelled";
                const isDelivered = rawStatus === "delivered";
                const orderKey = order.orderNumber || order.order_number || order.id || order._id;
                const items = Array.isArray(order.items) ? order.items : [];

                return (
                  <div
                    key={order._id || order.id || orderKey}
                    className="border border-neutral-200 rounded-xl bg-white overflow-hidden"
                  >
                    {/* Header Strip */}
                    <div className="px-4 py-3 bg-neutral-50 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-neutral-900">
                          #{orderKey}
                        </span>
                        <span className="text-xs text-neutral-500">
                          {(() => {
                            const d = new Date(order.createdAt || order.created_at || "");
                            return Number.isNaN(d.getTime())
                              ? ""
                              : d.toLocaleDateString("en-GB", {
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                });
                          })()}
                        </span>
                        <span className="text-[11px] font-semibold text-neutral-600 uppercase">
                          {order.payment_method === "bkash" ? "bKash" : "Cash on Delivery"}
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <span
                          className={`text-[10px] px-2.5 py-1 rounded-full border font-bold uppercase tracking-wider ${
                            isDelivered
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : isCancelled
                              ? "bg-red-50 text-red-700 border-red-200"
                              : "bg-white text-neutral-800 border-neutral-300"
                          }`}
                        >
                          {rawStatus}
                        </span>
                        <span className="text-sm font-extrabold text-neutral-900">
                          ৳{Number(order.total || 0).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {/* Item List inside Order */}
                    <div className="p-4 space-y-3">
                      {items.slice(0, 3).map((item, idx) => {
                        const meta = resolveOrderItemMeta(item);
                        return (
                          <div key={idx} className="flex items-center gap-3.5">
                            <div className="w-14 h-14 rounded-lg overflow-hidden border border-neutral-200 bg-neutral-50 flex-shrink-0">
                              <img
                                src={meta.image}
                                alt={meta.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-neutral-900 truncate">
                                {meta.name}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-neutral-600">
                                {meta.size && (
                                  <span className="px-2 py-0.5 bg-neutral-100 rounded border border-neutral-200 font-semibold">
                                    Size: {meta.size}
                                  </span>
                                )}
                                {meta.color && (
                                  <span className="px-2 py-0.5 bg-neutral-100 rounded border border-neutral-200 font-semibold">
                                    Color: {meta.color}
                                  </span>
                                )}
                                <span>
                                  Qty: <strong>{meta.quantity}</strong> × ৳{meta.unitPrice.toLocaleString()}
                                </span>
                              </div>
                            </div>
                            <p className="text-xs sm:text-sm font-bold text-neutral-900 flex-shrink-0">
                              ৳{meta.lineTotal.toLocaleString()}
                            </p>
                          </div>
                        );
                      })}
                      {items.length > 3 && (
                        <p className="text-[11px] text-neutral-500 font-medium">
                          + {items.length - 3} more item(s) in this order
                        </p>
                      )}
                    </div>

                    {/* Action Bar */}
                    <div className="px-4 py-3 border-t border-neutral-100 bg-neutral-50/40 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleReorder(order)}
                          disabled={reorderingId === orderKey}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-neutral-300 bg-white hover:border-black rounded-lg text-[11px] font-bold uppercase tracking-wider text-neutral-900 transition-colors disabled:opacity-50"
                        >
                          {reorderingId === orderKey ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          <span>{reorderingId === orderKey ? "Checking Stock..." : "Reorder"}</span>
                        </button>

                        {(rawStatus === "pending" || rawStatus === "confirmed") && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelTarget(order);
                              setCancelReason("");
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 border border-red-200 bg-red-50 hover:bg-red-100 rounded-lg text-[11px] font-bold uppercase tracking-wider text-red-600 transition-colors"
                          >
                            <span>Cancel</span>
                          </button>
                        )}

                        {isDelivered && (() => {
                          const existingRet = returnByOrderId.get(String(order.id || order._id));
                          if (existingRet) {
                            return (
                              <span className="inline-flex items-center px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white text-[10px] font-bold uppercase tracking-wider text-neutral-700">
                                Return: {existingRet.status} ({existingRet.return_number})
                              </span>
                            );
                          }
                          const deliveredRef = new Date(order.updated_at || order.created_at || order.createdAt || "").getTime();
                          const within7Days = Number.isFinite(deliveredRef) && Date.now() - deliveredRef <= 7 * 24 * 60 * 60 * 1000;
                          if (!within7Days) return null;
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                setReturnTarget(order);
                                setReturnForm({ requestType: "exchange", reason: "Size mismatch", note: "" });
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 border border-neutral-300 bg-white hover:border-black rounded-lg text-[11px] font-bold uppercase tracking-wider text-neutral-900 transition-colors"
                            >
                              <span>Return / Exchange</span>
                            </button>
                          );
                        })()}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleDownloadInvoice(order)}
                          disabled={downloadingPdfId === orderKey}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-neutral-300 bg-white hover:border-black rounded-lg text-[11px] font-bold uppercase tracking-wider text-neutral-900 transition-colors disabled:opacity-50"
                        >
                          {downloadingPdfId === orderKey ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>Invoice</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSelectedOrder(order)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-black text-white rounded-lg text-[11px] font-bold uppercase tracking-wider hover:bg-neutral-800 transition-colors"
                        >
                          <span>Details</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-3 border-t border-neutral-100">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-3 py-2 border border-neutral-300 rounded-lg text-xs font-bold uppercase tracking-wider text-neutral-800 hover:border-black disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Prev</span>
                  </button>
                  <span className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                    Page {safePage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-3 py-2 border border-neutral-300 rounded-lg text-xs font-bold uppercase tracking-wider text-neutral-800 hover:border-black disabled:opacity-40"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-12 px-4 bg-neutral-50/70 rounded-xl border border-neutral-200">
              <div className="w-12 h-12 rounded-full bg-black text-white flex items-center justify-center mx-auto mb-3.5">
                <Package className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900 mb-1.5">
                {orders.length > 0 ? "No Matching Orders" : "No Orders Yet"}
              </h3>
              <p className="text-xs text-neutral-500 mb-5 max-w-xs mx-auto">
                {orders.length > 0
                  ? "Try clearing your search or status filter."
                  : "Once you place an order, you can track delivery status and download invoices here."}
              </p>
              {orders.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("all");
                    setCurrentPage(1);
                  }}
                  className="px-5 py-2.5 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800"
                >
                  Clear Filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => router.push("/shop")}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800"
                >
                  <span>Explore Collections</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* Rich Order Details Modal */}
      {selectedOrder && (
        <OrderDetailsModal
          order={selectedOrder}
          activeUser={activeUser}
          onClose={() => setSelectedOrder(null)}
          onDownloadInvoice={handleDownloadInvoice}
          downloadingPdf={
            downloadingPdfId === (selectedOrder.orderNumber || selectedOrder.order_number || selectedOrder.id)
          }
          onReorder={handleReorder}
          reordering={reorderingId === (selectedOrder.orderNumber || selectedOrder.order_number || selectedOrder.id)}
        />
      )}

      {/* Cancel Order Confirmation Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={() => setCancelTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-neutral-200 rounded-xl p-6 max-w-md w-full shadow-xl space-y-4"
          >
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900">
              Cancel Order #{cancelTarget.orderNumber || cancelTarget.order_number}
            </h3>
            <p className="text-xs text-neutral-600 leading-relaxed">
              Only orders in <strong>pending</strong> or <strong>confirmed</strong> status can be cancelled online before dispatch.
            </p>
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1.5">
                Reason (Optional)
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                maxLength={300}
                placeholder="e.g. Ordered wrong size or want to change address"
                className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black"
              />
            </div>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                className="flex-1 px-4 py-2.5 border border-neutral-300 rounded-lg text-xs font-bold uppercase tracking-wider text-neutral-700 hover:border-black"
              >
                Keep Order
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={handleConfirmCancel}
                className="flex-1 px-4 py-2.5 bg-red-600 text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-red-700 inline-flex items-center justify-center gap-1.5"
              >
                {cancelling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm Cancel</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7-Day Return / Exchange Request Modal */}
      {returnTarget && (
        <div
          className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={() => setReturnTarget(null)}
        >
          <form
            onSubmit={handleSubmitReturn}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-neutral-200 rounded-xl p-6 max-w-md w-full shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900">
                7-Day Return / Exchange
              </h3>
              <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="p-1 text-neutral-400 hover:text-black"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-neutral-600">
              Order <strong>#{returnTarget.orderNumber || returnTarget.order_number}</strong> · Items must be unworn, unwashed, with original tags attached.
            </p>
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1.5">
                Request Type
              </label>
              <select
                value={returnForm.requestType}
                onChange={(e) => setReturnForm((prev) => ({ ...prev, requestType: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black"
              >
                <option value="exchange">Size / Item Exchange</option>
                <option value="return">Return &amp; Refund</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1.5">
                Reason
              </label>
              <select
                value={returnForm.reason}
                onChange={(e) => setReturnForm((prev) => ({ ...prev, reason: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black"
              >
                <option value="Size mismatch">Size mismatch</option>
                <option value="Manufacturing defect / stitching flaw">Manufacturing defect / stitching flaw</option>
                <option value="Wrong item or color received">Wrong item or color received</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1.5">
                Additional Note (Optional)
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={returnForm.note}
                onChange={(e) => setReturnForm((prev) => ({ ...prev, note: e.target.value }))}
                placeholder="Tell us the replacement size needed or describe the defect..."
                className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black resize-none"
              />
            </div>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={submittingReturn}
                onClick={() => setReturnTarget(null)}
                className="flex-1 px-4 py-2.5 border border-neutral-300 rounded-lg text-xs font-bold uppercase tracking-wider text-neutral-700 hover:border-black"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReturn}
                className="flex-1 px-4 py-2.5 bg-black text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-neutral-800 inline-flex items-center justify-center gap-1.5"
              >
                {submittingReturn && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Submit Request</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function OrderStatCard({ label, value, tone = "neutral" }) {
  const styles = {
    neutral: "bg-neutral-50 text-neutral-900 border-neutral-200",
    green: "bg-emerald-50 text-emerald-800 border-emerald-200",
    red: "bg-red-50 text-red-700 border-red-200",
  };
  return (
    <div className={`p-4 rounded-xl border text-center ${styles[tone] || styles.neutral}`}>
      <p className="text-2xl font-extrabold">{value}</p>
      <p className="text-[11px] font-bold uppercase tracking-wider opacity-80 mt-1">{label}</p>
    </div>
  );
}

function OrderDetailsModal({
  order,
  activeUser,
  onClose,
  onDownloadInvoice,
  downloadingPdf,
  onReorder,
  reordering,
}) {
  const rawStatus = String(order.status || order.orderStatus || "pending").toLowerCase();
  const isCancelled = rawStatus === "cancelled";
  const stepIndex = TIMELINE_STEPS.findIndex((s) => s.key === rawStatus);
  const addr = order.shipping_address || {};
  const orderNum = order.orderNumber || order.order_number || String(order.id || "").slice(0, 8).toUpperCase();

  const subtotal = Number(order.amounts?.subtotal ?? order.subtotal ?? 0);
  const shippingCost = Number(order.amounts?.shipping ?? order.shipping_cost ?? 0);
  const discount = Number(order.discount ?? 0);
  const total = Number(order.amounts?.total ?? order.total ?? 0);

  return (
    <div
      className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-neutral-200 rounded-xl p-5 sm:p-7 max-w-2xl w-full max-h-[90vh] overflow-y-auto relative shadow-xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close order details"
          className="absolute top-4 right-4 p-2 bg-neutral-100 hover:bg-neutral-200 rounded-full transition-colors"
        >
          <X className="w-4 h-4 text-neutral-800" />
        </button>

        <div className="flex items-center gap-3 pb-4 mb-5 border-b border-neutral-100 pr-10">
          <div className="w-9 h-9 rounded-lg bg-black text-white flex items-center justify-center flex-shrink-0">
            <Package className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-wider text-neutral-900">
              Order #{orderNum}
            </h2>
            <p className="text-xs text-neutral-500">
              Placed on {new Date(order.createdAt || order.created_at).toLocaleString()}
            </p>
          </div>
        </div>

        {/* Status Timeline or Cancelled Notice */}
        {isCancelled ? (
          <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
            <span>This order was cancelled.</span>
          </div>
        ) : (
          <div className="mb-6 p-4 rounded-xl bg-neutral-50 border border-neutral-200">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-3">
              Order Status Timeline
            </p>
            <div className="grid grid-cols-5 gap-2 text-center">
              {TIMELINE_STEPS.map((st, idx) => {
                const Icon = st.icon;
                const reached = stepIndex >= idx;
                return (
                  <div key={st.key} className="flex flex-col items-center gap-1.5">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center border ${
                        reached
                          ? "bg-black text-white border-black"
                          : "bg-white text-neutral-400 border-neutral-200"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider leading-tight ${
                        reached ? "text-neutral-900" : "text-neutral-400"
                      }`}
                    >
                      {st.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tracking, Payment & Delivery Address */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6 text-xs">
          <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" /> Delivery Destination
            </p>
            <p className="font-bold text-neutral-900">
              {addr.fullName || addr.recipientName || activeUser?.name || "Customer"}
            </p>
            <p className="text-neutral-700">
              {addr.address || addr.street || "Address provided at checkout"}
            </p>
            <p className="text-neutral-500">
              {[addr.thana, addr.district || addr.city, addr.division].filter(Boolean).join(", ") || "Bangladesh"}
            </p>
            {addr.phone && <p className="font-semibold text-neutral-900 pt-1">Phone: {addr.phone}</p>}
          </div>

          <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5" /> Payment &amp; Tracking
            </p>
            <p className="font-bold text-neutral-900">
              Method: {order.payment_method === "bkash" ? "bKash Mobile Payment" : "Cash on Delivery"}
            </p>
            <p className="text-neutral-700 capitalize">
              Payment Status: {order.payment_status || "unpaid"}
            </p>
            {addr.transactionId && (
              <p className="font-mono text-neutral-800">TrxID: {addr.transactionId}</p>
            )}
            <div className="pt-1">
              <Link
                href={`/orders/${orderNum}`}
                className="text-[11px] font-bold uppercase tracking-wider text-black underline"
              >
                Open Full Tracking View
              </Link>
            </div>
          </div>
        </div>

        {/* Itemized List */}
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-3 border-b border-neutral-100 pb-2">
          Items Ordered
        </h3>
        <div className="space-y-3 mb-6">
          {(order.items || []).map((item, idx) => {
            const meta = resolveOrderItemMeta(item);
            return (
              <div
                key={idx}
                className="flex justify-between items-center gap-3 py-2 border-b border-neutral-100 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={meta.image}
                    alt={meta.name}
                    className="w-12 h-12 object-cover rounded-lg border border-neutral-200 flex-shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-neutral-900 text-xs sm:text-sm truncate">{meta.name}</p>
                    <p className="text-[11px] text-neutral-500">
                      {[meta.size ? `Size: ${meta.size}` : null, meta.color ? `Color: ${meta.color}` : null]
                        .filter(Boolean)
                        .join(" • ")}
                      {meta.size || meta.color ? " • " : ""}
                      Qty: {meta.quantity} × ৳{meta.unitPrice.toLocaleString()}
                    </p>
                  </div>
                </div>
                <div className="font-bold text-neutral-900 text-sm flex-shrink-0">
                  ৳{meta.lineTotal.toLocaleString()}
                </div>
              </div>
            );
          })}
        </div>

        {/* Totals */}
        <div className="bg-neutral-50 p-4 rounded-xl space-y-2 text-xs sm:text-sm border border-neutral-200 mb-6">
          <div className="flex justify-between text-neutral-600">
            <span>Subtotal</span>
            <span>৳{subtotal.toLocaleString()}</span>
          </div>
          <div className="flex justify-between text-neutral-600">
            <span>Shipping Fee</span>
            <span>৳{shippingCost.toLocaleString()}</span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-emerald-700 font-semibold">
              <span>Discount</span>
              <span>-৳{discount.toLocaleString()}</span>
            </div>
          )}
          <div className="flex justify-between font-extrabold text-base text-neutral-900 pt-2 border-t border-neutral-200 mt-2">
            <span>Total Cost</span>
            <span>৳{total.toLocaleString()}</span>
          </div>
        </div>

        {/* Modal Actions */}
        <div className="flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            onClick={() => onReorder(order)}
            disabled={reordering}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-neutral-300 bg-white hover:border-black rounded-lg text-xs font-bold uppercase tracking-wider text-neutral-900"
          >
            {reordering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>Reorder Items</span>
          </button>
          <button
            type="button"
            onClick={() => onDownloadInvoice(order)}
            disabled={downloadingPdf}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-black hover:bg-neutral-800 text-white rounded-lg text-xs font-bold uppercase tracking-wider"
          >
            {downloadingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>Download Invoice (PDF)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
