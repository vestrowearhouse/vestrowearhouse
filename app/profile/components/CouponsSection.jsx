"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Tag, Copy, Check, RotateCcw, AlertCircle, ArrowRight } from "lucide-react";

export default function CouponsSection({ showToast, handleExpiredSession }) {
  const router = useRouter();
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copiedCode, setCopiedCode] = useState("");

  const loadCoupons = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/user/coupons?t=${Date.now()}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to load coupons.");
      }
      setCoupons(Array.isArray(data.coupons) ? data.coupons : []);
    } catch (err) {
      setError(err.message || "Could not load coupons.");
    } finally {
      setLoading(false);
    }
  }, [handleExpiredSession]);

  useEffect(() => {
    loadCoupons();
  }, [loadCoupons]);

  const handleCopy = (code) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code);
      setCopiedCode(code);
      showToast("success", `Coupon code ${code} copied to clipboard.`);
      setTimeout(() => setCopiedCode(""), 2200);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 mb-6 border-b border-neutral-100">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-wider text-neutral-900">
            My Coupons
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Active discount codes verified for use at Vestro Wear House checkout.
          </p>
        </div>
        <button
          type="button"
          onClick={loadCoupons}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-neutral-200 rounded-lg text-xs font-bold uppercase tracking-wider text-neutral-700 hover:border-black w-fit"
        >
          <RotateCcw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error ? (
        <div className="p-6 text-center bg-red-50/50 border border-red-200 rounded-xl">
          <AlertCircle className="w-6 h-6 text-red-600 mx-auto mb-2" />
          <p className="text-xs font-bold uppercase text-neutral-900 mb-1">Could Not Load Coupons</p>
          <p className="text-xs text-neutral-600 mb-4">{error}</p>
          <button
            type="button"
            onClick={loadCoupons}
            className="px-4 py-2 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg"
          >
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 animate-pulse">
          {[...Array(2)].map((_, i) => (
            <div key={i} className="h-32 bg-neutral-100 rounded-xl border border-neutral-200" />
          ))}
        </div>
      ) : coupons.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {coupons.map((c) => (
            <div
              key={c.id}
              className="p-4 border border-neutral-200 rounded-xl bg-neutral-50/60 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-sm font-extrabold uppercase tracking-widest px-3 py-1 bg-black text-white rounded-md">
                    <Tag className="w-3.5 h-3.5" />
                    <span>{c.code}</span>
                  </span>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                      c.isEligible
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-neutral-100 text-neutral-500 border-neutral-200"
                    }`}
                  >
                    {c.isEligible ? "Eligible" : "Used"}
                  </span>
                </div>

                <p className="text-sm font-extrabold text-neutral-900">
                  {c.discount_type === "percentage"
                    ? `${c.discount_value}% Off`
                    : `৳${c.discount_value.toLocaleString()} Off`}
                </p>
                <div className="text-xs text-neutral-600 mt-1 space-y-0.5">
                  {c.min_order_amount > 0 && <p>Min order: ৳{c.min_order_amount.toLocaleString()}</p>}
                  {c.max_discount_amount && <p>Up to ৳{c.max_discount_amount.toLocaleString()} discount</p>}
                  {c.end_date && (
                    <p>Valid until {new Date(c.end_date).toLocaleDateString("en-GB")}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-neutral-200/80">
                <button
                  type="button"
                  onClick={() => handleCopy(c.code)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-neutral-300 bg-white hover:border-black rounded-lg text-[11px] font-bold uppercase tracking-wider text-neutral-900 transition-colors"
                >
                  {copiedCode === c.code ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode === c.code ? "Copied" : "Copy Code"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => router.push("/shop")}
                  className="text-[11px] font-bold uppercase tracking-wider text-neutral-800 hover:underline inline-flex items-center gap-1"
                >
                  <span>Shop Now</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-12 px-4 bg-neutral-50/70 rounded-xl border border-neutral-200">
          <div className="w-12 h-12 rounded-full bg-black text-white flex items-center justify-center mx-auto mb-3.5">
            <Tag className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900 mb-1.5">
            No Active Coupons Right Now
          </h3>
          <p className="text-xs text-neutral-500 mb-5 max-w-xs mx-auto">
            Check back during new seasonal drops or promotions for eligible coupon codes.
          </p>
          <button
            type="button"
            onClick={() => router.push("/shop")}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800"
          >
            <span>Explore Store</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
