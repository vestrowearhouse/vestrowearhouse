'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit,
  Loader2,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9\u0980-\u09FF]+/g, '-')
    .replace(/--+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default function BrandsPage() {
  const [brands, setBrands] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [banner, setBanner] = useState(null);

  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [formError, setFormError] = useState(null);
  const fileRef = useRef(null);

  const [form, setForm] = useState({
    name_en: '',
    name_bn: '',
    slug: '',
    logo: '',
    description: '',
    is_featured: false,
    is_active: true,
  });

  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchBrands = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: '20' });
      if (query) qs.set('q', query);
      const res = await fetch(`/api/admin/brands?${qs.toString()}`, { credentials: 'include' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Failed to load brands (HTTP ${res.status})`);
      }
      setBrands(data.brands || []);
      setPagination(data.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err?.message || 'Unable to load brands');
    } finally {
      setLoading(false);
    }
  }, [page, query]);

  useEffect(() => {
    fetchBrands();
  }, [fetchBrands]);

  const notify = (type, text) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4000);
  };

  const openModal = (brand = null) => {
    setFormError(null);
    if (brand) {
      setEditing(brand);
      setSlugTouched(true);
      setForm({
        name_en: brand.name_en || '',
        name_bn: brand.name_bn || '',
        slug: brand.slug || '',
        logo: brand.logo || '',
        description: brand.description || '',
        is_featured: Boolean(brand.is_featured),
        is_active: brand.is_active !== false,
      });
    } else {
      setEditing(null);
      setSlugTouched(false);
      setForm({
        name_en: '',
        name_bn: '',
        slug: '',
        logo: '',
        description: '',
        is_featured: false,
        is_active: true,
      });
    }
    setModalOpen(true);
  };

  const handleFilePick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, logo: reader.result }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const method = editing ? 'PATCH' : 'POST';
      const payload = editing ? { id: editing.id, ...form } : form;
      const res = await fetch('/api/admin/brands', {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Failed to save brand');
      }
      setModalOpen(false);
      notify('success', editing ? `Updated "${data.brand.name_en}".` : `Created "${data.brand.name_en}".`);
      fetchBrands();
    } catch (err) {
      setFormError(err?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggle = async (brand, field) => {
    const nextVal = !brand[field];
    try {
      const res = await fetch('/api/admin/brands', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ id: brand.id, [field]: nextVal }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Update failed');
      setBrands((prev) => prev.map((b) => (b.id === brand.id ? data.brand : b)));
    } catch (err) {
      notify('error', err?.message || 'Toggle failed');
    }
  };

  const handleDelete = async (brand) => {
    if (brand.product_count > 0) {
      notify('error', `Cannot delete "${brand.name_en}": ${brand.product_count} product(s) still reference this brand.`);
      return;
    }
    if (!confirm(`Delete brand "${brand.name_en}"?`)) return;
    try {
      const res = await fetch(`/api/admin/brands?id=${encodeURIComponent(brand.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Delete failed');
      }
      notify('success', data.message);
      fetchBrands();
    } catch (err) {
      notify('error', err?.message || 'Failed to delete brand');
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-10">
      {/* Header */}
      <div className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-neutral-400 mb-1">Catalog Management</p>
          <h1 className="text-2xl font-black uppercase tracking-wider text-black">Brands</h1>
          <p className="text-xs text-neutral-500 mt-1">Manage store brands, bilingual names, Cloudinary logos, and featured visibility.</p>
        </div>
        <button
          onClick={() => openModal(null)}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Brand
        </button>
      </div>

      {banner && (
        <div
          className={`p-4 rounded-xl text-xs font-bold flex items-center gap-2.5 border ${
            banner.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          {banner.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by English/Bengali name or slug..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs focus:outline-none focus:border-black focus:bg-white"
          />
        </div>
        <span className="text-xs font-semibold text-neutral-500">
          Total Brands: <strong className="text-black">{pagination.total}</strong>
        </span>
      </div>

      {/* Table / States */}
      {error ? (
        <div className="bg-white rounded-2xl p-8 border border-rose-200 text-center space-y-3">
          <p className="text-xs font-bold text-rose-800">{error}</p>
          <button
            onClick={fetchBrands}
            className="px-4 py-2 bg-black text-white rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="bg-white rounded-2xl p-12 border border-neutral-200 text-center">
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-black mb-2" />
          <p className="text-xs text-neutral-500 font-semibold">Loading brands...</p>
        </div>
      ) : brands.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 border border-neutral-200 text-center space-y-3">
          <Award className="w-8 h-8 text-neutral-400 mx-auto" />
          <p className="text-sm font-bold text-neutral-900">No brands found</p>
          <p className="text-xs text-neutral-500">Create your first brand to organize catalog products.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 text-neutral-500 font-bold uppercase tracking-wider text-[10px] border-b border-neutral-200">
                <tr>
                  <th className="px-5 py-3.5">Brand</th>
                  <th className="px-4 py-3.5">Bengali Name</th>
                  <th className="px-4 py-3.5">Slug</th>
                  <th className="px-4 py-3.5 text-center">Products</th>
                  <th className="px-4 py-3.5 text-center">Featured</th>
                  <th className="px-4 py-3.5 text-center">Active</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-medium">
                {brands.map((brand) => (
                  <tr key={brand.id} className="hover:bg-neutral-50 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center overflow-hidden shrink-0">
                          {brand.logo ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={brand.logo} alt={brand.name_en} className="w-full h-full object-contain p-1" />
                          ) : (
                            <Award className="w-4 h-4 text-neutral-400" />
                          )}
                        </div>
                        <div>
                          <div className="font-bold text-neutral-900">{brand.name_en}</div>
                          {brand.description && (
                            <div className="text-[11px] text-neutral-500 line-clamp-1 max-w-xs">{brand.description}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-neutral-700">{brand.name_bn || '—'}</td>
                    <td className="px-4 py-3.5 font-mono text-[11px] text-neutral-600">{brand.slug}</td>
                    <td className="px-4 py-3.5 text-center">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-neutral-100 text-neutral-800 border border-neutral-200">
                        {brand.product_count}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <button
                        onClick={() => handleQuickToggle(brand, 'is_featured')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border cursor-pointer ${
                          brand.is_featured
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-neutral-100 text-neutral-500 border-neutral-200'
                        }`}
                      >
                        <Star className="w-3 h-3" />
                        {brand.is_featured ? 'Featured' : 'Standard'}
                      </button>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <button
                        onClick={() => handleQuickToggle(brand, 'is_active')}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border cursor-pointer ${
                          brand.is_active
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-neutral-100 text-neutral-500 border-neutral-200'
                        }`}
                      >
                        {brand.is_active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => openModal(brand)}
                          className="p-2 rounded-lg border border-neutral-200 hover:border-black text-neutral-700 hover:text-black cursor-pointer"
                          title="Edit Brand"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(brand)}
                          className={`p-2 rounded-lg border cursor-pointer ${
                            brand.product_count > 0
                              ? 'border-neutral-200 text-neutral-400 hover:text-rose-700 hover:border-rose-200'
                              : 'border-rose-200 text-rose-700 hover:bg-rose-50'
                          }`}
                          title={brand.product_count > 0 ? `Blocked: ${brand.product_count} linked products` : 'Delete Brand'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="px-5 py-3 border-t border-neutral-100 flex items-center justify-between text-xs">
              <span className="text-neutral-600">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-neutral-200 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <button
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-neutral-200 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-2xl border border-neutral-200 shadow-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase tracking-wider text-black">
                {editing ? 'Edit Brand' : 'Create Brand'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-neutral-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
                {formError}
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold uppercase text-[10px] text-neutral-600 mb-1">
                    Name (English) *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name_en}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        name_en: val,
                        slug: slugTouched ? prev.slug : slugify(val),
                      }));
                    }}
                    placeholder="Vestro Studio"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl focus:outline-none focus:border-black"
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-[10px] text-neutral-600 mb-1">
                    Name (Bengali)
                  </label>
                  <input
                    type="text"
                    value={form.name_bn}
                    onChange={(e) => setForm((prev) => ({ ...prev, name_bn: e.target.value }))}
                    placeholder="ভেস্ট্রো স্টুডিও"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl focus:outline-none focus:border-black"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold uppercase text-[10px] text-neutral-600 mb-1">Slug *</label>
                <input
                  type="text"
                  required
                  value={form.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setForm((prev) => ({ ...prev, slug: slugify(e.target.value) }));
                  }}
                  placeholder="vestro-studio"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl font-mono focus:outline-none focus:border-black"
                />
              </div>

              <div>
                <label className="block font-bold uppercase text-[10px] text-neutral-600 mb-1">
                  Logo (Cloudinary Upload or URL)
                </label>
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center overflow-hidden shrink-0">
                    {form.logo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={form.logo} alt="Logo preview" className="w-full h-full object-contain p-1" />
                    ) : (
                      <Award className="w-5 h-5 text-neutral-400" />
                    )}
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <input
                      type="text"
                      value={form.logo}
                      onChange={(e) => setForm((prev) => ({ ...prev, logo: e.target.value }))}
                      placeholder="https://... or upload image file"
                      className="w-full px-3 py-1.5 bg-neutral-50 border border-neutral-300 rounded-lg text-xs focus:outline-none focus:border-black"
                    />
                    <input ref={fileRef} type="file" accept="image/*" onChange={handleFilePick} className="hidden" />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-900 font-semibold border border-neutral-300 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Logo File
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold uppercase text-[10px] text-neutral-600 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Optional brand overview..."
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl focus:outline-none focus:border-black"
                />
              </div>

              <div className="flex items-center gap-6 pt-1">
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_featured}
                    onChange={(e) => setForm((prev) => ({ ...prev, is_featured: e.target.checked }))}
                    className="accent-black"
                  />
                  Featured Brand
                </label>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                    className="accent-black"
                  />
                  Active
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Brand'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
