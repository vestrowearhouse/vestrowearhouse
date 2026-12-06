"use client";

import React from "react";
import {
  Loader2,
  Upload,
  User,
  CheckCircle2,
  AlertCircle,
  Ruler,
  Calendar,
  ArrowRight,
  RotateCcw,
  Share2,
  Copy,
  Check,
} from "lucide-react";
import { CLOTHING_SIZE_OPTIONS, GENDER_OPTIONS } from "../../../lib/bangladeshLocations";

export default function ProfileSection({
  activeUser,
  formData,
  setFormData,
  edit,
  setEdit,
  loadingProfile,
  profileUser,
  profileError,
  savingProfile,
  handleSaveProfile,
  fetchProfileData,
  completion,
  activeAvatarSrc,
  avatarImgFailed,
  setAvatarImgFailed,
  isUploading,
  handleImageUpload,
  avatarError,
  navigateToSection,
  referralInfo = null,
  showToast,
}) {
  const [copiedQuickLink, setCopiedQuickLink] = React.useState(false);
  const [origin, setOrigin] = React.useState("https://www.vestrowearhouse.shop");

  React.useEffect(() => {
    if (typeof window !== "undefined" && window.location?.origin) {
      setOrigin(window.location.origin);
    }
  }, []);
  if (profileError) {
    return (
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-6">
        <div className="p-6 text-center bg-red-50/50 border border-red-200 rounded-xl">
          <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-2.5">
            <AlertCircle className="w-5 h-5" />
          </div>
          <p className="text-xs font-extrabold uppercase tracking-wider text-neutral-900 mb-1">
            Could Not Load Profile Details
          </p>
          <p className="text-xs text-neutral-600 mb-4">{profileError}</p>
          <button
            type="button"
            onClick={fetchProfileData}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  if (loadingProfile && !profileUser) {
    return (
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-6 space-y-5 animate-pulse">
        <div className="flex justify-between items-center pb-4 border-b border-neutral-100">
          <div className="h-5 w-44 bg-neutral-200 rounded" />
          <div className="h-9 w-28 bg-neutral-200 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="h-3 w-24 bg-neutral-200 rounded" />
              <div className="h-10 bg-neutral-100 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const displayInitial = (activeUser?.name || activeUser?.email || "V").trim().charAt(0).toUpperCase();
  const genderLabel = GENDER_OPTIONS.find((g) => g.value === (formData.gender || ""))?.label || "Not shared";

  const handleResetCancel = () => {
    setEdit(false);
    fetchProfileData();
  };

  return (
    <div className="space-y-6">
      {/* Real Profile Completion Breakdown */}
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div>
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-neutral-900">
              Profile Completion ({completion.completedCount}/{completion.totalRequired})
            </h2>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Optional fields (birthday &amp; gender) never lower your completion score.
            </p>
          </div>
          <span className="text-sm font-extrabold text-neutral-900 tabular-nums">{completion.score}%</span>
        </div>

        <div className="w-full h-2 bg-neutral-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-black transition-all duration-500"
            style={{ width: `${completion.score}%` }}
          />
        </div>

        {completion.missingItems?.length > 0 ? (
          <div className="mt-4 pt-3 border-t border-neutral-100">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-2">
              Missing items to reach 100%
            </p>
            <div className="flex flex-wrap gap-2">
              {completion.missingItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    if (item.actionTab === "addresses") {
                      navigateToSection("addresses");
                    } else {
                      setEdit(true);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-lg bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 text-neutral-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
                >
                  <span>{item.label}</span>
                  <ArrowRight className="w-3 h-3 text-neutral-500" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Your core customer profile is 100% complete.</span>
          </div>
        )}
      </div>

      {/* Refer & Invite Quick Card */}
      {referralInfo?.referralCode && (
        <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-neutral-900 flex items-center gap-2">
                <Share2 className="w-4 h-4 text-black" />
                <span>Invite Friends &amp; Referral Link</span>
              </h2>
              <p className="text-[11px] text-neutral-500 mt-0.5">
                Share your invite link with friends and track everyone who joins through it.
              </p>
            </div>
            <div className="flex items-center gap-3 self-start sm:self-auto">
              <div className="px-3 py-1.5 rounded-lg bg-black text-white text-xs font-extrabold tracking-wider uppercase tabular-nums">
                {referralInfo.referralCount || 0} {Number(referralInfo.referralCount) === 1 ? "Referred" : "Referred"}
              </div>
              <button
                type="button"
                onClick={() => navigateToSection("referrals")}
                className="text-[11px] font-bold uppercase tracking-wider text-neutral-900 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>View All</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="rounded-lg bg-neutral-50 border border-neutral-200 px-3.5 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Total People Referred</p>
              <p className="text-lg font-extrabold text-neutral-900 tabular-nums mt-0.5">
                {referralInfo.referralCount || 0}
              </p>
            </div>
            <div className="rounded-lg bg-neutral-50 border border-neutral-200 px-3.5 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Your Referral Code</p>
              <p className="text-sm font-extrabold font-mono text-neutral-900 mt-1">
                {referralInfo.referralCode}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={`${origin}/register?ref=${encodeURIComponent(referralInfo.referralCode)}`}
              aria-label="Referral link"
              onClick={(e) => e.currentTarget.select()}
              className="flex-1 px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-lg text-xs font-mono text-neutral-800 focus:outline-none focus:border-black"
            />
            <button
              type="button"
              onClick={async () => {
                const url = `${origin}/register?ref=${encodeURIComponent(referralInfo.referralCode)}`;
                try {
                  await navigator.clipboard.writeText(url);
                  setCopiedQuickLink(true);
                  if (showToast) showToast("success", "Referral link copied!");
                  setTimeout(() => setCopiedQuickLink(false), 2000);
                } catch (_) {
                  if (showToast) showToast("error", "Please copy the referral link manually.");
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors shrink-0 cursor-pointer"
            >
              {copiedQuickLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedQuickLink ? "Copied" : "Copy Link"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Profile Form Card */}
      <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 mb-6 border-b border-neutral-100">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-wider text-neutral-900">
              Profile Information
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Personal contact details and apparel fit preferences.
            </p>
          </div>
          {edit ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetCancel}
                disabled={savingProfile}
                className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-neutral-700 bg-white border border-neutral-300 rounded-lg hover:border-black hover:bg-neutral-50 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveProfile}
                disabled={savingProfile}
                className="px-5 py-2 text-xs font-bold uppercase tracking-wider text-white bg-black rounded-lg hover:bg-neutral-800 transition-colors flex items-center gap-1.5 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
              >
                {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{savingProfile ? "Saving..." : "Save Changes"}</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setEdit(true)}
              className="px-5 py-2 text-xs font-bold uppercase tracking-wider text-white bg-black rounded-lg hover:bg-neutral-800 transition-colors w-fit focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
            >
              Edit Profile
            </button>
          )}
        </div>

        {/* Photo Upload Control Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-6 mb-6 border-b border-neutral-100">
          <div className="w-16 h-16 rounded-full overflow-hidden bg-black text-white border border-neutral-200 flex items-center justify-center text-xl font-extrabold flex-shrink-0">
            {isUploading ? (
              <Loader2 className="w-6 h-6 animate-spin text-white" />
            ) : activeAvatarSrc && !avatarImgFailed ? (
              <img
                src={activeAvatarSrc}
                alt={activeUser?.name || "Profile photo"}
                onError={() => setAvatarImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : activeUser?.name ? (
              <span>{displayInitial}</span>
            ) : (
              <User className="w-6 h-6 text-white" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <label
                htmlFor="avatarUploadSection"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold uppercase tracking-wider border border-neutral-300 rounded-lg hover:border-black bg-white text-neutral-900 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isUploading ? "Uploading..." : "Upload Photo"}</span>
              </label>
              <input
                type="file"
                id="avatarUploadSection"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={handleImageUpload}
              />
              <span className="text-[11px] text-neutral-500">JPG, PNG, or WebP · Max 2MB</span>
            </div>
            {avatarError && (
              <p className="text-xs text-red-700 mt-2 font-medium">{avatarError}</p>
            )}
          </div>
        </div>

        {/* Core Identity & Contact */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6">
          <FieldBlock
            label="Full Name"
            value={formData.name}
            edit={edit}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            placeholder="e.g. Tanvir Ahmed"
          />
          <FieldBlock
            label="Email Address"
            value={activeUser?.email || ""}
            edit={edit}
            disabled={true}
          />
          <div>
            <FieldBlock
              label="Phone Number"
              value={formData.phone}
              edit={edit}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              placeholder="e.g. 017XXXXXXXX"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1.5">
              Primary Address
            </label>
            <div className="font-medium px-3.5 py-2.5 rounded-lg min-h-[42px] flex items-center justify-between gap-2 border border-neutral-200/80 text-sm bg-neutral-50/70">
              <span className={formData.address ? "text-neutral-900 truncate" : "text-neutral-400 italic"}>
                {formData.address || "Manage in Addresses tab"}
              </span>
              <button
                type="button"
                onClick={() => navigateToSection("addresses")}
                className="text-[11px] font-bold uppercase tracking-wider text-neutral-900 hover:underline flex-shrink-0"
              >
                Manage
              </button>
            </div>
          </div>
        </div>

        {/* Optional Personal Details */}
        <div className="pt-5 mb-6 border-t border-neutral-100">
          <div className="flex items-center gap-2 mb-4">
            <Calendar className="w-4 h-4 text-neutral-800" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-900">
              Optional Personal Details
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1.5">
                Birthday <span className="font-normal text-neutral-400">(Optional)</span>
              </label>
              {edit ? (
                <input
                  type="date"
                  value={formData.birthday || ""}
                  max={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => setFormData({ ...formData, birthday: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-black focus:ring-2 focus:ring-black/10 text-sm"
                />
              ) : (
                <p
                  className={`font-medium px-3.5 py-2.5 rounded-lg min-h-[42px] flex items-center border border-neutral-200/80 text-sm ${
                    formData.birthday ? "text-neutral-900 bg-neutral-50/70" : "text-neutral-400 bg-neutral-50/50 italic"
                  }`}
                >
                  {formData.birthday || "Not provided (optional)"}
                </p>
              )}
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1.5">
                Gender <span className="font-normal text-neutral-400">(Optional)</span>
              </label>
              {edit ? (
                <select
                  value={formData.gender || ""}
                  onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-black focus:ring-2 focus:ring-black/10 text-sm"
                >
                  {GENDER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              ) : (
                <p
                  className={`font-medium px-3.5 py-2.5 rounded-lg min-h-[42px] flex items-center border border-neutral-200/80 text-sm ${
                    formData.gender ? "text-neutral-900 bg-neutral-50/70" : "text-neutral-400 bg-neutral-50/50 italic"
                  }`}
                >
                  {formData.gender ? genderLabel : "Not shared (optional)"}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Clothing Size Preferences */}
        <div className="pt-5 border-t border-neutral-100">
          <div className="flex items-center gap-2 mb-4">
            <Ruler className="w-4 h-4 text-neutral-800" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-900">
              Clothing Size Preferences
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1.5">
                Tops / Tees / Hoodies
              </label>
              {edit ? (
                <select
                  value={formData.sizePreferences?.topSize || ""}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      sizePreferences: { ...formData.sizePreferences, topSize: e.target.value },
                    })
                  }
                  className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-black focus:ring-2 focus:ring-black/10 text-sm"
                >
                  <option value="">Select top size</option>
                  {CLOTHING_SIZE_OPTIONS.topSizes.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              ) : (
                <p
                  className={`font-bold px-3.5 py-2.5 rounded-lg min-h-[42px] flex items-center border border-neutral-200/80 text-sm ${
                    formData.sizePreferences?.topSize
                      ? "text-neutral-900 bg-neutral-50/70"
                      : "text-neutral-400 font-normal bg-neutral-50/50 italic"
                  }`}
                >
                  {formData.sizePreferences?.topSize || "Not set yet"}
                </p>
              )}
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1.5">
                Bottoms / Pants / Cargo
              </label>
              {edit ? (
                <select
                  value={formData.sizePreferences?.bottomSize || ""}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      sizePreferences: { ...formData.sizePreferences, bottomSize: e.target.value },
                    })
                  }
                  className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-black focus:ring-2 focus:ring-black/10 text-sm"
                >
                  <option value="">Select bottom size</option>
                  {CLOTHING_SIZE_OPTIONS.bottomSizes.map((s) => (
                    <option key={s} value={s}>
                      Waist {s}
                    </option>
                  ))}
                </select>
              ) : (
                <p
                  className={`font-bold px-3.5 py-2.5 rounded-lg min-h-[42px] flex items-center border border-neutral-200/80 text-sm ${
                    formData.sizePreferences?.bottomSize
                      ? "text-neutral-900 bg-neutral-50/70"
                      : "text-neutral-400 font-normal bg-neutral-50/50 italic"
                  }`}
                >
                  {formData.sizePreferences?.bottomSize
                    ? `Waist ${formData.sizePreferences.bottomSize}`
                    : "Not set yet"}
                </p>
              )}
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1.5">
                Preferred Fit
              </label>
              {edit ? (
                <select
                  value={formData.sizePreferences?.fit || ""}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      sizePreferences: { ...formData.sizePreferences, fit: e.target.value },
                    })
                  }
                  className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-black focus:ring-2 focus:ring-black/10 text-sm"
                >
                  <option value="">Select fit</option>
                  {CLOTHING_SIZE_OPTIONS.fits.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              ) : (
                <p
                  className={`font-medium px-3.5 py-2.5 rounded-lg min-h-[42px] flex items-center border border-neutral-200/80 text-sm ${
                    formData.sizePreferences?.fit
                      ? "text-neutral-900 bg-neutral-50/70"
                      : "text-neutral-400 bg-neutral-50/50 italic"
                  }`}
                >
                  {formData.sizePreferences?.fit || "Not set yet"}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function FieldBlock({ label, value, edit, disabled = false, onChange, placeholder = "" }) {
  return (
    <div>
      <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1.5">
        {label}
      </label>
      {edit && !disabled ? (
        <input
          value={value || ""}
          onChange={onChange}
          placeholder={placeholder || `Enter ${label.toLowerCase()}`}
          className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-black focus:ring-2 focus:ring-black/10 text-sm transition-colors"
        />
      ) : (
        <p
          className={`font-medium px-3.5 py-2.5 rounded-lg min-h-[42px] flex items-center border border-neutral-200/80 text-sm ${
            value ? "text-neutral-900 bg-neutral-50/70" : "text-neutral-400 bg-neutral-50/50 italic"
          }`}
        >
          {value || "Not provided yet"}
        </p>
      )}
    </div>
  );
}
