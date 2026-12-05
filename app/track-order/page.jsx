'use client';

import { useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Package,
  Search,
  Loader2,
  CheckCircle2,
  Clock,
  Truck,
  XCircle,
  AlertCircle,
  ShieldCheck,
  ArrowLeft,
} from 'lucide-react';

const STEPS = [
  { key: 'pending', label: 'Order Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'processing', label: 'Packing' },
  { key: 'shipped', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
];

function getStepIndex(status) {
  const idx = STEPS.findIndex((s) => s.key === String(status || '').toLowerCase());
  return idx >= 0 ? idx : 0;
}

function TrackOrderContent() {
  const searchParams = useSearchParams();
  const [orderNumber, setOrderNumber] = useState(searchParams.get('order') || '');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [trackedOrder, setTrackedOrder] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setTrackedOrder(null);

    try {
      const res = await fetch('/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber, phone }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.order) {
        setTrackedOrder(data.order);
      } else {
        setError(data.error || 'Could not locate this order. Please verify your Order ID and phone number.');
      }
    } catch {
      setError('Network error while checking order status.');
    } finally {
      setLoading(false);
    }
  };

  const activeIdx = trackedOrder ? getStepIndex(trackedOrder.status) : 0;
  const isCancelled = trackedOrder?.status === 'cancelled';

  return (
    <div className="min-h-screen bg-[#f2f2ef] py-10 md:py-16">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-8">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-neutral-400 hover:text-black mb-4"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Home
          </Link>
          <p className="text-[11px] font-bold tracking-[0.26em] uppercase text-neutral-400">
            REAL-TIME ORDER STATUS
          </p>
          <h1 className="text-3xl sm:text-4xl font-black uppercase tracking-tight text-black mt-1">
            Track Your Order
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 mt-2">
            Enter your Order ID (e.g. <span className="font-mono font-bold text-black">ORD-123456</span>) and the phone number used at checkout.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="border border-neutral-200 bg-white shadow-xs p-6 sm:p-8 space-y-4"
        >
          {error && (
            <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-neutral-800 mb-1.5">
                Order ID <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="ORD-123456"
                required
                className="w-full px-4 py-3 bg-white border border-neutral-300 text-sm font-mono font-bold uppercase tracking-wider text-black focus:border-black focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-neutral-800 mb-1.5">
                Phone Number <span className="text-red-500">*</span>
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                required
                className="w-full px-4 py-3 bg-white border border-neutral-300 text-sm font-semibold text-black focus:border-black focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-[0.2em] flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>{loading ? 'Checking Status...' : 'Track Order'}</span>
          </button>
        </form>

        {trackedOrder && (
          <div className="border border-neutral-200 bg-white p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-neutral-100">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-widest text-neutral-400">Order Reference</span>
                <h2 className="text-xl font-black font-mono text-black mt-0.5">{trackedOrder.orderNumber}</h2>
                <p className="text-xs text-neutral-500 mt-1">
                  Placed on {new Date(trackedOrder.createdAt).toLocaleDateString('en-US', { dateStyle: 'medium' })} · {trackedOrder.deliveryMethodName} ({trackedOrder.deliveryZoneName})
                </p>
              </div>
              <span
                className={`px-3.5 py-1.5 text-xs font-black uppercase tracking-wider border ${
                  isCancelled
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : trackedOrder.status === 'delivered'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-black text-white border-black'
                }`}
              >
                {trackedOrder.status}
              </span>
            </div>

            {isCancelled ? (
              <div className="p-4 bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2.5">
                <XCircle className="w-5 h-5 shrink-0 text-red-600" />
                <span>This order was cancelled. Contact support if you have any questions.</span>
              </div>
            ) : (
              <div className="grid grid-cols-5 gap-2 pt-1">
                {STEPS.map((s, idx) => {
                  const done = idx <= activeIdx;
                  return (
                    <div key={s.key} className="text-center">
                      <div
                        className={`mx-auto w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border ${
                          done
                            ? 'bg-black text-white border-black'
                            : 'bg-neutral-100 text-neutral-400 border-neutral-200'
                        }`}
                      >
                        {done ? <CheckCircle2 className="w-4 h-4" /> : <Clock className="w-3.5 h-3.5" />}
                      </div>
                      <p className={`text-[10px] sm:text-xs font-bold mt-2 uppercase tracking-wider ${done ? 'text-black' : 'text-neutral-400'}`}>
                        {s.label}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="border-t border-neutral-100 pt-5 space-y-3">
              <p className="text-xs font-black uppercase tracking-wider text-neutral-900 flex items-center gap-1.5">
                <Package className="w-4 h-4" /> Order Items ({trackedOrder.items.length})
              </p>
              <div className="divide-y divide-neutral-100">
                {trackedOrder.items.map((item, idx) => (
                  <div key={idx} className="py-3 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="font-bold text-neutral-900">{item.name}</p>
                      {item.variantTitle && <p className="text-neutral-500 mt-0.5">{item.variantTitle}</p>}
                      <p className="text-neutral-500 mt-0.5">Qty: {item.quantity}</p>
                    </div>
                    <span className="font-mono font-bold text-black">
                      ৳{(item.price * item.quantity).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-neutral-50 border border-neutral-200 p-4 text-xs space-y-1.5">
              <div className="flex justify-between text-neutral-600">
                <span>Subtotal</span>
                <span className="font-mono font-semibold">৳{trackedOrder.subtotal.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-neutral-600">
                <span>Delivery ({trackedOrder.deliveryMethodName})</span>
                <span className="font-mono font-semibold">
                  {trackedOrder.shippingCost === 0 ? 'Free' : `৳${trackedOrder.shippingCost.toLocaleString()}`}
                </span>
              </div>
              {trackedOrder.discount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Discount</span>
                  <span className="font-mono">-৳{trackedOrder.discount.toLocaleString()}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-black text-black pt-2 border-t border-neutral-200">
                <span>Total ({trackedOrder.paymentMethod.toUpperCase()})</span>
                <span className="font-mono">৳{trackedOrder.total.toLocaleString()}</span>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-neutral-500 pt-1">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Verified Order Lookup
              </span>
              <Link href="/orders" className="font-bold text-black hover:underline inline-flex items-center gap-1">
                <Truck className="w-3.5 h-3.5" /> View Full Order History
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function TrackOrderPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-black" />
        </div>
      }
    >
      <TrackOrderContent />
    </Suspense>
  );
}
