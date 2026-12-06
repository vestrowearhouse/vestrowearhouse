'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import React from 'react';
import Link from 'next/link';
import { 
  Plus,
  Edit,
  Trash2,
  Folder,
  ArrowRight,
  Loader2,
  X,
  Layout,
  Save,
  Sparkles,
  Search,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Filter,
  Upload
} from 'lucide-react';

// --- Helper Functions ---
const generateSlug = (name) => {
  if (!name) return '';
  const cleaned = name
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9\u0980-\u09FF]+/g, '-')
    .replace(/--+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
  return cleaned || `cat-${Date.now().toString(36)}`;
};

// --- API Functions ---
const api = {
  fetchCategories: async () => {
    const res = await fetch(`/api/categories?nested=true&t=${Date.now()}`, { 
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache'
      }
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to fetch categories');
    }
    const data = await res.json();
    return data.categories || [];
  },
  createCategory: async (category) => {
    const res = await fetch('/api/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(category),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create category');
    return data;
  },
  updateCategory: async (id, category) => {
    const res = await fetch(`/api/categories/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(category),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update category');
    return data;
  },
  deleteCategory: async (id) => {
    const res = await fetch(`/api/categories/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete category');
    return data;
  },
};

// --- Components ---

const CategoryModal = ({ category, categories, onSave, onCancel, isSaving = false }) => {
  const [formData, setFormData] = useState({
    name: category?.name || '',
    slug: category?.slug || '',
    parent_id: category?.parent_id || null,
    status: category?.status || 'active',
    sort_order: category?.sort_order ?? 0,
    icon: category?.icon || '📦',
    iconType: category?.icon_type || 'emoji',
    image: category?.image || '',
    customCode: category?.custom_code || '',
    isFeatured: category?.isFeatured || false,
  });
  const [isSlugCustom, setIsSlugCustom] = useState(Boolean(category?.slug));
  const [isGeneratingIcon, setIsGeneratingIcon] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const catFileInputRef = useRef(null);

  const handleCategoryImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const uploadData = new FormData();
      uploadData.append('file', file);
      uploadData.append('folder', 'vestro-wear/categories');
      const res = await fetch('/api/admin/media', { method: 'POST', body: uploadData });
      const data = await res.json();
      if (res.ok && data.url) {
        setFormData(prev => ({ ...prev, image: data.url }));
      } else {
        alert(data.error || 'Failed to upload category image');
      }
    } catch (err) {
      alert('Error uploading image: ' + err.message);
    } finally {
      setUploadingImage(false);
      if (catFileInputRef.current) catFileInputRef.current.value = '';
    }
  };

  const handleGenerateAIIcons = async () => {
    if (!formData.name) {
      alert("Please enter a Category Name first.");
      return;
    }
    setIsGeneratingIcon(true);
    try {
      const res = await fetch('/api/ai/category-icon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ categoryName: formData.name })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate');
      
      setFormData(prev => ({
        ...prev,
        icon: data.emoji || prev.icon,
        customCode: data.customCode || prev.customCode,
        iconType: data.customCode ? 'custom' : 'emoji'
      }));
    } catch (err) {
      console.error(err);
      alert('Error generating icons: ' + err.message);
    } finally {
      setIsGeneratingIcon(false);
    }
  };

  const handleNameChange = (e) => {
    const newName = e.target.value;
    setFormData(prev => ({
      ...prev,
      name: newName,
      slug: isSlugCustom ? prev.slug : generateSlug(newName)
    }));
  };

  const handleSlugChange = (e) => {
    setIsSlugCustom(true);
    setFormData(prev => ({
      ...prev,
      slug: e.target.value
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const finalSlug = (formData.slug || '').trim() || generateSlug(formData.name);
    const dataToSave = {
      ...formData,
      slug: finalSlug,
      parent_id: (formData.parent_id === 'null' || formData.parent_id === '') ? null : formData.parent_id,
    };
    onSave(dataToSave);
  };

  const renderCategoryOptions = (cats, level = 0) => {
    let options = [];
    cats.forEach(cat => {
      const catId = cat.id || cat._id;
      if (category && category.id === catId) return;
      
      options.push(
        <option key={catId} value={catId}>
          {'--'.repeat(level)} {level > 0 && '→'} {cat.name}
        </option>
      );
      if (cat.subcategories) {
        options = options.concat(renderCategoryOptions(cat.subcategories, level + 1));
      }
    });
    return options;
  };

  return (
    <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white border border-gray-100 shadow-2xl rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="p-6 border-b border-gray-100 bg-gray-50/50 flex justify-between items-center">
          <div>
            <h2 className="text-xl font-bold text-gray-800">{category ? 'Edit Category' : 'Create New Category'}</h2>
            <p className="text-sm text-gray-500 mt-1">Organize your product hierarchy</p>
          </div>
          <button onClick={onCancel} className="p-2 text-gray-400 hover:bg-gray-200 hover:text-gray-600 rounded-full transition-colors">
            <X size={20} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Category Name <span className="text-red-500">*</span></label>
            <input
              type="text"
              placeholder="e.g. Men's Fashion, Electronics"
              value={formData.name}
              onChange={handleNameChange}
              className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-black/10 focus:border-black transition-all"
              required
            />
          </div>
          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="block text-sm font-medium text-gray-700">URL Slug <span className="text-red-500">*</span></label>
              <button
                type="button"
                onClick={() => {
                  setIsSlugCustom(false);
                  setFormData(prev => ({ ...prev, slug: generateSlug(prev.name) }));
                }}
                className="text-xs text-black hover:underline font-medium"
              >
                Auto-generate
              </button>
            </div>
            <input
              type="text"
              value={formData.slug}
              onChange={handleSlugChange}
              placeholder="e.g. electronics or smart-watch"
              className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-black/10 focus:border-black transition-all font-mono text-sm"
              required
            />
            <p className="text-xs text-gray-500 mt-1">
              ক্যাটাগরির নামের সাথে স্বয়ংক্রিয়ভাবে তৈরি হয়, অথবা আপনি নিজের পছন্দমতো ইংরেজি/বাংলা স্লাগ লিখতে পারেন।
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Parent Category</label>
              <select
                value={formData.parent_id || 'null'}
                onChange={(e) => setFormData({ ...formData, parent_id: e.target.value })}
                className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-black/10 focus:border-black transition-all"
              >
                <option value="null">None (Root Category)</option>
                {renderCategoryOptions(categories)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
                <select
                  value={formData.status || 'active'}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-black/10 focus:border-black transition-all"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Sort Order</label>
                <input
                  type="number"
                  value={formData.sort_order ?? 0}
                  onChange={(e) => setFormData({ ...formData, sort_order: Number(e.target.value) || 0 })}
                  className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-black/10 focus:border-black transition-all"
                />
              </div>
            </div>
          </div>

          {/* Cover Image for Homepage Featured Categories & Storefront */}
          <div className="bg-gray-50 p-4 rounded-lg border border-gray-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-semibold text-gray-800">Category Cover Image (Homepage Card)</label>
              <input
                type="file"
                ref={catFileInputRef}
                onChange={handleCategoryImageUpload}
                accept="image/*"
                className="hidden"
              />
              <button
                type="button"
                onClick={() => catFileInputRef.current?.click()}
                disabled={uploadingImage}
                className="text-xs bg-black hover:bg-neutral-800 text-white font-medium px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {uploadingImage ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                <span>{uploadingImage ? 'Uploading...' : 'Upload Image'}</span>
              </button>
            </div>
            <div className="flex items-center gap-3">
              {formData.image && (
                <div className="w-14 h-16 border border-gray-200 rounded-lg overflow-hidden bg-white shrink-0">
                  <img src={formData.image} alt="Preview" className="w-full h-full object-cover" />
                </div>
              )}
              <input
                type="text"
                placeholder="https://res.cloudinary.com/... or click Upload Image"
                value={formData.image}
                onChange={(e) => setFormData({ ...formData, image: e.target.value })}
                className="w-full bg-white border border-gray-300 rounded-lg px-3.5 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-black/10 focus:border-black transition-all"
              />
            </div>
            <p className="text-[11px] text-gray-500">Shown on the homepage Featured Categories 4:5 portrait cards and categories directory.</p>
          </div>
          
          {/* Icon/Design Options */}
          <div className="bg-gray-50 p-4 rounded-lg border border-gray-200 space-y-4">
            <div className="flex justify-between items-center border-b border-gray-200 pb-2">
              <div className="flex gap-4">
                {['emoji', 'image', 'custom'].map(type => (
                  <label key={type} className="flex items-center cursor-pointer">
                    <input
                      type="radio"
                      name="iconType"
                      value={type}
                      checked={formData.iconType === type}
                      onChange={(e) => setFormData({ ...formData, iconType: e.target.value })}
                      className="w-4 h-4 text-black border-gray-300 focus:ring-black/10 focus:border-black"
                    />
                    <span className="ml-2 text-sm font-medium text-gray-700 capitalize">
                      {type === 'custom' ? 'Custom Code' : type}
                    </span>
                  </label>
                ))}
              </div>
              
              <button 
                type="button" 
                onClick={handleGenerateAIIcons}
                disabled={isGeneratingIcon}
                className="text-xs bg-black text-white hover:bg-neutral-800 font-medium px-3 py-1.5 rounded-lg flex items-center gap-1 transition-colors disabled:opacity-50"
              >
                {isGeneratingIcon ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                Generate with AI
              </button>
            </div>

            {formData.iconType === 'emoji' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Emoji Icon</label>
                <input
                  type="text"
                  placeholder="e.g. 📱, 💻, 👗"
                  value={formData.icon}
                  onChange={(e) => setFormData({ ...formData, icon: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-black/10 focus:border-black transition-all"
                />
                <p className="text-xs text-gray-500 mt-1">Windows এ উইন্ডোজ বাটন + ফুলস্টপ (Win + .) চাপলে ইমোজি কীবোর্ড আসবে।</p>
              </div>
            )}

            {formData.iconType === 'custom' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Custom HTML/JSX Code</label>
                <textarea
                  rows="4"
                  placeholder='<div style="background: red; width: 100%; height: 100%;">...</div>'
                  value={formData.customCode}
                  onChange={(e) => setFormData({ ...formData, customCode: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-black/10 focus:border-black transition-all font-mono text-sm"
                />
                <p className="text-xs text-gray-500 mt-1">Paste your custom SVG or HTML code here.</p>
              </div>
            )}
          </div>
          <div className="flex items-center mt-2 mb-4">
            <input
              type="checkbox"
              id="isFeatured"
              checked={formData.isFeatured}
              onChange={(e) => setFormData({ ...formData, isFeatured: e.target.checked })}
              className="w-4 h-4 text-black border-gray-300 rounded focus:ring-black/10 focus:border-black"
            />
            <label htmlFor="isFeatured" className="ml-2 block text-sm text-gray-900">
              Feature on Homepage (Featured Categories &amp; New &amp; Popular Tabs)
            </label>
          </div>

          <div className="flex justify-end gap-3 pt-6 border-t border-gray-100 mt-6">
            <button 
              type="button" 
              onClick={onCancel} 
              disabled={isSaving}
              className="px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button 
              type="submit" 
              disabled={isSaving || !formData.name.trim()}
              className="px-6 py-2.5 text-sm font-medium text-white bg-black hover:bg-neutral-800 shadow-sm rounded-lg transition-colors flex items-center gap-2 disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save size={16} />
                  {category ? 'Update Category' : 'Save Category'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const CategoryRow = ({ category, level = 0, onEdit, onDelete, renderChildren = false }) => {
  const indent = level * 28;
  return (
    <>
      <div className="flex items-center text-sm py-3.5 px-6 border-b border-gray-100 hover:bg-neutral-100/40 transition-colors group">
        <div className="w-1/2 flex items-center" style={{ paddingLeft: `${indent}px` }}>
          {level === 0 ? (
            <div className="w-9 h-9 rounded-lg bg-neutral-100 border border-neutral-200 flex items-center justify-center mr-3 shrink-0 text-base overflow-hidden">
              {category.image ? (
                <img src={category.image} alt={category.name} className="w-full h-full object-cover" />
              ) : (
                category.icon || <Folder size={16} className="text-black" />
              )}
            </div>
          ) : (
            <div className="flex items-center mr-2 text-gray-400 shrink-0">
              <ArrowRight size={14} className="mr-1.5" />
              {category.icon && <span className="mr-1 text-sm">{category.icon}</span>}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className={`block truncate ${level === 0 ? 'font-bold text-gray-900 text-sm' : 'font-medium text-gray-700 text-sm'}`}>
                {category.name}
              </span>
              {category.isFeatured && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-black text-white rounded shrink-0">
                  Home
                </span>
              )}
            </div>
            {category.parentName && (
              <span className="text-[11px] text-gray-400 flex items-center gap-1">
                Parent: {category.parentName}
              </span>
            )}
          </div>
        </div>
        <div className="w-1/4 text-gray-500 font-mono text-xs truncate pr-2">/{category.slug}</div>
        <div className="w-1/4">
          <span className={`px-2.5 py-1 text-xs font-semibold uppercase rounded-full ${
            category.status === 'active' 
              ? 'bg-green-50 text-green-700 border border-green-200' 
              : 'bg-gray-100 text-gray-600 border border-gray-200'
          }`}>
            {category.status || 'active'}
          </span>
        </div>
        <div className="w-1/4 flex justify-end items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button onClick={() => onEdit(category)} className="p-2 text-black hover:bg-neutral-200 rounded-lg transition-colors" title="Edit">
            <Edit size={16} />
          </button>
          <button onClick={() => onDelete(category.id || category._id)} className="p-2 text-red-600 hover:bg-red-100 rounded-lg transition-colors" title="Delete">
            <Trash2 size={16} />
          </button>
        </div>
      </div>
      {renderChildren && category.subcategories && category.subcategories.map(sub => (
        <CategoryRow key={sub.id || sub._id} category={sub} level={level + 1} onEdit={onEdit} onDelete={onDelete} renderChildren={renderChildren} />
      ))}
    </>
  );
};

const SearchableCategorySelect = ({ value, onChange, options }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const wrapperRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedOption = options.find(o => o.id === value);
  const filteredOptions = options.filter(o => (o.name || '').toLowerCase().includes((search || '').toLowerCase()));

  return (
    <div ref={wrapperRef} className="relative w-full text-xs">
      <div 
        className="w-full border border-gray-300 rounded p-1.5 flex justify-between items-center cursor-pointer bg-white overflow-hidden"
        onClick={() => { setIsOpen(!isOpen); setSearch(''); }}
      >
        <span className="truncate whitespace-nowrap overflow-hidden text-ellipsis w-[calc(100%-14px)]">{selectedOption ? selectedOption.name : '- Empty -'}</span>
        <ChevronDown size={12} className="text-gray-400 shrink-0" />
      </div>
      {isOpen && (
        <div className="absolute z-50 w-full mt-1 bg-white border border-gray-200 rounded shadow-lg">
          <div className="p-1.5 border-b border-gray-100 sticky top-0 bg-white">
            <div className="flex items-center gap-1 bg-gray-50 rounded px-1.5 py-1">
              <Search size={10} className="text-gray-400" />
              <input
                type="text"
                autoFocus
                placeholder="Search..."
                className="w-full bg-transparent outline-none border-none text-xs"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="max-h-40 overflow-y-auto">
            <div 
              className="p-1.5 hover:bg-gray-50 cursor-pointer text-gray-500"
              onClick={() => { onChange(''); setIsOpen(false); }}
            >
              - Empty -
            </div>
            {filteredOptions.length > 0 ? filteredOptions.map(opt => (
              <div 
                key={opt.id}
                className={`p-1.5 hover:bg-gray-50 cursor-pointer ${opt.id === value ? 'bg-neutral-100 text-black' : ''}`}
                onClick={() => { onChange(opt.id); setIsOpen(false); }}
              >
                {'--'.repeat(opt.level)} {opt.name}
              </div>
            )) : (
              <div className="p-1.5 text-gray-400 text-center italic">No results</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const CategoryLayoutManager = ({ categories }) => {
  const [slots, setSlots] = useState(() => Array.from({ length: 4 }, () => ({ id: null, image: '' })));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingSlot, setEditingSlot] = useState(null);
  const [slotImageUrl, setSlotImageUrl] = useState('');
  const [uploadingSlotImg, setUploadingSlotImg] = useState(false);
  const slotFileRef = useRef(null);

  useEffect(() => {
    const fetchLayout = async () => {
      try {
        const res = await fetch(`/api/admin/categories/layout?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.layout?.featured)) {
            setSlots(data.layout.featured);
          }
        }
      } catch (err) {
        console.error('Error fetching layout:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchLayout();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/categories/layout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ featured: slots })
      });
      const data = await res.json();
      if (res.ok) {
        try {
          localStorage.setItem('vestro_categories_updated', Date.now().toString());
        } catch (_) {}
        alert('Homepage featured categories saved successfully!');
      } else {
        alert(data.error || 'Failed to save layout');
      }
    } catch (err) {
      alert('Failed to save layout');
    } finally {
      setSaving(false);
    }
  };

  const updateSlotId = (index, id) => {
    setSlots(prev => prev.map((s, idx) => (idx === index ? { ...s, id: id || null } : s)));
  };

  const openSlotEditor = (index) => {
    setSlotImageUrl(slots[index]?.image || '');
    setEditingSlot(index);
  };

  const saveSlotEditor = () => {
    setSlots(prev => prev.map((s, idx) => (idx === editingSlot ? { ...s, image: slotImageUrl.trim() } : s)));
    setEditingSlot(null);
  };

  const handleSlotImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSlotImg(true);
    try {
      const uploadData = new FormData();
      uploadData.append('file', file);
      uploadData.append('folder', 'vestro-wear/categories');
      const res = await fetch('/api/admin/media', { method: 'POST', body: uploadData });
      const data = await res.json();
      if (res.ok && data.url) {
        setSlotImageUrl(data.url);
      } else {
        alert(data.error || 'Failed to upload image');
      }
    } catch (err) {
      alert('Upload error: ' + err.message);
    } finally {
      setUploadingSlotImg(false);
      if (slotFileRef.current) slotFileRef.current.value = '';
    }
  };

  const flattenCats = [];
  const flatten = (cats, level = 0) => {
    if (!Array.isArray(cats)) return;
    cats.forEach(c => {
      flattenCats.push({ ...c, level });
      if (c.subcategories) flatten(c.subcategories, level + 1);
    });
  };
  flatten(categories);

  const catById = new Map(flattenCats.map(c => [c.id, c]));

  if (loading) return <div className="p-4 text-center text-sm text-gray-500">Loading homepage category layout...</div>;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-6 relative">
      {editingSlot !== null && (
        <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
          <div className="bg-white border border-gray-100 shadow-2xl rounded-2xl w-full max-w-md overflow-hidden">
            <div className="p-5 border-b border-gray-100 bg-gray-50/50 flex justify-between items-center">
              <div>
                <h2 className="text-lg font-bold text-gray-800">Card {editingSlot + 1} Cover Photo Override</h2>
                <p className="text-xs text-gray-500 mt-0.5">Optional custom photo for this homepage featured card.</p>
              </div>
              <button onClick={() => setEditingSlot(null)} className="p-1.5 text-gray-400 hover:bg-gray-200 hover:text-gray-600 rounded-full">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-gray-700">Cover Image URL</label>
                <input
                  type="file"
                  ref={slotFileRef}
                  onChange={handleSlotImageUpload}
                  accept="image/*"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => slotFileRef.current?.click()}
                  disabled={uploadingSlotImg}
                  className="text-xs bg-black text-white hover:bg-neutral-800 px-3 py-1.5 rounded-lg flex items-center gap-1.5 disabled:opacity-50"
                >
                  {uploadingSlotImg ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                  <span>{uploadingSlotImg ? 'Uploading...' : 'Upload to Cloudinary'}</span>
                </button>
              </div>
              <input
                type="text"
                placeholder="Leave blank to use category's own cover image"
                value={slotImageUrl}
                onChange={(e) => setSlotImageUrl(e.target.value)}
                className="w-full bg-white border border-gray-300 rounded-lg px-3.5 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-black/10 focus:border-black"
              />
              {slotImageUrl && (
                <div className="aspect-[4/5] w-28 rounded-lg overflow-hidden border border-gray-200 bg-gray-50">
                  <img src={slotImageUrl} alt="Slot preview" className="w-full h-full object-cover" />
                </div>
              )}
              <div className="flex justify-between items-center pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setSlotImageUrl('')}
                  className="text-xs text-gray-500 hover:text-black underline"
                >
                  Reset to Category Image
                </button>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setEditingSlot(null)} className="px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100 rounded-lg">Cancel</button>
                  <button type="button" onClick={saveSlotEditor} className="px-4 py-2 text-xs font-medium text-white bg-black hover:bg-neutral-800 rounded-lg">Apply</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 mb-5">
        <div>
          <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <Layout size={20} className="text-black" />
            Homepage Featured Categories (4 Cards)
          </h2>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            Connected directly to the storefront &ldquo;FEATURED CATEGORIES&rdquo; section. Leave a slot empty to auto-fill from categories marked Home Featured.
          </p>
        </div>
        <button 
          onClick={handleSave} 
          disabled={saving}
          className="bg-black hover:bg-neutral-800 text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 disabled:opacity-50 shrink-0 self-start sm:self-auto"
        >
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          Save Homepage Layout
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        {slots.map((slot, index) => {
          const selectedCat = slot?.id ? catById.get(slot.id) : null;
          const previewImage = slot?.image || selectedCat?.image || '';
          return (
            <div
              key={`featured-slot-${index}`}
              className="bg-neutral-50 border border-neutral-200 rounded-xl p-3 flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  Card {index + 1}
                </span>
                {selectedCat && (
                  <button
                    type="button"
                    onClick={() => openSlotEditor(index)}
                    className="text-xs text-black hover:bg-neutral-200 px-2 py-1 rounded-md flex items-center gap-1 transition-colors"
                    title="Customize Homepage Card Photo"
                  >
                    <Edit size={12} />
                    <span>Photo</span>
                  </button>
                )}
              </div>

              <div className="relative aspect-[4/5] w-full rounded-lg overflow-hidden bg-neutral-200/70 border border-neutral-200 flex items-center justify-center">
                {previewImage ? (
                  <>
                    <img src={previewImage} alt={selectedCat?.name || `Card ${index + 1}`} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-2.5 text-white">
                      <p className="text-[11px] font-bold uppercase tracking-wider truncate">
                        {selectedCat?.name || 'Auto Featured'}
                      </p>
                      {slot?.image && (
                        <span className="text-[9px] text-neutral-200 block">Custom photo override</span>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="text-center px-3">
                    <Folder size={20} className="mx-auto text-neutral-400 mb-1" />
                    <p className="text-[11px] font-medium text-neutral-500">
                      {selectedCat ? selectedCat.name : 'Auto (Featured / Top Order)'}
                    </p>
                  </div>
                )}
              </div>

              <SearchableCategorySelect
                value={slot?.id || ''}
                onChange={(newId) => updateSlotId(index, newId)}
                options={flattenCats}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default function CategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('all');
  const [sortBy, setSortBy] = useState('sort_order');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.fetchCategories();
      setCategories(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error(error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  // Flatten categories in DFS order to preserve hierarchical relations
  const allFlatCategories = [];
  const flattenDFS = (cats, level = 0, parentName = '') => {
    if (!Array.isArray(cats)) return;
    cats.forEach(c => {
      allFlatCategories.push({ ...c, level, parentName });
      if (c.subcategories && c.subcategories.length > 0) {
        flattenDFS(c.subcategories, level + 1, c.name);
      }
    });
  };
  flattenDFS(categories);

  // Filter and sort categories
  const filteredAndSortedCategories = allFlatCategories.filter(cat => {
    const matchesSearch = !searchTerm.trim() ||
      cat.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      cat.slug?.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === 'all' || !statusFilter || (cat.status || 'active').toLowerCase() === statusFilter.toLowerCase();

    let matchesLevel = true;
    if (levelFilter === 'root') matchesLevel = cat.level === 0;
    else if (levelFilter === 'sub') matchesLevel = cat.level > 0;

    return matchesSearch && matchesStatus && matchesLevel;
  }).sort((a, b) => {
    if (sortBy === 'name_asc') return (a.name || '').localeCompare(b.name || '');
    if (sortBy === 'name_desc') return (b.name || '').localeCompare(a.name || '');
    if (sortBy === 'newest') return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    return (a.sort_order ?? 0) - (b.sort_order ?? 0);
  });

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, levelFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedCategories.length / pageSize));
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedCategories = filteredAndSortedCategories.slice(startIndex, startIndex + pageSize);

  const getPageNumbers = () => {
    const delta = 1;
    const range = [];
    const rangeWithDots = [];
    let l;

    for (let i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || (i >= currentPage - delta && i <= currentPage + delta)) {
        range.push(i);
      }
    }

    for (let i of range) {
      if (l) {
        if (i - l === 2) {
          rangeWithDots.push(l + 1);
        } else if (i - l !== 1) {
          rangeWithDots.push('...');
        }
      }
      rangeWithDots.push(i);
      l = i;
    }

    return rangeWithDots;
  };

  const hasActiveFilters = statusFilter !== 'all' || levelFilter !== 'all' || sortBy !== 'sort_order' || searchTerm.trim() !== '';

  const clearAllFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
    setLevelFilter('all');
    setSortBy('sort_order');
    setCurrentPage(1);
  };

  const handleOpenModal = (category = null) => {
    setEditingCategory(category);
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setEditingCategory(null);
    setShowModal(false);
  };

  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async (data) => {
    setIsSaving(true);
    try {
      if (editingCategory) {
        await api.updateCategory(editingCategory.id, data);
      } else {
        await api.createCategory(data);
      }
      try {
        localStorage.setItem('vestro_categories_updated', Date.now().toString());
      } catch (_) {}
      handleCloseModal();
      await loadCategories();
    } catch (error) {
      console.error(error.message);
      alert(`Error: ${error.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const removeCategoryRecursively = (cats, idToRemove) => {
    return (cats || [])
      .filter(c => c.id !== idToRemove)
      .map(c => ({
        ...c,
        subcategories: c.subcategories ? removeCategoryRecursively(c.subcategories, idToRemove) : []
      }));
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure? This action cannot be undone.')) {
      // Optimistic UI update: instantly remove from state
      setCategories(prev => removeCategoryRecursively(prev, id));
      try {
        await api.deleteCategory(id);
        try {
          localStorage.setItem('vestro_categories_updated', Date.now().toString());
        } catch (_) {}
      } catch (error) {
        console.error(error.message);
        alert(`Error: ${error.message}`);
        await loadCategories();
      }
    }
  };

  return (
    <div>
      {showModal && (
        <CategoryModal
          category={editingCategory}
          categories={categories}
          onSave={handleSave}
          onCancel={handleCloseModal}
          isSaving={isSaving}
        />
      )}

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Category Management</h1>
          <p className="text-sm text-gray-500 mt-1">Organize and manage your store's product categories</p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/admin/categories/bulk"
            className="bg-neutral-100 hover:bg-neutral-200 text-black border border-neutral-200 font-medium py-2.5 px-4 rounded-lg shadow-sm transition-colors flex items-center gap-2 text-sm"
          >
            <Folder className="w-4 h-4" />
            Bulk Import
          </Link>
          <button
            onClick={() => handleOpenModal()}
            className="bg-black text-white font-medium py-2.5 px-5 rounded-lg shadow-sm hover:bg-neutral-800 transition-colors flex items-center gap-2 text-sm"
          >
            <Plus size={18} />
            Add New Category
          </button>
        </div>
      </div>

      <CategoryLayoutManager categories={categories} />

      {/* Categories Toolbar & Filters */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-6 space-y-4">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          <div className="flex-1 max-w-md relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search category by name or slug..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-black/10 focus:border-black"
            />
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-gray-500 bg-gray-100 px-3 py-1.5 rounded-lg">
              Total Categories: {allFlatCategories.length}
            </span>
          </div>
        </div>

        {/* Filter Controls Bar */}
        <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-gray-100 text-sm">
          {/* Status Filter */}
          <div className="flex items-center gap-1.5 min-w-[150px]">
            <span className="text-xs font-medium text-gray-500">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="flex-1 px-2.5 py-1.5 bg-gray-50 border border-gray-300 rounded-lg text-xs font-medium text-gray-700 focus:ring-2 focus:ring-black/10 focus:border-black focus:bg-white"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          {/* Level Filter */}
          <div className="flex items-center gap-1.5 min-w-[160px]">
            <span className="text-xs font-medium text-gray-500">Hierarchy:</span>
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="flex-1 px-2.5 py-1.5 bg-gray-50 border border-gray-300 rounded-lg text-xs font-medium text-gray-700 focus:ring-2 focus:ring-black/10 focus:border-black focus:bg-white"
            >
              <option value="all">All Categories</option>
              <option value="root">Root Categories Only</option>
              <option value="sub">Subcategories Only</option>
            </select>
          </div>

          {/* Sort Order */}
          <div className="flex items-center gap-1.5 min-w-[160px]">
            <span className="text-xs font-medium text-gray-500">Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="flex-1 px-2.5 py-1.5 bg-gray-50 border border-gray-300 rounded-lg text-xs font-medium text-gray-700 focus:ring-2 focus:ring-black/10 focus:border-black focus:bg-white"
            >
              <option value="sort_order">Sort Order (Default)</option>
              <option value="name_asc">Name: A to Z</option>
              <option value="name_desc">Name: Z to A</option>
              <option value="newest">Newest First</option>
            </select>
          </div>

          {/* Clear Filters Button */}
          {hasActiveFilters && (
            <button
              onClick={clearAllFilters}
              className="ml-auto px-2.5 py-1.5 text-xs text-red-600 hover:bg-red-50 rounded-lg font-medium flex items-center gap-1 border border-red-200 transition-colors"
              title="Reset all filters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear Filters
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="flex items-center text-xs uppercase text-gray-500 font-bold bg-gray-50 p-4 border-b border-gray-200 tracking-wider">
          <div className="w-1/2">Category Name & Hierarchy</div>
          <div className="w-1/4">Slug</div>
          <div className="w-1/4">Status</div>
          <div className="w-1/4 text-right">Actions</div>
        </div>

        {loading ? (
          <div className="flex justify-center items-center p-14">
            <Loader2 className="animate-spin text-black" size={36} />
          </div>
        ) : filteredAndSortedCategories.length === 0 ? (
          <div className="text-center p-16 flex flex-col items-center">
            <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4">
              <Folder size={32} className="text-gray-400" />
            </div>
            <h3 className="text-lg font-medium text-gray-900 mb-1">No categories found</h3>
            <p className="text-gray-500 mb-4">
              {hasActiveFilters ? "Try adjusting your search or filters." : "Get started by creating your first product category."}
            </p>
            {hasActiveFilters ? (
              <button onClick={clearAllFilters} className="text-black font-medium hover:underline flex items-center gap-1 text-sm">
                <RotateCcw size={14} /> Clear all filters
              </button>
            ) : (
              <button onClick={() => handleOpenModal()} className="text-black font-medium hover:underline flex items-center gap-1 text-sm">
                <Plus size={16} /> Create Category
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {paginatedCategories.map(category => (
              <CategoryRow 
                key={category.id || category._id} 
                category={category} 
                level={category.level || 0}
                onEdit={handleOpenModal}
                onDelete={handleDelete}
                renderChildren={false}
              />
            ))}
          </div>
        )}

        {/* 20 Items Per Page Pagination Footer */}
        {!loading && filteredAndSortedCategories.length > 0 && (
          <div className="px-6 py-4 border-t border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-4 bg-gray-50/70">
            <div className="text-xs text-gray-600 font-medium">
              Showing <span className="font-bold text-gray-900">{startIndex + 1}</span> to{' '}
              <span className="font-bold text-gray-900">{Math.min(startIndex + pageSize, filteredAndSortedCategories.length)}</span> of{' '}
              <span className="font-bold text-gray-900">{filteredAndSortedCategories.length}</span> categories
              {filteredAndSortedCategories.length < allFlatCategories.length && (
                <span className="text-gray-400 ml-1.5">({allFlatCategories.length} total)</span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 transition-all bg-white shadow-sm"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>

              <div className="flex items-center gap-1">
                {getPageNumbers().map((page, idx) => (
                  typeof page === 'number' ? (
                    <button
                      key={idx}
                      onClick={() => setCurrentPage(page)}
                      className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-bold transition-all ${
                        currentPage === page
                          ? 'bg-black text-white shadow-sm ring-2 ring-black/20'
                          : 'text-gray-700 hover:bg-white bg-transparent border border-transparent hover:border-gray-200'
                      }`}
                    >
                      {page}
                    </button>
                  ) : (
                    <span key={idx} className="px-1 text-gray-400 text-xs select-none">...</span>
                  )
                ))}
              </div>

              <button
                onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 transition-all bg-white shadow-sm"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
