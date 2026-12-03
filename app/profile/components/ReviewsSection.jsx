"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Star, MessageSquare, CheckCircle2, RotateCcw, AlertCircle, Loader2, X, Film } from "lucide-react";
import ReviewMediaUploader from "@/app/components/ReviewMediaUploader";

export default function ReviewsSection({ showToast, handleExpiredSession }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pendingItems, setPendingItems] = useState([]);
  const [submittedReviews, setSubmittedReviews] = useState([]);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [formState, setFormState] = useState({ rating: 5, title: "", body: "", media: [] });
  const [submitting, setSubmitting] = useState(false);

  const loadReviews = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/user/reviews?t=${Date.now()}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to load reviews.");
      }
      setPendingItems(Array.isArray(data.pendingItems) ? data.pendingItems : []);
      setSubmittedReviews(Array.isArray(data.submittedReviews) ? data.submittedReviews : []);
    } catch (err) {
      setError(err.message || "Could not load your reviews.");
    } finally {
      setLoading(false);
    }
  }, [handleExpiredSession]);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!reviewTarget) return;
    if (!formState.body.trim() || formState.body.trim().length < 5) {
      showToast("error", "Please share at least a brief comment (5+ characters).");
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          productId: reviewTarget.productId,
          productSlug: reviewTarget.productSlug || undefined,
          rating: formState.rating,
          title: formState.title.trim(),
          body: formState.body.trim(),
          media: Array.isArray(formState.media) ? formState.media : [],
        }),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to submit review.");
      }
      setReviewTarget(null);
      setFormState({ rating: 5, title: "", body: "", media: [] });
      showToast("success", "Review submitted for verification.");
      await loadReviews();
    } catch (err) {
      showToast("error", err.message || "Could not submit review.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 border-b border-neutral-100">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-wider text-neutral-900">
            My Product Reviews
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            One verified review per delivered item purchased from Vestro Wear House.
          </p>
        </div>
        <button
          type="button"
          onClick={loadReviews}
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
          <p className="text-xs font-bold uppercase text-neutral-900 mb-1">Could Not Load Reviews</p>
          <p className="text-xs text-neutral-600 mb-4">{error}</p>
          <button
            type="button"
            onClick={loadReviews}
            className="px-4 py-2 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg"
          >
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="space-y-3 animate-pulse">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-24 bg-neutral-100 rounded-xl border border-neutral-200" />
          ))}
        </div>
      ) : (
        <>
          {/* Ready to Review (Delivered Orders) */}
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-700 mb-3">
              Delivered Items Eligible for Review ({pendingItems.length})
            </h3>
            {pendingItems.length > 0 ? (
              <div className="space-y-3">
                {pendingItems.map((item) => (
                  <div
                    key={`${item.orderId}-${item.productId}`}
                    className="p-4 border border-neutral-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <img
                        src={item.image}
                        alt={item.name}
                        className="w-14 h-14 object-cover rounded-lg border border-neutral-200 flex-shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-neutral-900 truncate">{item.name}</p>
                        <p className="text-[11px] text-neutral-500 mt-0.5">
                          Order #{item.orderNumber}
                          {item.size ? ` · Size: ${item.size}` : ""}
                          {item.color ? ` · Color: ${item.color}` : ""}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setReviewTarget(item);
                        setFormState({ rating: 5, title: "", body: "", media: [] });
                      }}
                      className="px-4 py-2 bg-black text-white text-[11px] font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800 transition-colors w-fit"
                    >
                      Write Review
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-5 bg-neutral-50/70 border border-neutral-200 rounded-xl text-xs text-neutral-500 text-center">
                No delivered purchases awaiting a review right now.
              </div>
            )}
          </div>

          {/* Submitted Reviews */}
          <div className="pt-4 border-t border-neutral-100">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-700 mb-3">
              My Submitted Reviews ({submittedReviews.length})
            </h3>
            {submittedReviews.length > 0 ? (
              <div className="space-y-3">
                {submittedReviews.map((rev) => (
                  <div key={rev.id} className="p-4 border border-neutral-200 rounded-xl space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={rev.productImage}
                          alt={rev.productName}
                          className="w-12 h-12 object-cover rounded-lg border border-neutral-200 flex-shrink-0"
                        />
                        <div className="min-w-0">
                          <Link
                            href={rev.productSlug ? `/product/${rev.productSlug}` : "/shop"}
                            className="text-xs sm:text-sm font-bold text-neutral-900 hover:underline truncate block"
                          >
                            {rev.productName}
                          </Link>
                          <div className="flex items-center gap-1 mt-1">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                className={`w-3.5 h-3.5 ${
                                  n <= rev.rating ? "fill-black text-black" : "text-neutral-300"
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1 flex-shrink-0">
                        <span
                          className={`text-[10px] px-2.5 py-0.5 rounded-full border font-bold uppercase tracking-wider ${
                            rev.status === "approved"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : rev.status === "rejected"
                              ? "bg-red-50 text-red-700 border-red-200"
                              : "bg-neutral-100 text-neutral-700 border-neutral-200"
                          }`}
                        >
                          {rev.status}
                        </span>
                        {rev.createdAt && (
                          <span className="text-[11px] text-neutral-400">
                            {new Date(rev.createdAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>

                    {rev.title && <p className="text-xs font-bold text-neutral-900">{rev.title}</p>}
                    {rev.body && <p className="text-xs text-neutral-600 leading-relaxed">{rev.body}</p>}
                    {Array.isArray(rev.media) && rev.media.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {rev.media.map((m, idx) => (
                          <a
                            key={idx}
                            href={m.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="relative w-14 h-14 rounded-lg overflow-hidden border border-neutral-200 bg-neutral-100 block"
                          >
                            {m.type === "video" ? (
                              <>
                                <video src={m.url} muted playsInline preload="metadata" className="w-full h-full object-cover" />
                                <span className="absolute bottom-0.5 left-0.5 px-1 py-0.5 bg-black/75 text-white rounded text-[8px] font-bold inline-flex items-center gap-0.5">
                                  <Film className="w-2.5 h-2.5" /> Video
                                </span>
                              </>
                            ) : (
                              <img src={m.url} alt="Review upload" className="w-full h-full object-cover" />
                            )}
                          </a>
                        ))}
                      </div>
                    )}
                    {rev.verifiedPurchase && (
                      <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Verified Purchase</span>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 bg-neutral-50/70 rounded-xl border border-neutral-200">
                <MessageSquare className="w-6 h-6 text-neutral-400 mx-auto mb-2" />
                <p className="text-xs text-neutral-500">You have not written any product reviews yet.</p>
              </div>
            )}
          </div>
        </>
      )}

      {/* Write Review Modal */}
      {reviewTarget && (
        <div
          className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={() => setReviewTarget(null)}
        >
          <form
            onSubmit={handleSubmitReview}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-neutral-200 rounded-xl p-6 max-w-md w-full shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900">
                Review {reviewTarget.name}
              </h3>
              <button type="button" onClick={() => setReviewTarget(null)} className="p-1 text-neutral-400 hover:text-black">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-2">
                Rating
              </label>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setFormState((prev) => ({ ...prev, rating: n }))}
                    aria-label={`${n} stars`}
                    className="p-1"
                  >
                    <Star
                      className={`w-6 h-6 ${n <= formState.rating ? "fill-black text-black" : "text-neutral-300"}`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1.5">
                Title (Optional)
              </label>
              <input
                type="text"
                maxLength={120}
                value={formState.title}
                onChange={(e) => setFormState((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="e.g. Great heavyweight cotton fit"
                className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1.5">
                Your Review <span className="text-red-600">*</span>
              </label>
              <textarea
                rows={4}
                required
                minLength={5}
                maxLength={1500}
                value={formState.body}
                onChange={(e) => setFormState((prev) => ({ ...prev, body: e.target.value }))}
                placeholder="How is the fabric quality, sizing, and stitching?"
                className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black resize-none"
              />
            </div>

            <ReviewMediaUploader
              media={formState.media}
              onChange={(nextMedia) => setFormState((prev) => ({ ...prev, media: nextMedia }))}
              disabled={submitting}
            />

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setReviewTarget(null)}
                className="flex-1 px-4 py-2.5 border border-neutral-300 rounded-lg text-xs font-bold uppercase tracking-wider text-neutral-700 hover:border-black"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 px-4 py-2.5 bg-black text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-neutral-800 inline-flex items-center justify-center gap-1.5"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Submit Review</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
