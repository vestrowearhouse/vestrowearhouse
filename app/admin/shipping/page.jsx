'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock3,
  Gift,
  Globe2,
  Info,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Plus,
  Save,
  Store,
  Timer,
  Trash2,
  Truck,
  Wallet,
  X,
  Zap,
} from 'lucide-react';

/* ────────────────────────────────────────────────────────────────────────────
   Constants
   ──────────────────────────────────────────────────────────────────────────── */

const METHOD_TYPES = [
  { value: 'flat_rate', label: 'Flat rate', icon: Wallet, hint: 'A fixed charge added on top of the zone rate.' },
  { value: 'free_shipping', label: 'Free shipping', icon: Gift, hint: 'No charge at all for this option.' },
  { value: 'weight_based', label: 'Weight based', icon: Package, hint: 'Charge scales with parcel weight.' },
  { value: 'local_pickup', label: 'Store pickup', icon: Store, hint: 'Customer collects from your outlet.' },
];

const EMPTY_ZONE = {
  name: '',
  cost: 0,
  estimatedDeliveryDays: '',
  description: '',
  areas: '',
  isActive: true,
  isDefault: false,
};

const EMPTY_METHOD = {
  name: '',
  type: 'flat_rate',
  extraCharge: 0,
  minimumOrderAmount: 0,
  estimatedDeliveryDays: '',
  description: '',
  isActive: true,
  isDefault: false,
};

const money = (n) => `৳${Number(n || 0).toLocaleString('en-US')}`;

/* ────────────────────────────────────────────────────────────────────────────
   Small UI primitives
   ──────────────────────────────────────────────────────────────────────────── */

