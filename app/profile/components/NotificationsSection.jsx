"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  AlertTriangle,
  Star,
  CheckCheck,
  RotateCcw,
  AlertCircle,
  Trash2,
  TrendingDown,
  PackageCheck,
  ArrowRight,
  SlidersHorizontal,
} from "lucide-react";

export default function NotificationsSection({
  notifications = [],
  setNotifications,
  preferences,
  setPreferences,
  loadingNotifications,
  notificationsError,
  fetchNotifications,
  markNotificationAsRead,
  showToast,
  handleExpiredSession,
}) {
  const router = useRouter();
  const [filter, setFilter] = useState("all"); // all | order | offer
  const [markingAll, setMarkingAll] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [loadingAlerts, setLoadingAlerts] = useState(true);
  const [removingAlertKey, setRemovingAlertKey] = useState(null);

  const loadAlerts = useCallback(async () => {
    try {
      setLoadingAlerts(true);
      const res = await fetch(`/api/user/alerts?t=${Date.now()}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setAlerts(Array.isArray(data.alerts) ? data.alerts : []);
      }
    } catch (_) {
    } finally {
      setLoadingAlerts(false);
    }
  }, [handleExpiredSession]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleMarkAllRead = async () => {
    try {
      setMarkingAll(true);
      const res = await fetch("/api/user/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ markAllRead: true }),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      if (!res.ok) throw new Error("Failed to mark all notifications read.");
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      showToast("success", "All notifications marked as read.");
    } catch (err) {
      showToast("error", err.message || "Could not mark all read.");
    } finally {
      setMarkingAll(false);
    }
  };

  const handleTogglePreference = async (key) => {
    const nextPrefs = {
      ...preferences,
      [key]: !preferences?.[key],
    };
    setPreferences(nextPrefs);
    try {
      setSavingPrefs(true);
      const res = await fetch("/api/user/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ preferences: nextPrefs }),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      if (!res.ok) throw new Error("Failed to save preferences.");
      showToast("success", "Notification preference saved.");
    } catch (err) {
      setPreferences(preferences);
      showToast("error", err.message || "Could not save preference.");
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleOptOutAlert = async (productId, alertType) => {
    const key = `${productId}-${alertType}`;
    try {
      setRemovingAlertKey(key);
      const res = await fetch(
        `/api/user/alerts?productId=${encodeURIComponent(productId)}&alertType=${encodeURIComponent(alertType)}`,
        { method: "DELETE", credentials: "include" }
      );
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      if (!res.ok) throw new Error("Failed to remove alert.");
      setAlerts((prev) => prev.filter((a) => !(a.productId === productId && a.alertType === alertType)));
      showToast("info", "Product alert removed.");
    } catch (err) {
      showToast("error", err.message || "Could not remove alert.");
    } finally {
      setRemovingAlertKey(null);
    }
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const filteredNotifications = notifications.filter((n) => {
    if (filter === "all") return true;
    const cat = n.category || (n.type === "event" ? "offer" : "order");
    return cat === filter;
  });

  return (
    <div className="space-y-6">
      {/* Notifications List */}
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 mb-5 border-b border-neutral-100">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-wider text-neutral-900">
              Notifications
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Real-time order updates and store drop announcements.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs bg-neutral-100 border border-neutral-200 text-neutral-900 px-3 py-1.5 rounded-full font-bold uppercase tracking-wider">
              {unreadCount} Unread
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-black text-white rounded-lg text-[11px] font-bold uppercase tracking-wider hover:bg-neutral-800 disabled:opacity-50"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-2 mb-5 overflow-x-auto pb-1">
          {[
            { key: "all", label: "All" },
            { key: "order", label: "Orders" },
            { key: "offer", label: "Offers" },
          ].map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={() => setFilter(pill.key)}
              className={`px-3.5 py-2 rounded-lg text-[11px] font-bold uppercase tracking-wider border whitespace-nowrap transition-colors ${
                filter === pill.key
                  ? "bg-black text-white border-black"
                  : "bg-white text-neutral-700 border-neutral-200 hover:border-black"
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {notificationsError ? (
          <div className="p-6 text-center bg-red-50/50 border border-red-200 rounded-xl">
            <AlertCircle className="w-6 h-6 text-red-600 mx-auto mb-2" />
            <p className="text-xs font-bold uppercase text-neutral-900 mb-1">Could Not Load Notifications</p>
            <p className="text-xs text-neutral-600 mb-4">{notificationsError}</p>
            <button
              type="button"
              onClick={fetchNotifications}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : loadingNotifications ? (
          <div className="space-y-3 animate-pulse">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-20 bg-neutral-100 rounded-xl border border-neutral-200" />
            ))}
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="text-center py-10 px-4 bg-neutral-50/70 rounded-xl border border-neutral-200">
            <Bell className="w-6 h-6 text-neutral-400 mx-auto mb-2" />
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-800 mb-1">No Notifications</p>
            <p className="text-xs text-neutral-500 mb-4">
              {filter === "all" ? "You have no notifications yet." : `No ${filter} notifications right now.`}
            </p>
            <button
              type="button"
              onClick={() => router.push("/shop")}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg"
            >
              <span>Continue Shopping</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredNotifications.map((notification) => (
              <div
                key={notification.id}
                onClick={() => markNotificationAsRead(notification.id, notification.is_read)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    markNotificationAsRead(notification.id, notification.is_read);
                  }
                }}
                className={`p-4 rounded-xl border transition-colors cursor-pointer relative overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black ${
                  notification.is_read ? "bg-white border-neutral-200" : "bg-neutral-50 border-neutral-300"
                }`}
              >
                {!notification.is_read && <div className="absolute left-0 top-0 bottom-0 w-1 bg-black" />}
                <div className="flex gap-3.5">
                  <div
                    className={`mt-0.5 flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center border ${
                      notification.type === "alert"
                        ? "bg-red-50 text-red-600 border-red-200"
                        : "bg-neutral-100 text-neutral-900 border-neutral-200"
                    }`}
                  >
                    {notification.type === "alert" || notification.type === "warning" ? (
                      <AlertTriangle className="w-4 h-4" />
                    ) : notification.type === "event" ? (
                      <Star className="w-4 h-4" />
                    ) : (
                      <Bell className="w-4 h-4" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start gap-3 mb-1">
                      <h4 className={`text-sm font-bold ${notification.is_read ? "text-neutral-700" : "text-neutral-900"}`}>
                        {notification.title}
                      </h4>
                      <span className="text-[11px] text-neutral-500 whitespace-nowrap">
                        {new Date(notification.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <p className={`text-xs leading-relaxed ${notification.is_read ? "text-neutral-500" : "text-neutral-700"}`}>
                      {notification.message}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Price Drop & Back in Stock Subscriptions */}
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
        <div className="pb-4 mb-5 border-b border-neutral-100 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900">
              Price Drop &amp; Back in Stock Alerts
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Subscribe on any product page and manage your active product alerts here.
            </p>
          </div>
          <span className="text-xs font-bold uppercase px-2.5 py-1 rounded-full bg-neutral-100 border border-neutral-200">
            {alerts.length} Active
          </span>
        </div>

        {loadingAlerts ? (
          <div className="h-20 bg-neutral-100 rounded-xl animate-pulse" />
        ) : alerts.length > 0 ? (
          <div className="space-y-3">
            {alerts.map((alert) => {
              const key = `${alert.productId}-${alert.alertType}`;
              return (
                <div
                  key={key}
                  className="p-3.5 border border-neutral-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={alert.image}
                      alt={alert.name}
                      className="w-12 h-12 rounded-lg object-cover border border-neutral-200 flex-shrink-0"
                    />
                    <div className="min-w-0">
                      <Link
                        href={alert.slug ? `/product/${alert.slug}` : "/shop"}
                        className="text-xs sm:text-sm font-bold text-neutral-900 hover:underline truncate block"
                      >
                        {alert.name}
                      </Link>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px]">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-100 border border-neutral-200 font-semibold text-neutral-800">
                          {alert.alertType === "price_drop" ? (
                            <>
                              <TrendingDown className="w-3 h-3" /> Price Drop (from ৳{alert.initialPrice.toLocaleString()})
                            </>
                          ) : (
                            <>
                              <PackageCheck className="w-3 h-3" /> Back in Stock
                            </>
                          )}
                        </span>
                        {alert.triggered && (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 font-bold text-emerald-700">
                            {alert.alertType === "price_drop"
                              ? `Dropped to ৳${alert.currentPrice.toLocaleString()}`
                              : "Available Now"}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={removingAlertKey === key}
                    onClick={() => handleOptOutAlert(alert.productId, alert.alertType)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-[11px] font-bold uppercase tracking-wider w-fit"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Opt Out</span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-6 text-center bg-neutral-50/70 rounded-xl border border-neutral-200 text-xs text-neutral-500">
            No active product alerts. Open any item in the shop and click <strong>Notify Price Drop</strong> or <strong>Notify Back in Stock</strong>.
          </div>
        )}
      </div>

      {/* Notification Preferences */}
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
        <div className="flex items-center gap-2 pb-4 mb-4 border-b border-neutral-100">
          <SlidersHorizontal className="w-4 h-4 text-neutral-800" />
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900">
            Notification Preferences
          </h3>
        </div>

        <div className="divide-y divide-neutral-100">
          {[
            { key: "orderUpdates", label: "Order & Delivery Updates", desc: "Order confirmations, dispatch updates, and courier alerts." },
            { key: "promotions", label: "Offers & New Drops", desc: "Seasonal collections and eligible coupon announcements." },
            { key: "priceDrops", label: "Price Drop Alerts", desc: "Notify me when subscribed items drop in price." },
            { key: "backInStock", label: "Back in Stock Alerts", desc: "Notify me when out-of-stock sizes restock." },
          ].map((pref) => {
            const enabled = Boolean(preferences?.[pref.key] ?? true);
            return (
              <div key={pref.key} className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs sm:text-sm font-bold text-neutral-900">{pref.label}</p>
                  <p className="text-xs text-neutral-500">{pref.desc}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  disabled={savingPrefs}
                  onClick={() => handleTogglePreference(pref.key)}
                  className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black ${
                    enabled ? "bg-black" : "bg-neutral-200"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                      enabled ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
