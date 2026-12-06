"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Share2,
  Copy,
  Check,
  Users,
  Gift,
  Loader2,
  RotateCcw,
  AlertCircle,
  ExternalLink,
} from "lucide-react";

export default function ReferralsSection({
  initialReferralInfo = null,
  showToast,
  handleExpiredSession,
}) {
  const [referralCode, setReferralCode] = useState(initialReferralInfo?.referralCode || "");
  const [referralCount, setReferralCount] = useState(Number(initialReferralInfo?.referralCount || 0));
  const [referredByCode, setReferredByCode] = useState(initialReferralInfo?.referredByCode || "");
  const [referrals, setReferrals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copiedType, setCopiedType] = useState(null);
  const [origin, setOrigin] = useState("https://www.vestrowearhouse.shop");

  useEffect(() => {
    if (typeof window !== "undefined" && window.location?.origin) {
      setOrigin(window.location.origin);
    }
  }, []);

  const fetchReferrals = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/user/referrals?t=${Date.now()}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (res.status === 401) {
        if (handleExpiredSession) handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to load referral information");
      }
      setReferralCode(data.referralCode || "");
      setReferralCount(Number(data.referralCount || 0));
      setReferredByCode(data.referredByCode || "");
      setReferrals(Array.isArray(data.referrals) ? data.referrals : []);
    } catch (err) {
      setError(err.message || "Failed to load referrals.");
    } finally {
      setLoading(false);
    }
  }, [handleExpiredSession]);

  useEffect(() => {
    fetchReferrals();
  }, [fetchReferrals]);

  const referralLink = referralCode ? `${origin}/register?ref=${encodeURIComponent(referralCode)}` : "";

  const handleCopy = async (text, type) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      if (showToast) {
        showToast("success", type === "code" ? "Referral code copied!" : "Referral link copied to clipboard!");
      }
      setTimeout(() => setCopiedType(null), 2000);
    } catch (_) {
      if (showToast) showToast("error", "Could not copy automatically. Please copy the text manually.");
    }
  };

  const handleShare = async () => {
    if (!referralLink) return;
    const shareText = `Check out Vestro Wear House — join using my referral link: ${referralLink}`;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Join Vestro Wear House",
          text: "Check out Vestro Wear House — sign up using my invite link!",
          url: referralLink,
        });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }
    const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");
  };

  if (error) {
    return (
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-6">
        <div className="p-6 text-center bg-red-50/50 border border-red-200 rounded-xl">
          <AlertCircle className="w-6 h-6 text-red-600 mx-auto mb-2" />
          <p className="text-xs font-extrabold uppercase tracking-wider text-neutral-900 mb-1">
            Could Not Load Referrals
          </p>
          <p className="text-xs text-neutral-600 mb-4">{error}</p>
          <button
            type="button"
            onClick={fetchReferrals}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Main Referral Link Card */}
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-5 border-b border-neutral-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-black text-white flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900">
                Your Personal Referral Link
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Share this link with friends. Anyone who signs up through it is automatically connected to your account.
              </p>
            </div>
          </div>
          {referralCode && (
            <button
              type="button"
              onClick={() => handleCopy(referralCode, "code")}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 border border-neutral-200 text-xs font-mono font-bold text-neutral-900 transition-colors shrink-0 self-start sm:self-auto cursor-pointer"
              title="Copy referral code"
            >
              <span>CODE: {referralCode}</span>
              {copiedType === "code" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-neutral-500" />}
            </button>
          )}
        </div>

        {loading && !referralLink ? (
          <div className="flex items-center gap-2 py-4 text-xs text-neutral-500">
            <Loader2 className="w-4 h-4 animate-spin text-black" />
            <span>Generating your unique referral link...</span>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Link Input + Copy */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                readOnly
                value={referralLink}
                aria-label="Your personal referral link"
                onClick={(e) => e.currentTarget.select()}
                className="flex-1 px-3.5 py-2.5 bg-neutral-50 border border-neutral-300 rounded-lg text-xs sm:text-sm font-mono text-neutral-800 focus:outline-none focus:border-black"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(referralLink, "link")}
                  disabled={!referralLink}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {copiedType === "link" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedType === "link" ? "Copied" : "Copy Link"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  disabled={!referralLink}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-neutral-50 text-neutral-900 border border-neutral-300 text-xs font-bold uppercase tracking-wider rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
              </div>
            </div>

            {/* Quick WhatsApp Share Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] text-neutral-500">
              <span>Works for both Email Registration and Google Sign-In.</span>
              {referralLink && (
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`Shop Vestro Wear House with my invite link: ${referralLink}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-neutral-900 hover:underline uppercase tracking-wider"
                >
                  <span>Share on WhatsApp</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Stats Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-neutral-200 p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">Friends Referred</p>
          <p className="text-2xl font-extrabold text-neutral-900 mt-1 tabular-nums">{referralCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-neutral-200 p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">Your Referral Code</p>
          <p className="text-lg font-extrabold font-mono text-neutral-900 mt-1.5">{referralCode || "—"}</p>
        </div>
        <div className="bg-white rounded-xl border border-neutral-200 p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">Referred By</p>
          <p className="text-sm font-bold font-mono text-neutral-900 mt-2">
            {referredByCode || "Direct Member"}
          </p>
        </div>
      </div>

      {/* Invited People List */}
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-neutral-100">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-neutral-900" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-900">
              People Joined Via Your Link ({referrals.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={fetchReferrals}
            disabled={loading}
            className="text-xs font-bold text-neutral-600 hover:text-black inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        {loading && referrals.length === 0 ? (
          <div className="py-8 flex items-center justify-center text-xs text-neutral-500 gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-black" />
            <span>Loading referrals...</span>
          </div>
        ) : referrals.length === 0 ? (
          <div className="py-8 text-center bg-neutral-50 rounded-lg border border-dashed border-neutral-200 px-4">
            <p className="text-xs font-semibold text-neutral-700">No one has signed up with your link yet.</p>
            <p className="text-[11px] text-neutral-500 mt-1">
              Copy and share your referral link above — every signup will appear right here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-neutral-100">
            {referrals.map((item) => (
              <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-neutral-900 truncate">{item.name}</p>
                  <p className="text-[11px] text-neutral-500">
                    {item.emailMasked ? `${item.emailMasked} · ` : ""}
                    Signed up via {item.signupMethod === "google" ? "Google" : "Email"}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="inline-block px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                    Joined
                  </span>
                  {item.createdAt && (
                    <p className="text-[10px] text-neutral-400 mt-1">
                      {new Date(item.createdAt).toLocaleDateString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