function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 focus-visible:ring-offset-2 ${
        checked ? 'bg-emerald-500' : 'bg-neutral-300'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

function StatCard({ icon: Icon, label, value, hint, accent = 'neutral' }) {
  const accents = {
    neutral: 'bg-neutral-100 text-neutral-900',
    emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    sky: 'bg-sky-50 text-sky-600',
  };
  return (
    <div className="group rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm transition hover:border-neutral-300 hover:shadow-md">
      <div className="flex items-start justify-between">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-400">{label}</p>
        <span className={`grid h-8 w-8 place-items-center rounded-xl ${accents[accent]}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-3 text-2xl font-black tracking-tight text-neutral-950">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] font-medium text-neutral-400">{hint}</p>}
    </div>
  );
}

function Field({ label, hint, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-500">
        {label}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[11px] leading-relaxed text-neutral-400">{hint}</span>}
    </label>
  );
}

const inputBase =
  'w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-950 focus:ring-4 focus:ring-neutral-950/5';

function Toasts({ toasts, onDismiss }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[70] flex flex-col items-center gap-2 px-4 sm:items-end sm:pr-6">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border px-4 py-3 shadow-lg shadow-neutral-950/5 backdrop-blur animate-[slideIn_.2s_ease-out] ${
            toast.type === 'error'
              ? 'border-rose-200 bg-rose-50/95 text-rose-900'
              : 'border-emerald-200 bg-emerald-50/95 text-emerald-900'
          }`}
        >
          <span
            className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${
              toast.type === 'error' ? 'bg-rose-500' : 'bg-emerald-500'
            }`}
          >
            {toast.type === 'error' ? (
              <X className="h-3 w-3 text-white" strokeWidth={3} />
            ) : (
              <Check className="h-3 w-3 text-white" strokeWidth={3} />
            )}
          </span>
          <p className="flex-1 text-xs font-semibold leading-relaxed">{toast.text}</p>
          <button onClick={() => onDismiss(toast.id)} className="opacity-50 transition hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      <style jsx>{`
        @keyframes slideIn {
          from {
            opacity: 0;
            transform: translateY(-6px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   Page
   ──────────────────────────────────────────────────────────────────────────── */

export default function ShippingPage() {
  const [zones, setZones] = useState([]);
  const [methods, setMethods] = useState([]);
  const [settings, setSettings] = useState({
    freeShippingThreshold: 0,
    codEnabled: true,
    pickupEnabled: true,
    returnWindowDays: 7,
    note: '',
  });

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [toasts, setToasts] = useState([]);
  const toastId = useRef(0);

  // Modal: { open, type: 'zone' | 'method', id }
  const [editor, setEditor] = useState({ open: false, type: 'zone', id: null });
  const [zoneForm, setZoneForm] = useState(EMPTY_ZONE);
  const [methodForm, setMethodForm] = useState(EMPTY_METHOD);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete confirmation
  const [confirm, setConfirm] = useState({ open: false, type: 'zone', item: null });
  const [deleting, setDeleting] = useState(false);

  // Free shipping / policy draft
  const [policy, setPolicy] = useState({
    freeShippingThreshold: 0,
    codEnabled: true,
    pickupEnabled: true,
    returnWindowDays: 7,
  });
  const [savingPolicy, setSavingPolicy] = useState(false);

  const notify = useCallback((type, text) => {
    const id = ++toastId.current;
    setToasts((prev) => [...prev.slice(-2), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = (id) => setToasts((prev) => prev.filter((t) => t.id !== id));

  const fetchData = useCallback(async () => {
    setLoadError('');
    try {
      const res = await fetch('/api/shipping', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Could not load shipping (HTTP ${res.status})`);
      }
      setZones(Array.isArray(data.zones) ? data.zones : []);
      setMethods(Array.isArray(data.methods) ? data.methods : []);
      const nextSettings = data.settings || {};
      setSettings(nextSettings);
      setPolicy({
        freeShippingThreshold: Number(nextSettings.freeShippingThreshold || 0),
        codEnabled: nextSettings.codEnabled !== false,
        pickupEnabled: nextSettings.pickupEnabled !== false,
        returnWindowDays: Number(nextSettings.returnWindowDays ?? 7),
      });
    } catch (error) {
      setLoadError(error?.message || 'Could not load shipping configuration');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  /* ── Derived stats ─────────────────────────────────────────────────────── */

  const activeZones = useMemo(() => zones.filter((z) => z.isActive !== false), [zones]);
  const activeMethods = useMemo(() => methods.filter((m) => m.isActive !== false), [methods]);

  const rateRange = useMemo(() => {
    const costs = activeZones.map((z) => Number(z.cost || 0)).filter((n) => Number.isFinite(n));
    if (!costs.length) return null;
    const min = Math.min(...costs);
    const max = Math.max(...costs);
    return min === max ? money(min) : `${money(min)} – ${money(max)}`;
  }, [activeZones]);

  const fastestDelivery = useMemo(() => {
    const list = activeZones.map((z) => z.estimatedDeliveryDays).filter(Boolean);
    return list[0] || '—';
  }, [activeZones]);

  /* ── Editor helpers ────────────────────────────────────────────────────── */

  const openCreate = (type) => {
    setFormError('');
    setEditor({ open: true, type, id: null });
    if (type === 'zone') setZoneForm({ ...EMPTY_ZONE });
    else setMethodForm({ ...EMPTY_METHOD });
  };

  const openEditZone = (zone) => {
    setFormError('');
    setEditor({ open: true, type: 'zone', id: zone.id || zone._id });
    setZoneForm({
      name: zone.name || '',
      cost: Number(zone.cost || 0),
      estimatedDeliveryDays: zone.estimatedDeliveryDays || '',
      description: zone.description || '',
      areas: (zone.areas || []).join(', '),
      isActive: zone.isActive !== false,
      isDefault: Boolean(zone.isDefault),
    });
  };

  const openEditMethod = (method) => {
    setFormError('');
    setEditor({ open: true, type: 'method', id: method.id || method._id });
    setMethodForm({
      name: method.name || '',
      type: method.type || 'flat_rate',
      extraCharge: Number(method.extraCharge ?? method.cost ?? 0),
      minimumOrderAmount: Number(method.minimumOrderAmount || 0),
      estimatedDeliveryDays: method.estimatedDeliveryDays || '',
      description: method.description || '',
      isActive: method.isActive !== false,
      isDefault: Boolean(method.isDefault),
    });
  };

  const closeEditor = () => {
    if (saving) return;
    setEditor((prev) => ({ ...prev, open: false }));
  };

  const submitEditor = async (event) => {
    event.preventDefault();
    setFormError('');

    const isZone = editor.type === 'zone';
    const payload = isZone
      ? {
          ...zoneForm,
          areas: String(zoneForm.areas || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }
      : { ...methodForm };

    if (!String(payload.name || '').trim()) {
      setFormError(`${isZone ? 'Zone' : 'Method'} name is required.`);
      return;
    }

    setSaving(true);
    try {
      const url = `/api/shipping?type=${isZone ? 'zone' : 'method'}`;
      const res = await fetch(url, {
        method: editor.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(editor.id ? { ...payload, id: editor.id } : payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Save failed (HTTP ${res.status})`);
      }

      notify('success', editor.id ? 'Changes saved.' : 'Created successfully.');
      setEditor({ open: false, type: editor.type, id: null });
      fetchData();
    } catch (error) {
      setFormError(error?.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  /* ── Inline actions ────────────────────────────────────────────────────── */

  const toggleActive = async (item, type) => {
    const id = item.id || item._id;
    const nextActive = item.isActive === false;
    // Optimistic flip — the request corrects it if it fails.
    const apply = (value) =>
      type === 'zone'
        ? setZones((prev) => prev.map((z) => ((z.id || z._id) === id ? { ...z, isActive: value } : z)))
        : setMethods((prev) => prev.map((m) => ((m.id || m._id) === id ? { ...m, isActive: value } : m)));

    apply(nextActive);
    try {
      const res = await fetch(`/api/shipping?type=${type}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ id, isActive: nextActive }),
      });
      if (!res.ok) throw new Error('Toggle failed');
      notify('success', nextActive ? 'Enabled.' : 'Disabled.');
    } catch {
      apply(!nextActive);
      notify('error', 'Could not update the status.');
    }
  };

  const askDelete = (item, type) => setConfirm({ open: true, type, item });

  const confirmDelete = async () => {
    const { type, item } = confirm;
    if (!item) return;
    setDeleting(true);
    try {
      const id = item.id || item._id;
      const res = await fetch(`/api/shipping?type=${type}&id=${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Delete failed');
      notify('success', `${type === 'zone' ? 'Zone' : 'Method'} deleted.`);
      setConfirm({ open: false, type, item: null });
      fetchData();
    } catch (error) {
      notify('error', error?.message || 'Could not delete.');
    } finally {
      setDeleting(false);
    }
  };

  const savePolicy = async () => {
    setSavingPolicy(true);
    try {
      const res = await fetch('/api/shipping?type=settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(policy),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Save failed');
      setSettings(data.settings || policy);
      notify('success', 'Delivery policy updated.');
    } catch (error) {
      notify('error', error?.message || 'Could not save the delivery policy.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const policyDirty =
    Number(policy.freeShippingThreshold || 0) !== Number(settings.freeShippingThreshold || 0) ||
    Boolean(policy.codEnabled) !== Boolean(settings.codEnabled) ||
    Boolean(policy.pickupEnabled) !== Boolean(settings.pickupEnabled) ||
    Number(policy.returnWindowDays || 0) !== Number(settings.returnWindowDays || 0);

  /* ── Render ────────────────────────────────────────────────────────────── */

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24">
        <Loader2 className="h-7 w-7 animate-spin text-neutral-950" />
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-neutral-400">
          Loading shipping setup
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5 pb-10">
      <Toasts toasts={toasts} onDismiss={dismissToast} />

      {/* ══ Hero ═══════════════════════════════════════════════════════════ */}
      <section className="relative overflow-hidden rounded-3xl bg-neutral-950 text-white shadow-xl shadow-neutral-950/10">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-32 h-80 w-80 rounded-full bg-white/10 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-40 left-1/3 h-72 w-72 rounded-full bg-emerald-400/10 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)',
            backgroundSize: '44px 44px',
          }}
        />

        <div className="relative p-6 sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-xl">
              <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white/70">
                <Truck className="h-3 w-3" />
                Logistics control
              </div>
              <h1 className="text-2xl font-black tracking-tight sm:text-3xl">Shipping &amp; Delivery</h1>
              <p className="mt-2 text-sm leading-relaxed text-white/60">
                Set what you charge, where you deliver, and how fast it arrives. These rates feed the
                checkout delivery charge in real time.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/checkout"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-white/80 transition hover:border-white/30 hover:bg-white/10 hover:text-white"
              >
                <Zap className="h-3.5 w-3.5" />
                Preview checkout
              </a>
              <button
                onClick={() => openCreate('zone')}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-white/80 transition hover:border-white/30 hover:bg-white/10 hover:text-white"
              >
                <Globe2 className="h-3.5 w-3.5" />
                Add zone
              </button>
              <button
                onClick={() => openCreate('method')}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-neutral-950 transition hover:bg-neutral-200"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
                Add method
              </button>
            </div>
          </div>

          <div className="mt-7 grid grid-cols-2 gap-3 border-t border-white/10 pt-5 sm:grid-cols-4">
            {[
              { icon: Globe2, label: 'Active zones', value: activeZones.length },
              { icon: Truck, label: 'Delivery methods', value: activeMethods.length },
              {
                icon: Gift,
                label: 'Free shipping',
                value:
                  Number(settings.freeShippingThreshold) > 0
                    ? `Over ${money(settings.freeShippingThreshold)}`
                    : 'Off',
              },
              { icon: Timer, label: 'Fastest delivery', value: fastestDelivery },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/10 text-white/70">
                  <item.icon className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[9px] font-bold uppercase tracking-[0.14em] text-white/40">
                    {item.label}
                  </p>
                  <p className="truncate text-sm font-bold text-white">{item.value}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3">
          <p className="flex items-center gap-2 text-xs font-semibold text-rose-800">
            <AlertCircle className="h-4 w-4" />
            {loadError}
          </p>
          <button
            onClick={() => {
              setLoading(true);
              fetchData();
            }}
            className="rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white transition hover:bg-rose-700"
          >
            Retry
          </button>
        </div>
      )}

      {/* ══ KPI strip ══════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          icon={Globe2}
          label="Coverage"
          value={`${activeZones.length} zone${activeZones.length === 1 ? '' : 's'}`}
          hint={`${zones.length - activeZones.length} disabled`}
        />
        <StatCard
          icon={Wallet}
          label="Rate range"
          value={rateRange || '—'}
          hint="Per order, by zone"
          accent="sky"
        />
        <StatCard
          icon={Truck}
          label="Options live"
          value={`${activeMethods.length}`}
          hint={`${methods.length} configured`}
          accent="emerald"
        />
        <StatCard
          icon={Gift}
          label="Free shipping"
          value={Number(settings.freeShippingThreshold) > 0 ? money(settings.freeShippingThreshold) : 'Disabled'}
          hint={
            Number(settings.freeShippingThreshold) > 0
              ? 'Order subtotal threshold'
              : 'Turn it on in the policy panel'
          }
          accent="amber"
        />
      </div>

      {/* ══ Zones ══════════════════════════════════════════════════════════ */}
      <section className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-neutral-950">
              <MapPin className="h-4 w-4" />
              Coverage &amp; rates
            </h2>
            <p className="mt-1 text-xs text-neutral-500">
              The checkout picks the most specific matching zone, then falls back to the default one.
            </p>
          </div>
          <button
            onClick={() => openCreate('zone')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-neutral-700 transition hover:border-neutral-950 hover:text-neutral-950"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
            New zone
          </button>
        </div>

        {zones.length === 0 ? (
          <EmptyState
            icon={Globe2}
            title="No zones yet"
            text="Create your first zone so the checkout knows what to charge."
            actionLabel="Add zone"
            onAction={() => openCreate('zone')}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {zones.map((zone) => {
              const inactive = zone.isActive === false;
              return (
                <article
                  key={zone.id || zone._id}
                  className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-white transition ${
                    inactive
                      ? 'border-dashed border-neutral-300 opacity-70'
                      : 'border-neutral-200 hover:border-neutral-950 hover:shadow-lg hover:shadow-neutral-950/5'
                  }`}
                >
                  <div className={`h-1 w-full ${inactive ? 'bg-neutral-200' : 'bg-neutral-950'}`} />

                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="truncate text-sm font-bold text-neutral-950">{zone.name}</h3>
                          {zone.isDefault && (
                            <span className="rounded-full bg-neutral-950 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                              Fallback
                            </span>
                          )}
                          {inactive && (
                            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                              Paused
                            </span>
                          )}
                        </div>
                        {zone.description && (
                          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-neutral-500">
                            {zone.description}
                          </p>
                        )}
                      </div>
                      <Switch
                        checked={!inactive}
                        onChange={() => toggleActive(zone, 'zone')}
                        label={`Toggle ${zone.name}`}
                      />
                    </div>

                    <div className="mt-3 flex items-end gap-3">
                      <p className="text-3xl font-black tracking-tight text-neutral-950">
                        {money(zone.cost)}
                      </p>
                      <div className="mb-1 flex items-center gap-1 rounded-lg bg-neutral-50 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                        <Clock3 className="h-3 w-3" />
                        {zone.estimatedDeliveryDays ? `${zone.estimatedDeliveryDays} days` : 'No ETA'}
                      </div>
                    </div>

                    {(zone.areas || []).length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-1">
                        {zone.areas.slice(0, 4).map((area) => (
                          <span
                            key={area}
                            className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold capitalize text-neutral-600"
                          >
                            {area}
                          </span>
                        ))}
                        {zone.areas.length > 4 && (
                          <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-bold text-neutral-500">
                            +{zone.areas.length - 4}
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="mt-3 rounded-lg bg-neutral-50 px-2 py-1.5 text-[10px] font-semibold text-neutral-500">
                        Catch-all zone · applies when nothing else matches
                      </p>
                    )}

                    <div className="mt-4 flex items-center justify-between border-t border-neutral-100 pt-3">
                      <button
                        onClick={() => openEditZone(zone)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-600 transition hover:text-neutral-950"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        onClick={() => askDelete(zone, 'zone')}
                        className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400 transition hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* ══ Methods + policy ═══════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6 xl:col-span-2">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-neutral-950">
                <Truck className="h-4 w-4" />
                Delivery options
              </h2>
              <p className="mt-1 text-xs text-neutral-500">
                Extra charge is added on top of the zone rate. Zero means the option is free.
              </p>
            </div>
            <button
              onClick={() => openCreate('method')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-neutral-700 transition hover:border-neutral-950 hover:text-neutral-950"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
              New method
            </button>
          </div>

          {methods.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No delivery options"
              text="Add at least one option so customers know how the order arrives."
              actionLabel="Add method"
              onAction={() => openCreate('method')}
            />
          ) : (
            <ul className="space-y-2.5">
              {methods.map((method) => {
                const inactive = method.isActive === false;
                const meta = METHOD_TYPES.find((t) => t.value === method.type) || METHOD_TYPES[0];
                const Icon = meta.icon;
                const charge = Number(method.extraCharge ?? method.cost ?? 0);
                return (
                  <li
                    key={method.id || method._id}
                    className={`flex flex-col gap-3 rounded-2xl border p-3.5 transition sm:flex-row sm:items-center ${
                      inactive
                        ? 'border-dashed border-neutral-300 bg-neutral-50/60'
                        : 'border-neutral-200 bg-white hover:border-neutral-300'
                    }`}
                  >
                    <span
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                        inactive ? 'bg-neutral-200 text-neutral-500' : 'bg-neutral-950 text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-neutral-950">{method.name}</p>
                        {method.isDefault && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-700">
                            Default
                          </span>
                        )}
                        <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                          {meta.label}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-neutral-500">
                        {method.description || meta.hint}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <div className="text-right">
                        <p className="text-sm font-black text-neutral-950">
                          {charge > 0 ? `+${money(charge)}` : 'Free'}
                        </p>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                          {method.estimatedDeliveryDays || 'No ETA'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        <Switch
                          checked={!inactive}
                          onChange={() => toggleActive(method, 'method')}
                          label={`Toggle ${method.name}`}
                        />
                        <button
                          onClick={() => openEditMethod(method)}
                          className="rounded-lg p-2 text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-950"
                          aria-label={`Edit ${method.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => askDelete(method, 'method')}
                          className="rounded-lg p-2 text-neutral-400 transition hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Delete ${method.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Policy panel */}
        <aside className="space-y-5">
          <section className="overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 bg-neutral-950 px-5 py-4 text-white">
              <Gift className="h-4 w-4" />
              <h2 className="text-sm font-black uppercase tracking-wider">Free shipping</h2>
            </div>
            <div className="space-y-4 p-5">
              <Field
                label="Free above subtotal"
                hint="Set 0 to disable. Delivery becomes free once the cart subtotal reaches this amount."
              >
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-neutral-400">
                    ৳
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={policy.freeShippingThreshold}
                    onChange={(e) =>
                      setPolicy((prev) => ({ ...prev, freeShippingThreshold: e.target.value }))
                    }
                    className={`${inputBase} pl-7 font-mono`}
                    placeholder="0"
                  />
                </div>
              </Field>

              <div className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50/60 p-3">
                <p className="flex items-start gap-2 text-[11px] leading-relaxed text-neutral-600">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-400" />
                  {Number(policy.freeShippingThreshold) > 0
                    ? `Customers see “Free delivery on orders over ${money(policy.freeShippingThreshold)}”.`
                    : 'Free shipping is currently off — every order pays the zone rate.'}
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-wider text-neutral-950">
              <Info className="h-4 w-4" />
              Checkout policy
            </h2>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-neutral-700">Cash on delivery</span>
                <Switch
                  checked={policy.codEnabled}
                  onChange={() =>
                    setPolicy((prev) => ({ ...prev, codEnabled: !prev.codEnabled }))
                  }
                  label="Cash on delivery"
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-neutral-700">Store pickup</span>
                <Switch
                  checked={policy.pickupEnabled}
                  onChange={() =>
                    setPolicy((prev) => ({ ...prev, pickupEnabled: !prev.pickupEnabled }))
                  }
                  label="Store pickup"
                />
              </div>

              <Field label="Return window (days)">
                <input
                  type="number"
                  min="0"
                  max="90"
                  value={policy.returnWindowDays}
                  onChange={(e) =>
                    setPolicy((prev) => ({ ...prev, returnWindowDays: e.target.value }))
                  }
                  className={`${inputBase} font-mono`}
                />
              </Field>
            </div>

            <button
              onClick={savePolicy}
              disabled={!policyDirty || savingPolicy}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-400"
            >
              {savingPolicy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {policyDirty ? 'Save policy' : 'All changes saved'}
            </button>
          </section>
        </aside>
      </div>

      {/* ══ Editor modal ═══════════════════════════════════════════════════ */}
      {editor.open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-neutral-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-neutral-200 bg-white shadow-2xl sm:rounded-3xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-neutral-200 bg-white/95 px-5 py-4 backdrop-blur">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-neutral-950 text-white">
                  {editor.type === 'zone' ? <Globe2 className="h-4 w-4" /> : <Truck className="h-4 w-4" />}
                </span>
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider text-neutral-950">
                    {editor.id ? 'Edit' : 'New'} {editor.type === 'zone' ? 'zone' : 'method'}
                  </h2>
                  <p className="text-[11px] text-neutral-500">
                    {editor.type === 'zone' ? 'Coverage, charge and delivery window.' : 'How the order reaches the customer.'}
                  </p>
                </div>
              </div>
              <button onClick={closeEditor} className="rounded-lg p-2 text-neutral-500 transition hover:bg-neutral-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={submitEditor} className="space-y-5 p-5">
              {formError && (
                <p className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  <AlertCircle className="h-3.5 w-3.5" />
                  {formError}
                </p>
              )}

              {editor.type === 'zone' ? (
                <>
                  <Field label="Zone name">
                    <input
                      className={inputBase}
                      value={zoneForm.name}
                      onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })}
                      placeholder="e.g. Inside Dhaka City"
                      autoFocus
                    />
                  </Field>

                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Delivery charge">
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-neutral-400">
                          ৳
                        </span>
                        <input
                          type="number"
                          min="0"
                          className={`${inputBase} pl-7 font-mono`}
                          value={zoneForm.cost}
                          onChange={(e) => setZoneForm({ ...zoneForm, cost: e.target.value })}
                        />
                      </div>
                    </Field>
                    <Field label="Delivery time" hint="Shown as “1-2 days”.">
                      <input
                        className={inputBase}
                        value={zoneForm.estimatedDeliveryDays}
                        onChange={(e) =>
                          setZoneForm({ ...zoneForm, estimatedDeliveryDays: e.target.value })
                        }
                        placeholder="1-2"
                      />
                    </Field>
                  </div>

                  <Field
                    label="Covered areas"
                    hint="Comma separated lowercase keywords matched against the customer's district and division. Leave empty for a catch-all zone."
                  >
                    <textarea
                      rows={3}
                      className={`${inputBase} resize-none`}
                      value={zoneForm.areas}
                      onChange={(e) => setZoneForm({ ...zoneForm, areas: e.target.value })}
                      placeholder="dhaka, mirpur, gulshan, uttara"
                    />
                  </Field>

                  <Field label="Short description" hint="Internal note, also shown on the zone card.">
                    <input
                      className={inputBase}
                      value={zoneForm.description}
                      onChange={(e) => setZoneForm({ ...zoneForm, description: e.target.value })}
                      placeholder="Metro Dhaka delivery with our own riders"
                    />
                  </Field>

                  <div className="space-y-2 rounded-2xl border border-neutral-200 bg-neutral-50/60 p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-neutral-800">Active</p>
                        <p className="text-[11px] text-neutral-500">Inactive zones are skipped at checkout.</p>
                      </div>
                      <Switch
                        checked={zoneForm.isActive}
                        onChange={() => setZoneForm({ ...zoneForm, isActive: !zoneForm.isActive })}
                        label="Zone active"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3 border-t border-neutral-200 pt-2.5">
                      <div>
                        <p className="text-xs font-bold text-neutral-800">Default zone</p>
                        <p className="text-[11px] text-neutral-500">Used when no area keyword matches.</p>
                      </div>
                      <Switch
                        checked={zoneForm.isDefault}
                        onChange={() => setZoneForm({ ...zoneForm, isDefault: !zoneForm.isDefault })}
                        label="Default zone"
                      />
                    </div>
                  </div>

                  <PreviewCard
                    title="Customer sees at checkout"
                    rows={[
                      ['Zone', zoneForm.name || 'Untitled zone'],
                      [
                        'Delivery charge',
                        Number(policy.freeShippingThreshold) > 0
                          ? `${money(zoneForm.cost)} · free over ${money(policy.freeShippingThreshold)}`
                          : money(zoneForm.cost),
                      ],
                      ['Arrives in', zoneForm.estimatedDeliveryDays ? `${zoneForm.estimatedDeliveryDays} days` : '—'],
                    ]}
                  />
                </>
              ) : (
                <>
                  <Field label="Method name">
                    <input
                      className={inputBase}
                      value={methodForm.name}
                      onChange={(e) => setMethodForm({ ...methodForm, name: e.target.value })}
                      placeholder="e.g. Express Delivery"
                      autoFocus
                    />
                  </Field>

                  <Field label="Method type">
                    <div className="grid grid-cols-2 gap-2">
                      {METHOD_TYPES.map((type) => {
                        const Icon = type.icon;
                        const selected = methodForm.type === type.value;
                        return (
                          <button
                            type="button"
                            key={type.value}
                            onClick={() => setMethodForm({ ...methodForm, type: type.value })}
                            className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition ${
                              selected
                                ? 'border-neutral-950 bg-neutral-950 text-white'
                                : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400'
                            }`}
                          >
                            <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span className="text-[11px] font-bold leading-tight">{type.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </Field>

                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Extra charge" hint="Added to the zone rate.">
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-neutral-400">
                          ৳
                        </span>
                        <input
                          type="number"
                          min="0"
                          className={`${inputBase} pl-7 font-mono`}
                          value={methodForm.extraCharge}
                          onChange={(e) => setMethodForm({ ...methodForm, extraCharge: e.target.value })}
                        />
                      </div>
                    </Field>
                    <Field label="Delivery time">
                      <input
                        className={inputBase}
                        value={methodForm.estimatedDeliveryDays}
                        onChange={(e) =>
                          setMethodForm({ ...methodForm, estimatedDeliveryDays: e.target.value })
                        }
                        placeholder="1-2"
                      />
                    </Field>
                  </div>

                  <Field label="Minimum order" hint="Hide the option below this cart subtotal. 0 = always available.">
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-neutral-400">
                        ৳
                      </span>
                      <input
                        type="number"
                        min="0"
                        className={`${inputBase} pl-7 font-mono`}
                        value={methodForm.minimumOrderAmount}
                        onChange={(e) =>
                          setMethodForm({ ...methodForm, minimumOrderAmount: e.target.value })
                        }
                      />
                    </div>
                  </Field>

                  <Field label="Description">
                    <input
                      className={inputBase}
                      value={methodForm.description}
                      onChange={(e) => setMethodForm({ ...methodForm, description: e.target.value })}
                      placeholder="Priority handling, delivered faster"
                    />
                  </Field>

                  <div className="space-y-2 rounded-2xl border border-neutral-200 bg-neutral-50/60 p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs font-bold text-neutral-800">Active</p>
                      <Switch
                        checked={methodForm.isActive}
                        onChange={() => setMethodForm({ ...methodForm, isActive: !methodForm.isActive })}
                        label="Method active"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3 border-t border-neutral-200 pt-2.5">
                      <p className="text-xs font-bold text-neutral-800">Default method</p>
                      <Switch
                        checked={methodForm.isDefault}
                        onChange={() => setMethodForm({ ...methodForm, isDefault: !methodForm.isDefault })}
                        label="Default method"
                      />
                    </div>
                  </div>

                  <PreviewCard
                    title="Customer sees at checkout"
                    rows={[
                      ['Option', methodForm.name || 'Untitled method'],
                      [
                        'Extra charge',
                        Number(methodForm.extraCharge) > 0 ? `+${money(methodForm.extraCharge)}` : 'Free',
                      ],
                      [
                        'Arrives in',
                        methodForm.estimatedDeliveryDays ? `${methodForm.estimatedDeliveryDays} days` : '—',
                      ],
                    ]}
                  />
                </>
              )}

              <div className="sticky bottom-0 -mx-5 flex items-center justify-end gap-2 border-t border-neutral-200 bg-white/95 px-5 py-3 backdrop-blur">
                <button
                  type="button"
                  onClick={closeEditor}
                  className="rounded-xl border border-neutral-200 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-neutral-600 transition hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-neutral-950 px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-300"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editor.id ? 'Save changes' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══ Delete confirmation ════════════════════════════════════════════ */}
      {confirm.open && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-neutral-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-rose-50 text-rose-600">
              <Trash2 className="h-4 w-4" />
            </span>
            <h3 className="mt-3 text-sm font-black text-neutral-950">
              Delete “{confirm.item?.name}”?
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-neutral-500">
              {confirm.type === 'zone'
                ? 'Orders in this area will fall back to the default zone rate.'
                : 'This delivery option will no longer be offered.'}{' '}
              This cannot be undone.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setConfirm({ open: false, type: confirm.type, item: null })}
                className="rounded-xl border border-neutral-200 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-neutral-600 transition hover:bg-neutral-50"
              >
                Keep it
              </button>
              <button
                onClick={confirmDelete}
                disabled={deleting}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-white transition hover:bg-rose-700 disabled:bg-rose-300"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   Extras
   ──────────────────────────────────────────────────────────────────────────── */

function EmptyState({ icon: Icon, title, text, actionLabel, onAction }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-200 bg-neutral-50/50 px-6 py-10 text-center">
      <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-neutral-400 shadow-sm">
        <Icon className="h-5 w-5" />
      </span>
      <p className="mt-3 text-sm font-bold text-neutral-800">{title}</p>
      <p className="mt-1 max-w-xs text-xs text-neutral-500">{text}</p>
      <button
        onClick={onAction}
        className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-neutral-950 px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-white transition hover:bg-neutral-800"
      >
        <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
        {actionLabel}
      </button>
    </div>
  );
}

function PreviewCard({ title, rows }) {
  return (
    <div className="rounded-2xl border border-neutral-950/10 bg-gradient-to-br from-neutral-950 to-neutral-800 p-4 text-white">
      <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-white/40">{title}</p>
      <dl className="mt-2.5 space-y-1.5">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 text-[11px]">
            <dt className="text-white/50">{label}</dt>
            <dd className="truncate font-bold">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
