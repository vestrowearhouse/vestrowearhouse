"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Mail,
  ShieldCheck,
  Monitor,
  LogOut,
  Trash2,
  RotateCcw,
} from "lucide-react";

const ACTIVE_ORDER_STATUSES = new Set(["pending", "confirmed", "processing", "shipped"]);

export default function SettingsSection({
  activeUser,
  orders = [],
  fetchProfileData,
  checkAuth,
  showToast,
  handleExpiredSession,
}) {
  const isSocialLogin = Boolean(activeUser?.isSocialLogin);

  // Password Change / Set State
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [showPwd, setShowPwd] = useState({ current: false, next: false, confirm: false });
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState({ type: "", text: "" });

  // Verified Email Change State
  const [emailStep, setEmailStep] = useState(0); // 0 closed, 1 enter newEmail + re-auth, 2 enter OTP
  const [emailForm, setEmailForm] = useState({
    newEmail: "",
    currentPassword: "",
    confirmPhrase: "",
    otp: "",
  });
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailMsg, setEmailMsg] = useState({ type: "", text: "" });

  // Login Activity & Global Logout State
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsData, setSessionsData] = useState({ lastLogin: null, activity: [] });
  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);

  // Safe Account Deletion State
  const [deleteStep, setDeleteStep] = useState(0); // 0 idle, 1 re-auth form, 2 OTP confirmation
  const [deleteAuth, setDeleteAuth] = useState({ currentPassword: "", confirmPhrase: "", otp: "" });
  const [deleteLoading, setDeleteLoading] = useState(false);

  const activeOrdersCount = orders.filter((o) =>
    ACTIVE_ORDER_STATUSES.has(String(o.status || o.orderStatus || "pending").toLowerCase())
  ).length;

  const loadLoginActivity = useCallback(async () => {
    try {
      setSessionsLoading(true);
      const res = await fetch(`/api/auth/sessions?t=${Date.now()}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setSessionsData({
          lastLogin: data.lastLogin || null,
          activity: Array.isArray(data.activity) ? data.activity : [],
        });
      }
    } catch (_) {
    } finally {
      setSessionsLoading(false);
    }
  }, [handleExpiredSession]);

  useEffect(() => {
    loadLoginActivity();
  }, [loadLoginActivity]);

  // 1. Password Submit (Change for password accounts / Set for social accounts)
  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordMsg({ type: "", text: "" });

    if (passwordForm.newPassword.length < 6) {
      setPasswordMsg({ type: "error", text: "New password must be at least 6 characters long." });
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordMsg({ type: "error", text: "New passwords do not match." });
      return;
    }
    if (!isSocialLogin && !passwordForm.currentPassword) {
      setPasswordMsg({ type: "error", text: "Current password is required." });
      return;
    }

    try {
      setPasswordLoading(true);
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...passwordForm,
          mode: isSocialLogin ? "set" : "change",
        }),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPasswordMsg({ type: "error", text: data.error || "Failed to update password." });
        return;
      }

      setPasswordMsg({ type: "success", text: data.message });
      showToast("success", data.message);
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      if (fetchProfileData) await fetchProfileData();
      setTimeout(() => {
        setPasswordOpen(false);
        setPasswordMsg({ type: "", text: "" });
      }, 1500);
    } catch (_) {
      setPasswordMsg({ type: "error", text: "Network error. Please try again." });
    } finally {
      setPasswordLoading(false);
    }
  };

  // 2. Request Email Change Code
  const handleRequestEmailChange = async (e) => {
    e.preventDefault();
    setEmailMsg({ type: "", text: "" });
    try {
      setEmailLoading(true);
      const res = await fetch("/api/auth/email-change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "request",
          newEmail: emailForm.newEmail.trim(),
          currentPassword: emailForm.currentPassword,
          confirmPhrase: emailForm.confirmPhrase.trim(),
        }),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setEmailMsg({ type: "error", text: data.error || "Unable to send verification code." });
        return;
      }
      setEmailStep(2);
      setEmailMsg({ type: "success", text: data.message });
      showToast("info", data.message);
    } catch (_) {
      setEmailMsg({ type: "error", text: "Network error. Please try again." });
    } finally {
      setEmailLoading(false);
    }
  };

  // 3. Confirm Email Change OTP
  const handleConfirmEmailChange = async (e) => {
    e.preventDefault();
    setEmailMsg({ type: "", text: "" });
    try {
      setEmailLoading(true);
      const res = await fetch("/api/auth/email-change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "confirm",
          otp: emailForm.otp.trim(),
        }),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setEmailMsg({ type: "error", text: data.error || "Verification failed." });
        return;
      }
      setEmailStep(0);
      setEmailForm({ newEmail: "", currentPassword: "", confirmPhrase: "", otp: "" });
      setEmailMsg({ type: "", text: "" });
      showToast("success", "Account email updated successfully.");
      if (fetchProfileData) await fetchProfileData();
      if (checkAuth) await checkAuth();
    } catch (_) {
      setEmailMsg({ type: "error", text: "Network error. Please try again." });
    } finally {
      setEmailLoading(false);
    }
  };

  // 4. Log out from all devices
  const handleLogoutAllDevices = async () => {
    try {
      setLoggingOutAll(true);
      const res = await fetch("/api/auth/sessions", {
        method: "POST",
        credentials: "include",
      });
      if (res.ok) {
        try {
          localStorage.removeItem("currentUser");
        } catch (_) {}
        showToast("success", "All devices have been logged out.");
        window.location.href = "/login?redirect=/profile/settings";
      } else {
        showToast("error", "Could not sign out all sessions.");
      }
    } catch (_) {
      showToast("error", "Network error. Please try again.");
    } finally {
      setLoggingOutAll(false);
    }
  };

  // 5. Request Account Deletion OTP (with Re-authentication & Active Order Guard)
  const handleRequestDeleteOtp = async (e) => {
    e.preventDefault();
    try {
      setDeleteLoading(true);
      const res = await fetch("/api/auth/request-delete-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          currentPassword: deleteAuth.currentPassword,
          confirmPhrase: deleteAuth.confirmPhrase,
        }),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("error", data.error || "Unable to verify deletion request.");
        return;
      }
      setDeleteStep(2);
      showToast("info", data.message || "Verification code sent to your email.");
    } catch (_) {
      showToast("error", "Network error. Please try again.");
    } finally {
      setDeleteLoading(false);
    }
  };

  // 6. Confirm Permanent Account Deletion
  const handleConfirmDelete = async (e) => {
    e.preventDefault();
    try {
      setDeleteLoading(true);
      const res = await fetch("/api/auth/confirm-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ otp: deleteAuth.otp.trim() }),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("error", data.error || "Invalid verification code.");
        return;
      }
      try {
        localStorage.removeItem("currentUser");
      } catch (_) {}
      showToast("success", "Your account has been permanently deleted.");
      window.location.href = "/";
    } catch (_) {
      showToast("error", "Network error. Please try again.");
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Password / Social Login Security */}
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-100">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-wider text-neutral-900">
                Sign-In &amp; Password
              </h2>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border border-neutral-300 bg-neutral-100 text-neutral-800">
                {isSocialLogin ? "Google Social Account" : "Email & Password"}
              </span>
            </div>
            <p className="text-xs text-neutral-500 mt-1">
              {isSocialLogin
                ? "Your account signs in securely through Google. You can also set a backup password below if desired."
                : "Update your password periodically to keep your account protected."}
            </p>
          </div>
          {!passwordOpen && (
            <button
              type="button"
              onClick={() => {
                setPasswordOpen(true);
                setPasswordMsg({ type: "", text: "" });
              }}
              className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white bg-black rounded-lg hover:bg-neutral-800 transition-colors inline-flex items-center gap-2 w-fit"
            >
              <KeyRound className="w-4 h-4" />
              <span>{isSocialLogin ? "Set Password" : "Change Password"}</span>
            </button>
          )}
        </div>

        {passwordOpen && (
          <form onSubmit={handlePasswordSubmit} className="p-5 bg-neutral-50 border border-neutral-200 rounded-xl space-y-4">
            {passwordMsg.text && (
              <StatusBanner type={passwordMsg.type} text={passwordMsg.text} />
            )}

            {!isSocialLogin && (
              <PasswordInput
                label="Current Password"
                value={passwordForm.currentPassword}
                show={showPwd.current}
                onToggle={() => setShowPwd((p) => ({ ...p, current: !p.current }))}
                onChange={(v) => setPasswordForm((p) => ({ ...p, currentPassword: v }))}
                placeholder="Enter current password"
                required
              />
            )}

            <PasswordInput
              label="New Password"
              value={passwordForm.newPassword}
              show={showPwd.next}
              onToggle={() => setShowPwd((p) => ({ ...p, next: !p.next }))}
              onChange={(v) => setPasswordForm((p) => ({ ...p, newPassword: v }))}
              placeholder="At least 6 characters"
              required
              minLength={6}
            />

            <PasswordInput
              label="Confirm New Password"
              value={passwordForm.confirmPassword}
              show={showPwd.confirm}
              onToggle={() => setShowPwd((p) => ({ ...p, confirm: !p.confirm }))}
              onChange={(v) => setPasswordForm((p) => ({ ...p, confirmPassword: v }))}
              placeholder="Re-enter new password"
              required
              minLength={6}
            />

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="submit"
                disabled={passwordLoading}
                className="px-5 py-2.5 bg-black hover:bg-neutral-800 text-white rounded-lg text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {passwordLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSocialLogin ? "Save Password" : "Update Password"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPasswordOpen(false);
                  setPasswordMsg({ type: "", text: "" });
                }}
                className="px-4 py-2.5 bg-white border border-neutral-300 text-neutral-700 rounded-lg text-xs font-bold uppercase tracking-wider hover:border-black"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {/* 2. Verified Email Change */}
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-100">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-wider text-neutral-900">
              Email Address
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Current email: <strong className="text-neutral-900">{activeUser?.email}</strong>
            </p>
          </div>
          {emailStep === 0 && (
            <button
              type="button"
              onClick={() => {
                setEmailStep(1);
                setEmailMsg({ type: "", text: "" });
              }}
              className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-neutral-900 bg-white border border-neutral-300 rounded-lg hover:border-black transition-colors inline-flex items-center gap-2 w-fit"
            >
              <Mail className="w-4 h-4" />
              <span>Change Email</span>
            </button>
          )}
        </div>

        {emailStep === 1 && (
          <form onSubmit={handleRequestEmailChange} className="p-5 bg-neutral-50 border border-neutral-200 rounded-xl space-y-4">
            {emailMsg.text && <StatusBanner type={emailMsg.type} text={emailMsg.text} />}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-neutral-700 mb-1.5">
                New Email Address <span className="text-red-600">*</span>
              </label>
              <input
                type="email"
                required
                value={emailForm.newEmail}
                onChange={(e) => setEmailForm((p) => ({ ...p, newEmail: e.target.value }))}
                placeholder="new@example.com"
                className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black"
              />
            </div>

            {isSocialLogin ? (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-neutral-700 mb-1.5">
                  Type CONFIRM to Authorize <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={emailForm.confirmPhrase}
                  onChange={(e) => setEmailForm((p) => ({ ...p, confirmPhrase: e.target.value }))}
                  placeholder="CONFIRM"
                  className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm font-mono focus:outline-none focus:border-black"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-neutral-700 mb-1.5">
                  Current Password <span className="text-red-600">*</span>
                </label>
                <input
                  type="password"
                  required
                  value={emailForm.currentPassword}
                  onChange={(e) => setEmailForm((p) => ({ ...p, currentPassword: e.target.value }))}
                  placeholder="Verify current password"
                  className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black"
                />
              </div>
            )}

            <div className="flex flex-wrap gap-2.5">
              <button
                type="submit"
                disabled={emailLoading}
                className="px-5 py-2.5 bg-black text-white rounded-lg text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {emailLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Send Verification Code</span>
              </button>
              <button
                type="button"
                onClick={() => setEmailStep(0)}
                className="px-4 py-2.5 bg-white border border-neutral-300 text-neutral-700 rounded-lg text-xs font-bold uppercase tracking-wider hover:border-black"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {emailStep === 2 && (
          <form onSubmit={handleConfirmEmailChange} className="p-5 bg-neutral-50 border border-neutral-200 rounded-xl space-y-4">
            {emailMsg.text && <StatusBanner type={emailMsg.type} text={emailMsg.text} />}
            <p className="text-xs text-neutral-700">
              Enter the 6-digit code sent to <strong>{emailForm.newEmail}</strong> to finalize updating your login email.
            </p>
            <input
              type="text"
              maxLength={6}
              required
              value={emailForm.otp}
              onChange={(e) => setEmailForm((p) => ({ ...p, otp: e.target.value }))}
              placeholder="6-digit code"
              className="w-full max-w-xs px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm font-mono tracking-widest text-center font-bold focus:outline-none focus:border-black"
            />
            <div className="flex flex-wrap gap-2.5">
              <button
                type="submit"
                disabled={emailLoading}
                className="px-5 py-2.5 bg-black text-white rounded-lg text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {emailLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Verify &amp; Save Email</span>
              </button>
              <button
                type="button"
                onClick={() => setEmailStep(1)}
                className="px-4 py-2.5 bg-white border border-neutral-300 text-neutral-700 rounded-lg text-xs font-bold uppercase tracking-wider hover:border-black"
              >
                Back
              </button>
            </div>
          </form>
        )}
      </div>

      {/* 3. Login Activity & Log Out From All Devices */}
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-100">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-wider text-neutral-900">
              Login Activity &amp; Sessions
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Review recent sign-ins and revoke access on any signed-in browsers or devices.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadLoginActivity}
              disabled={sessionsLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-neutral-200 rounded-lg text-xs font-bold uppercase tracking-wider text-neutral-700 hover:border-black"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${sessionsLoading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setLogoutAllOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log out all devices</span>
            </button>
          </div>
        </div>

        {sessionsLoading ? (
          <div className="space-y-2.5 animate-pulse">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-14 bg-neutral-100 rounded-lg" />
            ))}
          </div>
        ) : sessionsData.activity.length > 0 ? (
          <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl overflow-hidden">
            {sessionsData.activity.map((item) => (
              <div key={item.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-neutral-100 border border-neutral-200 flex items-center justify-center flex-shrink-0">
                    <Monitor className="w-4 h-4 text-neutral-800" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-neutral-900">
                      {item.method} · {item.device}
                    </p>
                    <p className="text-[11px] text-neutral-500">IP: {item.ip}</p>
                  </div>
                </div>
                <span className="text-[11px] text-neutral-500">
                  {item.timestamp ? new Date(item.timestamp).toLocaleString() : ""}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 text-xs text-neutral-600 flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-neutral-800 flex-shrink-0" />
            <span>
              Last sign-in:{" "}
              <strong>
                {sessionsData.lastLogin || activeUser?.lastLogin
                  ? new Date(sessionsData.lastLogin || activeUser.lastLogin).toLocaleString()
                  : "Current active session"}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* 4. Danger Zone — Account Deletion with Retention Notice */}
      <div className="bg-white rounded-xl border border-red-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-red-600 text-xs font-extrabold uppercase tracking-wider mb-1.5">
            Danger Zone — Delete Account
          </h3>
          <p className="text-xs text-neutral-600 leading-relaxed max-w-2xl">
            Deleting your account permanently removes your profile access and personal preferences.{" "}
            <strong>Retention policy:</strong> accounts with active orders (pending, confirmed, processing, or shipped) cannot be deleted until orders complete, and historical order/invoice records are retained with your personal details anonymized.
          </p>
        </div>

        {activeOrdersCount > 0 && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
            <span>
              Account deletion is currently paused because you have {activeOrdersCount} active order(s) in progress.
            </span>
          </div>
        )}

        {deleteStep === 0 && (
          <button
            type="button"
            disabled={activeOrdersCount > 0}
            onClick={() => {
              setDeleteStep(1);
              setDeleteAuth({ currentPassword: "", confirmPhrase: "", otp: "" });
            }}
            className="px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-2"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete Account Permanently</span>
          </button>
        )}

        {deleteStep === 1 && (
          <form onSubmit={handleRequestDeleteOtp} className="p-5 border border-red-200 bg-red-50/70 rounded-xl max-w-md space-y-4">
            <p className="text-xs font-extrabold uppercase tracking-wider text-red-900">
              Step 1: Re-authenticate to Continue
            </p>
            {isSocialLogin ? (
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-red-800 block mb-1.5">
                  Type DELETE MY ACCOUNT <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={deleteAuth.confirmPhrase}
                  onChange={(e) => setDeleteAuth((p) => ({ ...p, confirmPhrase: e.target.value }))}
                  placeholder="DELETE MY ACCOUNT"
                  className="w-full px-3.5 py-2.5 bg-white border border-red-300 rounded-lg text-sm font-mono focus:outline-none focus:border-red-600"
                />
              </div>
            ) : (
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-red-800 block mb-1.5">
                  Enter Your Current Password <span className="text-red-600">*</span>
                </label>
                <input
                  type="password"
                  required
                  value={deleteAuth.currentPassword}
                  onChange={(e) => setDeleteAuth((p) => ({ ...p, currentPassword: e.target.value }))}
                  placeholder="Current password"
                  className="w-full px-3.5 py-2.5 bg-white border border-red-300 rounded-lg text-sm focus:outline-none focus:border-red-600"
                />
              </div>
            )}
            <div className="flex gap-2.5">
              <button
                type="submit"
                disabled={deleteLoading}
                className="px-4 py-2.5 bg-red-600 text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-red-700 inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {deleteLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Send 6-Digit Code</span>
              </button>
              <button
                type="button"
                onClick={() => setDeleteStep(0)}
                className="px-4 py-2.5 bg-white border border-neutral-300 text-neutral-700 text-xs font-bold uppercase tracking-wider rounded-lg hover:border-black"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {deleteStep === 2 && (
          <form onSubmit={handleConfirmDelete} className="p-5 border border-red-200 bg-red-50/70 rounded-xl max-w-md space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-wider text-red-900">
              Step 2: Final Confirmation
            </p>
            <p className="text-xs text-red-800 leading-relaxed">
              Enter the 6-digit verification code sent to <strong>{activeUser?.email}</strong> to permanently delete your account.
            </p>
            <input
              type="text"
              required
              maxLength={6}
              value={deleteAuth.otp}
              onChange={(e) => setDeleteAuth((p) => ({ ...p, otp: e.target.value }))}
              placeholder="6-digit code"
              className="w-full px-3 py-2.5 border border-red-300 rounded-lg text-sm font-mono tracking-widest text-center font-bold bg-white focus:outline-none focus:border-red-600"
            />
            <div className="flex gap-2.5">
              <button
                type="submit"
                disabled={deleteLoading || !deleteAuth.otp.trim()}
                className="flex-1 px-4 py-2.5 bg-red-600 text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-red-700 inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                {deleteLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Permanently Delete</span>
              </button>
              <button
                type="button"
                onClick={() => setDeleteStep(0)}
                className="px-4 py-2.5 bg-white border border-neutral-300 text-neutral-700 text-xs font-bold uppercase tracking-wider rounded-lg hover:border-black"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Global Logout Modal */}
      {logoutAllOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={() => setLogoutAllOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-neutral-200 rounded-xl p-6 max-w-sm w-full shadow-xl space-y-4"
          >
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900">
              Log Out From All Devices?
            </h3>
            <p className="text-xs text-neutral-600 leading-relaxed">
              This will immediately sign out your account from all browsers and phones, including this device.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={loggingOutAll}
                onClick={() => setLogoutAllOpen(false)}
                className="flex-1 px-4 py-2.5 border border-neutral-300 rounded-lg text-xs font-bold uppercase tracking-wider text-neutral-700 hover:border-black"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loggingOutAll}
                onClick={handleLogoutAllDevices}
                className="flex-1 px-4 py-2.5 bg-red-600 text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-red-700 inline-flex items-center justify-center gap-1.5"
              >
                {loggingOutAll && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Log Out All</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBanner({ type, text }) {
  return (
    <div
      className={`p-3 rounded-lg text-xs font-semibold flex items-center gap-2 border ${
        type === "success"
          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
          : "bg-red-50 text-red-700 border-red-200"
      }`}
    >
      {type === "success" ? (
        <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
      ) : (
        <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
      )}
      <span>{text}</span>
    </div>
  );
}

function PasswordInput({ label, value, show, onToggle, onChange, placeholder, required, minLength }) {
  return (
    <div>
      <label className="block text-xs font-bold uppercase tracking-wider text-neutral-700 mb-1.5">
        {label} <span className="text-red-600">*</span>
      </label>
      <div className="relative">
        <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          required={required}
          minLength={minLength}
          className="w-full pl-9 pr-10 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black"
        />
        <button
          type="button"
          onClick={onToggle}
          aria-label={`Toggle ${label}`}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-black"
        >
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}
