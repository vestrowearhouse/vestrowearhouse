"use client";

import React, { useState } from "react";
import {
  MapPin,
  Plus,
  Pencil,
  Trash2,
  Star,
  Home,
  Building2,
  Loader2,
  AlertCircle,
  X,
} from "lucide-react";
import {
  BD_DIVISIONS,
  ADDRESS_LABELS,
  getDistrictsForDivision,
  getThanasForDistrict,
} from "../../../lib/bangladeshLocations";

const EMPTY_FORM = {
  id: "",
  label: "Home",
  recipientName: "",
  phone: "",
  division: "Dhaka",
  district: "Dhaka",
  thana: "",
  customThana: "",
  street: "",
  isDefault: false,
};

export default function AddressesSection({
  activeUser,
  addresses = [],
  onRefreshAddresses,
  showToast,
  handleExpiredSession,
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [formState, setFormState] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const openAddForm = () => {
    setFormError(null);
    setFormState({
      ...EMPTY_FORM,
      recipientName: activeUser?.name || "",
      phone: activeUser?.phone || "",
      isDefault: addresses.length === 0,
    });
    setFormOpen(true);
  };

  const openEditForm = (addr) => {
    setFormError(null);
    const knownThanas = getThanasForDistrict(addr.district || "Dhaka");
    const isPresetThana = knownThanas.includes(addr.thana);
    setFormState({
      id: addr.id,
      label: addr.label || "Home",
      recipientName: addr.recipientName || activeUser?.name || "",
      phone: addr.phone || activeUser?.phone || "",
      division: addr.division || "Dhaka",
      district: addr.district || "Dhaka",
      thana: isPresetThana ? addr.thana : addr.thana ? "__custom__" : "",
      customThana: isPresetThana ? "" : addr.thana || "",
      street: addr.street || "",
      isDefault: Boolean(addr.isDefault),
    });
    setFormOpen(true);
  };

  const handleSubmitAddress = async (e) => {
    e.preventDefault();
    setFormError(null);

    const resolvedThana =
      formState.thana === "__custom__" ? formState.customThana.trim() : formState.thana.trim();

    if (!formState.district.trim()) {
      setFormError("Please select a district.");
      return;
    }
    if (!resolvedThana) {
      setFormError("Please select or enter a thana / area.");
      return;
    }
    if (!formState.street.trim() || formState.street.trim().length < 3) {
      setFormError("Please enter your full street/house address.");
      return;
    }

    const isEditing = Boolean(formState.id);
    const payload = {
      ...(isEditing ? { addressId: formState.id } : {}),
      label: formState.label,
      recipientName: formState.recipientName.trim(),
      phone: formState.phone.trim(),
      division: formState.division,
      district: formState.district.trim(),
      thana: resolvedThana,
      street: formState.street.trim(),
      isDefault: Boolean(formState.isDefault),
    };

    try {
      setSaving(true);
      const res = await fetch("/api/user/address", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to save address.");
      }

      setFormOpen(false);
      setFormState(EMPTY_FORM);
      showToast("success", isEditing ? "Address updated." : "Address added to address book.");
      if (onRefreshAddresses) await onRefreshAddresses(data.addresses);
    } catch (err) {
      setFormError(err.message || "Could not save address.");
      showToast("error", err.message || "Could not save address.");
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (addrId) => {
    try {
      setBusyId(addrId);
      const res = await fetch("/api/user/address", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ addressId: addrId, setDefault: true }),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to set default address.");
      }
      showToast("success", "Default delivery address updated.");
      if (onRefreshAddresses) await onRefreshAddresses(data.addresses);
    } catch (err) {
      showToast("error", err.message || "Failed to update default address.");
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget?.id) return;
    try {
      setBusyId(deleteTarget.id);
      const res = await fetch(`/api/user/address?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to delete address.");
      }
      setDeleteTarget(null);
      showToast("success", "Address removed.");
      if (onRefreshAddresses) await onRefreshAddresses(data.addresses);
    } catch (err) {
      showToast("error", err.message || "Could not remove address.");
    } finally {
      setBusyId(null);
    }
  };

  const districtsForDivision = getDistrictsForDivision(formState.division);
  const thanasForDistrict = getThanasForDistrict(formState.district);

  return (
    <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 mb-6 border-b border-neutral-100">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-wider text-neutral-900">
            Saved Addresses
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Save Home, Office, or alternate addresses for one-tap selection at checkout.
          </p>
        </div>
        {!formOpen && (
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white bg-black rounded-lg hover:bg-neutral-800 transition-colors w-fit focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Address</span>
          </button>
        )}
      </div>

      {/* Add / Edit Address Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmitAddress}
          className="mb-6 p-5 border border-neutral-300 rounded-xl bg-neutral-50/70 space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-900">
              {formState.id ? "Edit Delivery Address" : "New Delivery Address"}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              aria-label="Close address form"
              className="text-neutral-500 hover:text-black p-1 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Address Label Selector */}
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 block mb-2">
              Address Label
            </label>
            <div className="flex flex-wrap gap-2">
              {ADDRESS_LABELS.map((lbl) => {
                const isSelected = formState.label === lbl;
                return (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setFormState((prev) => ({ ...prev, label: lbl }))}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold uppercase tracking-wider border transition-colors ${
                      isSelected
                        ? "bg-black text-white border-black"
                        : "bg-white text-neutral-700 border-neutral-300 hover:border-black"
                    }`}
                  >
                    {lbl === "Home" ? (
                      <Home className="w-3.5 h-3.5" />
                    ) : lbl === "Office" ? (
                      <Building2 className="w-3.5 h-3.5" />
                    ) : (
                      <MapPin className="w-3.5 h-3.5" />
                    )}
                    <span>{lbl}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 block mb-1.5">
                Recipient Name <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={formState.recipientName}
                onChange={(e) => setFormState((prev) => ({ ...prev, recipientName: e.target.value }))}
                placeholder="Full name"
                className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black focus:ring-2 focus:ring-black/10"
                required
              />
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 block mb-1.5">
                Delivery Phone <span className="text-red-600">*</span>
              </label>
              <input
                type="tel"
                value={formState.phone}
                onChange={(e) => setFormState((prev) => ({ ...prev, phone: e.target.value }))}
                placeholder="01XXXXXXXXX"
                className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black focus:ring-2 focus:ring-black/10"
                required
              />
            </div>
          </div>

          {/* Division -> District -> Thana */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 block mb-1.5">
                Division <span className="text-red-600">*</span>
              </label>
              <select
                value={formState.division}
                onChange={(e) => {
                  const nextDiv = e.target.value;
                  const nextDists = getDistrictsForDivision(nextDiv);
                  const nextDistrict = nextDists[0] || "";
                  setFormState((prev) => ({
                    ...prev,
                    division: nextDiv,
                    district: nextDistrict,
                    thana: "",
                    customThana: "",
                  }));
                }}
                className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black focus:ring-2 focus:ring-black/10"
                required
              >
                {BD_DIVISIONS.map((div) => (
                  <option key={div} value={div}>
                    {div}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 block mb-1.5">
                District <span className="text-red-600">*</span>
              </label>
              <select
                value={formState.district}
                onChange={(e) => {
                  const nextDist = e.target.value;
                  setFormState((prev) => ({
                    ...prev,
                    district: nextDist,
                    thana: "",
                    customThana: "",
                  }));
                }}
                className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black focus:ring-2 focus:ring-black/10"
                required
              >
                <option value="">Select District</option>
                {formState.district && !districtsForDivision.includes(formState.district) && (
                  <option value={formState.district}>{formState.district}</option>
                )}
                {districtsForDivision.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 block mb-1.5">
                Thana / Area <span className="text-red-600">*</span>
              </label>
              <select
                value={formState.thana}
                onChange={(e) => setFormState((prev) => ({ ...prev, thana: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black focus:ring-2 focus:ring-black/10"
                required
              >
                <option value="">Select Thana / Area</option>
                {thanasForDistrict.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
                <option value="__custom__">Other / Custom Area</option>
              </select>
            </div>
          </div>

          {formState.thana === "__custom__" && (
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 block mb-1.5">
                Enter Custom Thana / Area <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={formState.customThana}
                onChange={(e) => setFormState((prev) => ({ ...prev, customThana: e.target.value }))}
                placeholder="Type your thana or local area name"
                className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black focus:ring-2 focus:ring-black/10"
                required
              />
            </div>
          )}

          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 block mb-1.5">
              Street / House / Flat <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={formState.street}
              onChange={(e) => setFormState((prev) => ({ ...prev, street: e.target.value }))}
              placeholder="House 12, Road 5, Block B..."
              className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm focus:outline-none focus:border-black focus:ring-2 focus:ring-black/10"
              required
            />
          </div>

          <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-neutral-800 select-none">
            <input
              type="checkbox"
              checked={formState.isDefault}
              onChange={(e) => setFormState((prev) => ({ ...prev, isDefault: e.target.checked }))}
              className="w-4 h-4 rounded border-neutral-300 text-black focus:ring-black"
            />
            <span>Set as default delivery address</span>
          </label>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800 transition-colors flex items-center gap-1.5 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{saving ? "Saving..." : formState.id ? "Save Changes" : "Save Address"}</span>
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              disabled={saving}
              className="px-4 py-2.5 bg-white border border-neutral-300 text-neutral-700 text-xs font-bold uppercase tracking-wider rounded-lg hover:border-black transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Address Cards Grid */}
      {addresses.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {addresses.map((addr) => {
            const isBusy = busyId === addr.id;
            return (
              <div
                key={addr.id}
                className={`p-4 rounded-xl border transition-colors flex flex-col justify-between gap-4 ${
                  addr.isDefault ? "border-black bg-neutral-50/60" : "border-neutral-200 bg-white"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-neutral-900 text-white">
                        {addr.label === "Office" ? (
                          <Building2 className="w-3 h-3" />
                        ) : (
                          <Home className="w-3 h-3" />
                        )}
                        <span>{addr.label || "Home"}</span>
                      </span>
                      {addr.isDefault && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-700">
                          <Star className="w-3 h-3" />
                          <span>Default</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="text-sm font-bold text-neutral-900">
                      {addr.recipientName || activeUser?.name || "Recipient"}
                    </p>
                    <p className="text-xs text-neutral-600 mt-1 leading-relaxed">{addr.street}</p>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {[addr.thana, addr.district, addr.division].filter(Boolean).join(", ")}
                    </p>
                    {addr.phone && (
                      <p className="text-xs font-semibold text-neutral-800 mt-1.5">Phone: {addr.phone}</p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-neutral-100">
                  {!addr.isDefault ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSetDefault(addr.id)}
                      className="text-[11px] font-bold uppercase tracking-wider text-neutral-800 hover:underline disabled:opacity-50"
                    >
                      {isBusy ? "Updating..." : "Set as Default"}
                    </button>
                  ) : (
                    <span className="text-[11px] font-semibold text-emerald-700">Used at Checkout</span>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditForm(addr)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider border border-neutral-200 rounded-lg hover:border-black text-neutral-800 transition-colors"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setDeleteTarget(addr)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider border border-red-200 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        !formOpen && (
          <div className="text-center py-12 px-4 bg-neutral-50/70 rounded-xl border border-neutral-200">
            <div className="w-12 h-12 rounded-full bg-black text-white flex items-center justify-center mx-auto mb-3.5">
              <MapPin className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900 mb-1.5">
              No Saved Address Yet
            </h3>
            <p className="text-xs text-neutral-500 mb-5 max-w-xs mx-auto leading-relaxed">
              Add your Home or Office shipping details so checkout is fast and accurate.
            </p>
            <button
              type="button"
              onClick={openAddForm}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Delivery Address</span>
            </button>
          </div>
        )
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-neutral-200 rounded-xl p-6 max-w-sm w-full shadow-xl"
          >
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900 mb-2">
              Delete Saved Address?
            </h3>
            <p className="text-xs text-neutral-600 leading-relaxed mb-5">
              Remove <strong>{deleteTarget.label}</strong> ({deleteTarget.street}, {deleteTarget.district}) from your saved addresses?
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={() => setDeleteTarget(null)}
                className="flex-1 px-4 py-2.5 border border-neutral-300 rounded-lg text-xs font-bold uppercase tracking-wider text-neutral-700 hover:border-black"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={handleConfirmDelete}
                className="flex-1 px-4 py-2.5 bg-red-600 text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-red-700 inline-flex items-center justify-center gap-1.5"
              >
                {busyId === deleteTarget.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
