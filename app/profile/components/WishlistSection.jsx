"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Heart, ShoppingBag, Trash2, Eye, ArrowRight, Loader2, Clock } from "lucide-react";

export default function WishlistSection({
  wishlist = [],
  removeFromWishlist,
  addToCart,
  showToast,
}) {
  const router = useRouter();
  const [movingId, setMovingId] = useState(null);
  const [removingId, setRemovingId] = useState(null);
  const [recentlyViewed, setRecentlyViewed] = useState([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("vestro_recently_viewed");
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        setRecentlyViewed(parsed.slice(0, 8));
      }
    } catch (_) {}
  }, []);

  const handleMoveToBag = async (item) => {
    const pid = item.id || item._id;
    if (!pid) return;
    try {
      setMovingId(pid);
      const cartRes = await addToCart(
        {
          id: pid,
          _id: pid,
          name: item.name,
          slug: item.slug,
          price: item.price,
          sellingPrice: item.salePrice || item.price,
          featuredImage: item.image,
          images: item.image ? [item.image] : [],
        },
        1
      );
      if (cartRes && cartRes.success === false) {
        throw new Error(cartRes.message || "Could not add item to bag.");
      }
      const removeRes = await removeFromWishlist(pid);
      if (removeRes && removeRes.success === false) {
        throw new Error(removeRes.message || "Added to bag, but failed to update wishlist.");
      }
      showToast("success", `Moved "${item.name}" to your shopping bag.`);
    } catch (err) {
      showToast("error", err.message || "Could not move item to bag.");
    } finally {
      setMovingId(null);
    }
  };

  const handleRemove = async (item) => {
    const pid = item.id || item._id;
    if (!pid) return;
    try {
      setRemovingId(pid);
      await removeFromWishlist(pid);
      showToast("info", `Removed "${item.name}" from wishlist.`);
    } catch (_) {
    } finally {
      setRemovingId(null);
    }
  };

  const handleClearRecent = () => {
    try {
      localStorage.removeItem("vestro_recently_viewed");
    } catch (_) {}
    setRecentlyViewed([]);
    showToast("info", "Recently viewed history cleared.");
  };

  return (
    <div className="space-y-6">
      {/* Wishlist Card */}
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 mb-6 border-b border-neutral-100">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-wider text-neutral-900">
              My Wishlist
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Save favorite pieces and move them directly to your shopping bag.
            </p>
          </div>
          <span className="text-xs bg-neutral-100 border border-neutral-200 text-neutral-900 px-3 py-1 rounded-full font-bold uppercase tracking-wider w-fit">
            {wishlist.length} Saved
          </span>
        </div>

        {wishlist.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {wishlist.map((item) => {
              const pid = item.id || item._id;
              const price = Number(item.salePrice || item.price || 0);
              const inStock = item.inStock !== false;

              return (
                <div
                  key={pid}
                  className="border border-neutral-200 rounded-xl overflow-hidden bg-white flex flex-col justify-between"
                >
                  <Link href={item.slug ? `/product/${item.slug}` : "/shop"} className="block relative aspect-square bg-neutral-50 overflow-hidden border-b border-neutral-100">
                    <img
                      src={item.image || "/placeholder.png"}
                      alt={item.name}
                      className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                    />
                    {!inStock && (
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-1 bg-black/85 text-white text-[10px] font-bold uppercase tracking-wider rounded">
                        Out of Stock
                      </span>
                    )}
                  </Link>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <Link
                        href={item.slug ? `/product/${item.slug}` : "/shop"}
                        className="text-xs sm:text-sm font-bold text-neutral-900 hover:underline line-clamp-2"
                      >
                        {item.name}
                      </Link>
                      <p className="text-sm font-extrabold text-neutral-900 mt-1.5">
                        ৳{price.toLocaleString()}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-neutral-100">
                      <button
                        type="button"
                        disabled={!inStock || movingId === pid}
                        onClick={() => handleMoveToBag(item)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-black text-white text-[11px] font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800 disabled:bg-neutral-200 disabled:text-neutral-400 transition-colors"
                      >
                        {movingId === pid ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ShoppingBag className="w-3.5 h-3.5" />
                        )}
                        <span>{inStock ? "Move to Bag" : "Unavailable"}</span>
                      </button>

                      <button
                        type="button"
                        disabled={removingId === pid}
                        onClick={() => handleRemove(item)}
                        aria-label={`Remove ${item.name} from wishlist`}
                        className="p-2 border border-red-200 text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
                      >
                        {removingId === pid ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-12 px-4 bg-neutral-50/70 rounded-xl border border-neutral-200">
            <div className="w-12 h-12 rounded-full bg-black text-white flex items-center justify-center mx-auto mb-3.5">
              <Heart className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900 mb-1.5">
              Your Wishlist Is Empty
            </h3>
            <p className="text-xs text-neutral-500 mb-5 max-w-xs mx-auto leading-relaxed">
              Tap the heart icon on any hoodie, tee, or cargo to save it for later.
            </p>
            <button
              type="button"
              onClick={() => router.push("/shop")}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800"
            >
              <span>Browse Shop</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Recently Viewed Products */}
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-neutral-100">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-neutral-800" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900">
              Recently Viewed
            </h3>
          </div>
          {recentlyViewed.length > 0 && (
            <button
              type="button"
              onClick={handleClearRecent}
              className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 hover:text-black underline"
            >
              Clear History
            </button>
          )}
        </div>

        {recentlyViewed.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            {recentlyViewed.map((item, idx) => (
              <Link
                key={item.id || item._id || item.slug || idx}
                href={item.slug ? `/product/${item.slug}` : "/shop"}
                className="group border border-neutral-200 rounded-xl overflow-hidden bg-white hover:border-black transition-colors"
              >
                <div className="aspect-square bg-neutral-50 overflow-hidden border-b border-neutral-100">
                  <img
                    src={item.image || "/placeholder.png"}
                    alt={item.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="p-3">
                  <p className="text-xs font-bold text-neutral-900 truncate">{item.name}</p>
                  <p className="text-xs font-extrabold text-neutral-900 mt-1">
                    ৳{Number(item.salePrice || item.price || 0).toLocaleString()}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="text-center py-8 bg-neutral-50/70 rounded-xl border border-neutral-200">
            <Eye className="w-6 h-6 text-neutral-400 mx-auto mb-2" />
            <p className="text-xs text-neutral-500">Products you view while browsing will appear here.</p>
          </div>
        )}
      </div>
    </div>
  );
}
