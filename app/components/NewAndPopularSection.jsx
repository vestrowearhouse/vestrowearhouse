'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import ProductCard from './ProductCard';

export default function NewAndPopularSection({ products = [], categories = [], allCategories = [] }) {
  const [activeCategoryId, setActiveCategoryId] = useState('ALL');

  const categoryPool = useMemo(() => {
    const merged = new Map();
    [...allCategories, ...categories].forEach((c) => {
      if (c?.id && !merged.has(c.id)) merged.set(c.id, c);
    });
    return Array.from(merged.values());
  }, [categories, allCategories]);

  // Build filter tabs directly from admin categories
  const filterTabs = useMemo(() => {
    const tabs = [{ id: 'ALL', label: 'ALL' }];
    const seenLabels = new Set(['ALL']);
    if (Array.isArray(categories) && categories.length > 0) {
      categories.slice(0, 6).forEach((c) => {
        const label = (c?.name || '').trim().toUpperCase();
        if (label && !seenLabels.has(label)) {
          seenLabels.add(label);
          tabs.push({
            id: c.id || label,
            label,
            slug: (c.slug || '').toLowerCase(),
          });
        }
      });
    }
    return tabs;
  }, [categories]);

  // Build descendant ID/name/slug lookup so selecting a parent category also matches its subcategories
  const activeMatchSet = useMemo(() => {
    if (activeCategoryId === 'ALL') return null;

    const selectedTab = filterTabs.find((t) => t.id === activeCategoryId);
    const ids = new Set();
    const tokens = new Set();

    if (selectedTab) {
      if (selectedTab.id) ids.add(String(selectedTab.id).toLowerCase());
      if (selectedTab.slug) tokens.add(selectedTab.slug.toLowerCase());
      if (selectedTab.label) tokens.add(selectedTab.label.toLowerCase());
    }

    // Recursively gather all child categories
    let added = true;
    while (added) {
      added = false;
      for (const c of categoryPool) {
        const cId = String(c.id || '').toLowerCase();
        const pId = c.parent_id ? String(c.parent_id).toLowerCase() : '';
        if (pId && ids.has(pId) && cId && !ids.has(cId)) {
          ids.add(cId);
          if (c.slug) tokens.add(String(c.slug).toLowerCase());
          if (c.name) tokens.add(String(c.name).trim().toLowerCase());
          added = true;
        }
      }
    }

    return { ids, tokens };
  }, [activeCategoryId, filterTabs, categoryPool]);

  // Filter products by selected category tab (supports UUID category IDs, slugs, and names)
  const filteredProducts = useMemo(() => {
    if (activeCategoryId === 'ALL' || !activeMatchSet) {
      return products.slice(0, 16);
    }

    return products
      .filter((p) => {
        const rawCat = p.category;
        const catId = typeof rawCat === 'object' && rawCat !== null
          ? String(rawCat.id || rawCat._id || '').toLowerCase()
          : String(rawCat || '').toLowerCase();
        const catSlug = typeof rawCat === 'object' && rawCat !== null
          ? String(rawCat.slug || '').toLowerCase()
          : '';
        const catName = (
          (typeof rawCat === 'object' && rawCat !== null ? rawCat.name : '') ||
          p.category_name ||
          (typeof rawCat === 'string' ? rawCat : '')
        )
          .trim()
          .toLowerCase();

        if (catId && activeMatchSet.ids.has(catId)) return true;
        if (catSlug && activeMatchSet.tokens.has(catSlug)) return true;
        if (catName && activeMatchSet.tokens.has(catName)) return true;

        return false;
      })
      .slice(0, 16);
  }, [products, activeCategoryId, activeMatchSet]);

  return (
    <section className="py-8 sm:py-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        
        {/* Onfire Section Heading with Horizontal Rule */}
        <div className="mb-6 sm:mb-8 flex items-center gap-4 sm:gap-6">
          <div className="h-px flex-1 bg-neutral-200"></div>
          <h2 className="text-center text-[12px] sm:text-[13px] font-bold tracking-[0.24em] text-neutral-900 uppercase">
            NEW AND POPULAR
          </h2>
          <div className="h-px flex-1 bg-neutral-200"></div>
        </div>

        {/* Filter Pills (Onfire Style) */}
        {filterTabs.length > 1 && (
          <div className="mb-8 sm:mb-10 flex flex-wrap justify-center gap-x-2 sm:gap-x-3 gap-y-2 text-[11px] sm:text-[12px] font-bold tracking-wider">
            {filterTabs.map((tab) => {
              const isActive = activeCategoryId === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveCategoryId(tab.id)}
                  className={`rounded-full px-4 py-1.5 transition-all cursor-pointer ${
                    isActive 
                      ? 'bg-neutral-900 text-white shadow-xs' 
                      : 'bg-white border border-neutral-200 text-neutral-700 hover:text-black hover:border-black'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Product Grid: 2 cols on mobile, 4 cols on desktop */}
        {filteredProducts.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-3.5 gap-y-7 sm:gap-x-5 sm:gap-y-10">
            {filteredProducts.map((product, index) => (
              <ProductCard 
                key={product._id || product.id || index} 
                product={product} 
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-12 bg-white/70 border border-neutral-200/80 rounded-lg">
            <p className="text-sm font-medium text-neutral-600 mb-3">
              No products found in this category yet.
            </p>
            <button
              type="button"
              onClick={() => setActiveCategoryId('ALL')}
              className="text-xs font-bold uppercase tracking-wider text-neutral-900 underline hover:opacity-75 cursor-pointer"
            >
              Show All Products
            </button>
          </div>
        )}

        {/* View All Button */}
        <div className="mt-10 sm:mt-14 text-center">
          <Link
            href="/shop"
            className="inline-block bg-white border border-neutral-900 px-8 py-3 text-xs font-bold uppercase tracking-[0.2em] text-neutral-900 hover:bg-neutral-900 hover:text-white transition-all shadow-xs"
          >
            View All Apparel →
          </Link>
        </div>

      </div>
    </section>
  );
}
