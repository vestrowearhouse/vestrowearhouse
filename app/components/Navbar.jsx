"use client";

import Link from "next/link";
import Image from "next/image";
import { useState, useEffect, useRef, useCallback } from "react";
import { useAuth } from "../context/AuthContext";
import { useWishlist } from "../context/WishlistContext";
import { useCart } from "../context/CartContext";
import { ShoppingBag, Heart, Search, User, Menu, X, LogOut, Home, ChevronRight, Store, Headset, ChevronDown } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter, usePathname } from "next/navigation";
import BrandLogo from "./BrandLogo";
import InstallAppButton from "./InstallAppButton";

// Dynamically import CartDrawer
const CartDrawer = dynamic(() => import("./CartDrawer"), { ssr: false });

function UserAvatar({ user, sizeClass = "w-8 h-8", textClass = "text-xs" }) {
  const avatarUrl = user?.avatar || user?.photoURL || "";
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const initial = (user?.name || user?.email || "U").trim().charAt(0).toUpperCase();

  return (
    <span
      className={`${sizeClass} rounded-full overflow-hidden border border-neutral-300 bg-black text-white inline-flex items-center justify-center font-bold uppercase select-none shrink-0`}
    >
      {avatarUrl && !imgError ? (
        <img
          src={avatarUrl}
          alt={user?.name || "Profile"}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span className={textClass}>{initial}</span>
      )}
    </span>
  );
}

// Helper to format category names so they fit neatly in max 2 lines and NEVER 3 lines
function formatNavCategoryLabel(name) {
  if (!name) return null;
  const clean = name.trim();

  // If contains '&' (e.g. "Pants & Cargo", "Hoodies & Sweats", "Jackets & Outerwear", "Caps & Accessories")
  // Line 1: "<Word> &", Line 2: "<Word>" - both with whitespace-nowrap so 3 lines is physically impossible
  if (clean.includes('&')) {
    const parts = clean.split(/\s*&\s*/);
    if (parts.length >= 2) {
      const line1 = `${parts[0]} &`;
      const line2 = parts.slice(1).join(' & ');
      return (
        <span className="flex flex-col items-center justify-center text-center leading-[1.1] max-h-[2.4em] overflow-hidden">
          <span className="whitespace-nowrap text-center">{line1}</span>
          <span className="whitespace-nowrap text-center truncate max-w-[135px]">{line2}</span>
        </span>
      );
    }
  }

  // If two separate words (e.g. "New Arrival", "Our Story")
  const words = clean.split(/\s+/);
  if (words.length === 2) {
    return (
      <span className="flex flex-col items-center justify-center text-center leading-[1.1] max-h-[2.4em] overflow-hidden">
        <span className="whitespace-nowrap text-center">{words[0]}</span>
        <span className="whitespace-nowrap text-center">{words[1]}</span>
      </span>
    );
  }

  // Single word (e.g. "Collections", "T-Shirts")
  return (
    <span className="flex items-center justify-center text-center leading-[1.1] max-h-[2.4em] overflow-hidden whitespace-nowrap">
      {clean}
    </span>
  );
}

const FALLBACK_NAV_CATEGORIES = [
  { id: '1', name: 'Topwear', slug: 'topwear' },
  { id: '2', name: 'Winterwear', slug: 'winterwear' },
  { id: '3', name: 'Bottomwear', slug: 'bottomwear' },
  { id: '4', name: 'Footwear & Accessories', slug: 'footwear-accessories' },
];

export default function Navbar({ initialCategories = null, siteSettings = null }) {
  const { cartCount, cartTotal } = useCart();
  const { user, logout } = useAuth();
  const { wishlistCount } = useWishlist();
  const router = useRouter();
  const pathname = usePathname();
  const isProductPage = pathname?.startsWith("/product/");

  const [liveSettings, setLiveSettings] = useState(siteSettings);
  useEffect(() => {
    if (siteSettings) setLiveSettings(siteSettings);
  }, [siteSettings]);

  useEffect(() => {
    const onSettingsSync = (e) => {
      if (e.key === 'vestro_settings_updated') {
        fetch(`/api/settings?t=${Date.now()}`, { cache: 'no-store' })
          .then((res) => res.json())
          .then((data) => {
            if (data?.settings) setLiveSettings(data.settings);
          })
          .catch(() => { });
      }
    };
    window.addEventListener('storage', onSettingsSync);
    return () => window.removeEventListener('storage', onSettingsSync);
  }, []);

  const hasInitialCats = Array.isArray(initialCategories) && initialCategories.length > 0;
  const [categories, setCategories] = useState(
    hasInitialCats ? initialCategories : FALLBACK_NAV_CATEGORIES
  );

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [expandedCat, setExpandedCat] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [showHeader, setShowHeader] = useState(true);
  const [lastScrollY, setLastScrollY] = useState(0);

  const closeMobileDrawer = () => {
    setMobileDrawerOpen(false);
    setShowHeader(true);
  };

  useEffect(() => {
    if (Array.isArray(initialCategories) && initialCategories.length > 0) {
      setCategories(initialCategories);
    }
  }, [initialCategories]);

  // Use SSR categories when provided; fetch live only if absent or updated in admin tab
  useEffect(() => {
    try { sessionStorage.removeItem('vestro_nav_categories'); } catch (_) { }

    const loadLiveCategories = (forceFresh = false) => {
      const url = forceFresh
        ? `/api/categories?nested=true&_t=${Date.now()}`
        : '/api/categories?nested=true';
      fetch(url, forceFresh ? { cache: 'no-store' } : undefined)
        .then(res => res.json())
        .then(data => {
          if (data?.categories && Array.isArray(data.categories) && data.categories.length > 0) {
            setCategories(data.categories);
          }
        })
        .catch(err => {
          console.error('[Navbar] Live category fetch error:', err);
        });
    };

    if (!hasInitialCats) {
      loadLiveCategories(false);
    }

    // Re-fetch when admin updates categories in another tab
    const handleStorageChange = (e) => {
      if (e.key === 'vestro_categories_updated') {
        loadLiveCategories(true);
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [hasInitialCats]);

  // Live Search States
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const searchInputRef = useRef(null);
  const headerRef = useRef(null);
  const searchIndexRef = useRef(null);
  const searchIndexCompleteRef = useRef(false);
  const searchIndexPromiseRef = useRef(null);

  const warmSearchIndex = useCallback(async () => {
    if (searchIndexRef.current) return searchIndexRef.current;
    if (searchIndexPromiseRef.current) return searchIndexPromiseRef.current;

    searchIndexPromiseRef.current = fetch('/api/products?autocomplete=1')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.products)) {
          searchIndexRef.current = data.products;
          searchIndexCompleteRef.current = Boolean(data.complete);
        }
        return searchIndexRef.current;
      })
      .catch(() => null)
      .finally(() => {
        searchIndexPromiseRef.current = null;
      });

    return searchIndexPromiseRef.current;
  }, []);

  const filterLocalIndex = useCallback((list, rawQuery) => {
    const q = rawQuery.trim().toLowerCase();
    if (!q || !Array.isArray(list)) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    const scored = [];
    for (const item of list) {
      const nameLower = String(item.name || '').toLowerCase();
      const hay = `${nameLower} ${String(item.category || '').toLowerCase()} ${String(item.slug || '').toLowerCase()}`;
      if (!tokens.every((t) => hay.includes(t))) continue;
      const score = nameLower.startsWith(q)
        ? 3
        : nameLower.includes(q)
          ? 2
          : 1;
      scored.push({ item, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 6).map((s) => s.item);
  }, []);

  // Automatically release drawers & search on route navigation so body scroll never stays locked
  useEffect(() => {
    setMobileDrawerOpen(false);
    setCartOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  // Prevent body scroll when mobile drawer or cart is open
  useEffect(() => {
    if (mobileDrawerOpen || cartOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileDrawerOpen, cartOpen]);

  // Warm search index & auto-focus input smoothly when search opens; close on Escape or outside click
  useEffect(() => {
    if (!searchOpen) return;
    warmSearchIndex();
    const focusTimer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 120);

    const handleOutside = (e) => {
      if (headerRef.current && !headerRef.current.contains(e.target)) {
        setSearchOpen(false);
        setShowDropdown(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setShowDropdown(false);
      }
    };

    document.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [searchOpen, warmSearchIndex]);

  // Close mobile drawer on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && mobileDrawerOpen) {
        closeMobileDrawer();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileDrawerOpen]);

  // Smooth scroll-aware header: gently slides up on scroll down, slides down on scroll up
  useEffect(() => {
    let ticking = false;

    const handleScroll = () => {
      const currentScrollY = window.scrollY;

      if (!ticking) {
        window.requestAnimationFrame(() => {
          if (currentScrollY <= 40) {
            setShowHeader(true);
          } else if (currentScrollY > lastScrollY && currentScrollY > 70) {
            setShowHeader(false);
          } else if (currentScrollY < lastScrollY) {
            setShowHeader(true);
          }
          setLastScrollY(currentScrollY);
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [lastScrollY]);

  // Instant Live Search Effect (0ms from preloaded index; fast quick=1 fallback if large catalog)
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setShowDropdown(false);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const runInstantSearch = async () => {
      if (searchIndexRef.current && searchIndexCompleteRef.current) {
        setSearchResults(filterLocalIndex(searchIndexRef.current, trimmed));
        setShowDropdown(true);
        setIsSearching(false);
        return;
      }

      if (!searchIndexRef.current) {
        setIsSearching(true);
        setShowDropdown(true);
        const index = await warmSearchIndex();
        if (cancelled) return;
        if (index && searchIndexCompleteRef.current) {
          setSearchResults(filterLocalIndex(index, trimmed));
          setShowDropdown(true);
          setIsSearching(false);
          return;
        }
      } else {
        // Show instant partial local matches immediately while quick server query refines
        const localHits = filterLocalIndex(searchIndexRef.current, trimmed);
        if (localHits.length > 0) {
          setSearchResults(localHits);
          setShowDropdown(true);
        }
      }

      setIsSearching(true);
      try {
        const res = await fetch(
          `/api/products?search=${encodeURIComponent(trimmed)}&limit=6&quick=1`,
          { signal: controller.signal }
        );
        const data = await res.json();
        if (!cancelled) {
          setSearchResults(data.products || []);
          setShowDropdown(true);
        }
      } catch (err) {
        if (err?.name !== 'AbortError') console.error(err);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    };

    const delay = searchIndexRef.current && searchIndexCompleteRef.current ? 0 : 120;
    const timer = setTimeout(runInstantSearch, delay);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, filterLocalIndex, warmSearchIndex]);

  const handleLogout = async () => {
    try {
      await logout();
      window.location.href = "/";
    } catch {
      window.location.href = "/";
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
      setShowDropdown(false);
      setSearchOpen(false);
    }
  };

  return (
    <>
      {/* 1 & 2. Main Sticky Navigation Wrapper with Smooth Hide/Show Slide on Scroll & Menu Open */}
      <div
        className={`sticky top-0 z-[60] w-full transform transition-transform duration-500 ease-[cubic-bezier(0.25,1,0.5,1)] will-change-transform ${mobileDrawerOpen || (!showHeader && !cartOpen && !searchOpen) ? '-translate-y-full' : 'translate-y-0'
          }`}
      >
        {/* 1. Top Announcement Bar (Onfire style) — hidden on mobile/tablet (<lg) */}
        <div className="hidden lg:block bg-black text-white text-[11px] sm:text-[12px] font-medium tracking-[0.14em] uppercase py-2 px-4 text-center">
          <span>
            {Number(liveSettings?.free_shipping_threshold) > 0
              ? `Free Nationwide Delivery On Orders Over ৳${Number(liveSettings.free_shipping_threshold).toLocaleString()} · Cash On Delivery Available`
              : 'Nationwide Delivery Across 64 Districts · Cash On Delivery Available'}
          </span>
        </div>

        {/* 2. Main Navigation Header */}
        <header ref={headerRef} className="relative bg-white/95 backdrop-blur-md border-b border-neutral-200 shadow-[0_1px_10px_rgba(0,0,0,0.04)] transition-shadow">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="relative flex items-center justify-between h-16 sm:h-20 gap-2 lg:gap-4">

              {/* Mobile Left Controls: Hamburger + Search (balances right icons so logo sits dead-center) */}
              <div className="flex lg:hidden items-center gap-0.5 -ml-2 z-20 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  className="p-2 text-neutral-800 hover:text-black active:scale-90 transition-all duration-150"
                  aria-label="Open menu"
                >
                  <Menu className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onMouseEnter={warmSearchIndex}
                  onFocus={warmSearchIndex}
                  onClick={() => setSearchOpen((prev) => !prev)}
                  aria-label="Search"
                  className="p-2 text-neutral-800 hover:text-black transition-colors rounded-full hover:bg-neutral-100"
                >
                  <Search className="w-5 h-5" />
                </button>
              </div>

              {/* Brand Logo: Dead-center on mobile, left-aligned on desktop */}
              <div className="lg:static absolute left-1/2 -translate-x-1/2 lg:translate-x-0 flex-shrink-0 z-20">
                <div className="sm:hidden">
                  <BrandLogo size="sm" logoSrc={liveSettings?.logo_url} siteName={liveSettings?.site_name} />
                </div>
                <div className="hidden sm:block">
                  <BrandLogo size="md" logoSrc={liveSettings?.logo_url} siteName={liveSettings?.site_name} />
                </div>
              </div>

              {/* Desktop Center Navigation (Exact style from screenshot: 2-line balanced categories, strictly never 3 lines) */}
              <nav className="hidden lg:flex items-center justify-center gap-2.5 xl:gap-5 text-[10.5px] xl:text-[11.5px] font-bold tracking-wider uppercase text-neutral-800 shrink min-w-0 z-10 px-1">
                <Link
                  href="/new"
                  className={`group relative py-1 px-1 flex flex-col items-center justify-center text-center hover:text-black transition-colors shrink-0 ${pathname === '/new' ? 'text-black font-extrabold' : 'font-bold'}`}
                >
                  <span className="flex flex-col items-center justify-center text-center leading-[1.1] max-h-[2.4em] overflow-hidden">
                    <span className="whitespace-nowrap">NEW</span>
                    <span className="whitespace-nowrap">ARRIVAL</span>
                  </span>
                  <span className={`absolute inset-x-1 -bottom-0.5 h-[2px] bg-black transition-transform duration-300 ${pathname === '/new' ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'}`}></span>
                </Link>

                <Link
                  href="/shop"
                  className={`group relative py-1 px-1 flex flex-col items-center justify-center text-center hover:text-black transition-colors shrink-0 ${pathname === '/shop' ? 'text-black font-extrabold' : 'font-bold'}`}
                >
                  <span className="whitespace-nowrap leading-[1.1]">COLLECTIONS</span>
                  <span className={`absolute inset-x-1 -bottom-0.5 h-[2px] bg-black transition-transform duration-300 ${pathname === '/shop' ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'}`}></span>
                </Link>

                {/* Dynamic Categories from Supabase Database */}
                {categories.slice(0, 5).map((cat) => {
                  const isCatActive = pathname === `/category/${cat.slug}`;
                  const hasSubs = Array.isArray(cat.subcategories) && cat.subcategories.length > 0;

                  return (
                    <div key={cat.id || cat.slug} className="relative group/cat py-1 shrink-0">
                      <Link
                        href={`/category/${cat.slug}`}
                        className={`group relative py-1 px-1 flex items-center justify-center gap-0.5 hover:text-black transition-colors ${isCatActive ? 'text-black font-extrabold' : 'font-bold'}`}
                      >
                        {formatNavCategoryLabel(cat.name)}
                        {hasSubs && <ChevronDown className="w-3 h-3 text-neutral-400 group-hover/cat:text-black transition-transform duration-200 group-hover/cat:rotate-180 shrink-0 ml-0.5" />}
                        <span className={`absolute inset-x-1 -bottom-0.5 h-[2px] bg-black transition-transform duration-300 ${isCatActive ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'}`}></span>
                      </Link>

                      {/* Subcategories Dropdown */}
                      {hasSubs && (
                        <div className="absolute left-1/2 -translate-x-1/2 top-full pt-1 opacity-0 invisible group-hover/cat:opacity-100 group-hover/cat:visible transition-all duration-200 z-50">
                          <div className="min-w-[200px] bg-white border border-neutral-200 shadow-xl py-2 rounded-lg">
                            {cat.subcategories.map((sub) => (
                              <Link
                                key={sub.id || sub.slug}
                                href={`/category/${sub.slug}`}
                                className="block px-4 py-2 text-xs font-semibold uppercase tracking-wider text-neutral-700 hover:text-black hover:bg-neutral-50 transition-colors whitespace-nowrap"
                              >
                                {sub.name}
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* If more than 5 categories, render a clean 'More' dropdown instead of wrapping */}
                {categories.length > 5 && (
                  <div className="relative group/more py-1 shrink-0">
                    <button
                      type="button"
                      className="group relative py-1 px-1 flex items-center justify-center gap-0.5 hover:text-black transition-colors uppercase font-bold cursor-pointer"
                    >
                      <span>MORE</span>
                      <ChevronDown className="w-3 h-3 text-neutral-400 group-hover/more:text-black transition-transform duration-200 group-hover/more:rotate-180" />
                    </button>
                    <div className="absolute left-1/2 -translate-x-1/2 top-full pt-1 opacity-0 invisible group-hover/more:opacity-100 group-hover/more:visible transition-all duration-200 z-50">
                      <div className="min-w-[200px] bg-white border border-neutral-200 shadow-xl py-2 rounded-lg">
                        {categories.slice(5).map((cat) => (
                          <Link
                            key={cat.id || cat.slug}
                            href={`/category/${cat.slug}`}
                            className="block px-4 py-2 text-xs font-semibold uppercase tracking-wider text-neutral-700 hover:text-black hover:bg-neutral-50 transition-colors whitespace-nowrap"
                          >
                            {cat.name}
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <Link
                  href="/about"
                  className={`group relative py-1 px-1 flex flex-col items-center justify-center text-center hover:text-black transition-colors shrink-0 ${pathname === '/about' ? 'text-black font-extrabold' : 'font-bold'}`}
                >
                  <span className="flex flex-col items-center justify-center text-center leading-[1.1] max-h-[2.4em] overflow-hidden">
                    <span className="whitespace-nowrap">OUR</span>
                    <span className="whitespace-nowrap">STORY</span>
                  </span>
                  <span className={`absolute inset-x-1 -bottom-0.5 h-[2px] bg-black transition-transform duration-300 ${pathname === '/about' ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'}`}></span>
                </Link>
              </nav>

              {/* Right Action Icons */}
              <div className="flex items-center gap-0.5 sm:gap-2.5 lg:gap-3 flex-shrink-0 z-20">

                {/* Search Toggle Icon (Desktop) */}
                <button
                  type="button"
                  onMouseEnter={warmSearchIndex}
                  onFocus={warmSearchIndex}
                  onClick={() => setSearchOpen((prev) => !prev)}
                  aria-label="Search"
                  className="hidden lg:inline-flex p-2.5 text-neutral-800 hover:text-black transition-colors rounded-full hover:bg-neutral-100"
                >
                  <Search className="w-5 h-5" />
                </button>

                {/* Wishlist */}
                <Link
                  href="/wishlist"
                  aria-label="Wishlist"
                  className="hidden sm:flex p-2.5 text-neutral-800 hover:text-black transition-colors rounded-full hover:bg-neutral-100 relative"
                >
                  <Heart className="w-5 h-5" />
                  {wishlistCount > 0 && (
                    <span className="absolute top-1 right-1 w-4 h-4 bg-neutral-900 text-white text-[10px] rounded-full flex items-center justify-center font-bold">
                      {wishlistCount}
                    </span>
                  )}
                </Link>

                {/* Cart Button */}
                <button
                  onClick={() => setCartOpen(true)}
                  aria-label="Shopping Cart"
                  className="p-2 sm:px-3.5 sm:py-2 text-neutral-900 hover:bg-neutral-100 rounded-full transition-all flex items-center gap-2 group cursor-pointer relative"
                >
                  <div className="relative">
                    <ShoppingBag className="w-5 h-5" />
                    {cartCount > 0 && (
                      <span className="absolute -top-1.5 -right-2 min-w-4 h-4 px-1 bg-black text-white text-[10px] rounded-full flex items-center justify-center font-bold">
                        {cartCount}
                      </span>
                    )}
                  </div>
                  <span className="hidden xl:inline text-[13px] font-semibold text-neutral-900">
                    {cartTotal > 0 ? `৳${cartTotal.toLocaleString()}` : 'Bag'}
                  </span>
                </button>

                {/* User Account / Profile */}
                {user ? (
                  <div className="relative group">
                    <Link
                      href="/profile"
                      className="p-1 rounded-full hover:ring-2 hover:ring-neutral-200 transition-all flex items-center gap-1.5"
                      aria-label="My Account"
                      title={user.name || user.email || "My Profile"}
                    >
                      <UserAvatar user={user} sizeClass="w-8 h-8" textClass="text-xs" />
                    </Link>

                    {/* Profile Dropdown */}
                    <div className="absolute right-0 top-full pt-2 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50">
                      <div className="w-52 bg-white border border-neutral-100 shadow-xl rounded-md py-1.5 overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-neutral-100 flex items-center gap-2.5">
                          <UserAvatar user={user} sizeClass="w-8 h-8" textClass="text-xs" />
                          <div className="min-w-0">
                            <p className="text-[10px] uppercase tracking-wider text-neutral-400 font-semibold">Signed in as</p>
                            <p className="text-xs font-bold text-neutral-900 truncate">{user.name || user.email}</p>
                          </div>
                        </div>
                        <Link href="/profile" className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 hover:text-black">
                          <User className="w-4 h-4" /> My Profile
                        </Link>
                        <Link href="/orders" className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 hover:text-black">
                          <ShoppingBag className="w-4 h-4" /> My Orders
                        </Link>
                        <button
                          onClick={handleLogout}
                          className="w-full text-left flex items-center gap-2 px-4 py-2 text-xs font-medium text-red-600 hover:bg-red-50 border-t border-neutral-50"
                        >
                          <LogOut className="w-4 h-4" /> Log Out
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <Link
                    href="/login"
                    className="inline-flex items-center text-[10px] sm:text-xs font-bold tracking-wider uppercase bg-black text-white hover:bg-neutral-800 py-1.5 px-2.5 sm:px-3.5 rounded-full transition-colors whitespace-nowrap"
                  >
                    Sign In
                  </Link>
                )}

              </div>
            </div>
          </div>

          {/* 3. Smooth Floating Search Bar & Results Overlay (zero layout shift on banner) */}
          <div
            aria-hidden={!searchOpen}
            className={`absolute left-0 right-0 top-full z-40 border-b border-neutral-200/90 bg-white/95 backdrop-blur-md shadow-[0_12px_32px_rgba(0,0,0,0.08)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-top ${searchOpen
              ? 'opacity-100 translate-y-0 visible pointer-events-auto'
              : 'opacity-0 -translate-y-2 invisible pointer-events-none'
              }`}
          >
            <div className="max-w-3xl mx-auto px-4 py-3.5 sm:py-4 relative">
              <form onSubmit={handleSearchSubmit} className="relative flex items-center">
                <Search className="absolute left-4 w-5 h-5 text-neutral-400 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Search collections, t-shirts, jackets, shoes..."
                  className="w-full pl-12 pr-11 py-2.5 sm:py-3 bg-neutral-50/80 focus:bg-white border border-neutral-200 focus:border-black rounded-lg focus:outline-none text-sm font-medium tracking-wide transition-colors"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={() => searchQuery.trim() && setShowDropdown(true)}
                  autoComplete="off"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => { setSearchQuery(''); setShowDropdown(false); searchInputRef.current?.focus(); }}
                    className="absolute right-3.5 p-1 text-neutral-400 hover:text-black transition-colors"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSearchOpen(false)}
                    className="absolute right-3.5 p-1 text-neutral-400 hover:text-black transition-colors"
                    aria-label="Close search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </form>

              {/* Floating Live Search Results Dropdown (overlays hero without pushing content) */}
              {searchOpen && showDropdown && (
                <div className="absolute left-4 right-4 top-full mt-1.5 z-50 bg-white border border-neutral-200 rounded-xl shadow-[0_20px_50px_rgba(0,0,0,0.16)] max-h-[65vh] sm:max-h-[380px] overflow-y-auto overscroll-contain">
                  {isSearching && searchResults.length === 0 ? (
                    <div className="p-4 text-center text-xs tracking-wider uppercase text-neutral-400">Searching catalog...</div>
                  ) : searchResults.length > 0 ? (
                    <div className="divide-y divide-neutral-100">
                      {searchResults.map((p) => (
                        <Link
                          key={p.id || p._id}
                          href={`/product/${p.slug}`}
                          onClick={() => { setSearchOpen(false); setShowDropdown(false); }}
                          className="flex items-center gap-3 p-3 hover:bg-neutral-50 transition-colors"
                        >
                          <div className="relative w-12 h-14 bg-neutral-100 rounded-md overflow-hidden flex-shrink-0">
                            <Image
                              src={p.featuredImage || p.images?.[0] || '/tab-icon.png'}
                              alt={p.name}
                              fill
                              sizes="48px"
                              className="object-cover"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-neutral-900 truncate">{p.name}</p>
                            <p className="text-xs font-bold text-neutral-900 mt-0.5">৳ {Number(p.sellingPrice || p.price || 0).toLocaleString()}</p>
                          </div>
                        </Link>
                      ))}
                      <Link
                        href={`/search?q=${encodeURIComponent(searchQuery)}`}
                        onClick={() => { setSearchOpen(false); setShowDropdown(false); }}
                        className="block text-center py-2.5 bg-neutral-900 text-white text-xs font-semibold tracking-wider uppercase hover:bg-black transition-colors"
                      >
                        View all results →
                      </Link>
                    </div>
                  ) : (
                    <div className="p-4 text-center text-xs text-neutral-500">No matching apparel found.</div>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>
      </div>

      {/* 4. Mobile Drawer Menu (Luxury Smooth Backdrop Fade & Gentle Cubic-Bezier Slide-in) */}
      <div
        className={`lg:hidden fixed inset-0 z-[70] transition-all duration-500 ${mobileDrawerOpen ? 'visible pointer-events-auto' : 'invisible pointer-events-none'
          }`}
        aria-hidden={!mobileDrawerOpen}
      >
        {/* Backdrop */}
        <div
          className={`fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity duration-500 ease-in-out ${mobileDrawerOpen ? 'opacity-100' : 'opacity-0'
            }`}
          onClick={closeMobileDrawer}
        />

        {/* Drawer Content */}
        <div
          className={`relative w-[300px] max-w-[85vw] bg-white h-[100dvh] shadow-2xl flex flex-col z-[80] transform transition-transform duration-500 ease-[cubic-bezier(0.25,1,0.5,1)] will-change-transform ${mobileDrawerOpen ? 'translate-x-0' : '-translate-x-full'
            }`}
        >
          {/* Drawer Header */}
          <div className="flex items-center justify-between p-4 border-b border-neutral-100">
            <BrandLogo size="sm" logoSrc={liveSettings?.logo_url} siteName={liveSettings?.site_name} />
            <button
              onClick={closeMobileDrawer}
              className="p-1.5 text-neutral-400 hover:text-black rounded-full active:scale-90 transition-all duration-150"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Drawer Navigation Links */}
          <div className="flex-1 overflow-y-auto overscroll-contain py-4 px-4 space-y-1">
            <Link
              href="/new"
              onClick={closeMobileDrawer}
              className="flex items-center justify-between py-3 text-sm font-bold uppercase tracking-wider text-neutral-900 border-b border-neutral-100 hover:text-neutral-600 hover:translate-x-1 transition-all duration-150"
            >
              <span>New Arrival</span>
              <ChevronRight className="w-4 h-4 text-neutral-400" />
            </Link>

            <Link
              href="/shop"
              onClick={closeMobileDrawer}
              className="flex items-center justify-between py-3 text-sm font-bold uppercase tracking-wider text-neutral-900 border-b border-neutral-100 hover:text-neutral-600 hover:translate-x-1 transition-all duration-150"
            >
              <span>All Collections</span>
              <ChevronRight className="w-4 h-4 text-neutral-400" />
            </Link>

            <div className="pt-3 pb-1">
              <p className="text-[11px] font-semibold tracking-[0.2em] uppercase text-neutral-400 mb-2">Categories</p>
              {categories && categories.length > 0 ? (
                categories.map((c) => {
                  const hasSubs = Array.isArray(c.subcategories) && c.subcategories.length > 0;
                  const isExpanded = expandedCat === (c.id || c.slug);
                  return (
                    <div key={c.id || c.slug} className="border-b border-neutral-50 last:border-0">
                      <div className="flex items-center justify-between">
                        <Link
                          href={`/category/${c.slug}`}
                          onClick={closeMobileDrawer}
                          className="flex-1 py-2.5 text-xs font-semibold text-neutral-700 hover:text-black hover:translate-x-1 transition-all duration-150 uppercase tracking-wider"
                        >
                          {c.name}
                        </Link>
                        {hasSubs && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedCat(prev => prev === (c.id || c.slug) ? null : (c.id || c.slug));
                            }}
                            className="p-1.5 text-neutral-400 hover:text-black transition-colors"
                            aria-label="Toggle subcategories"
                          >
                            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isExpanded ? 'rotate-180 text-black' : ''}`} />
                          </button>
                        )}
                      </div>
                      {hasSubs && (
                        <div
                          className={`overflow-hidden transition-all duration-300 ease-in-out pl-3 space-y-1 ${isExpanded ? 'max-h-60 pb-2 opacity-100' : 'max-h-0 opacity-0'
                            }`}
                        >
                          {c.subcategories.map((sub) => (
                            <Link
                              key={sub.id || sub.slug}
                              href={`/category/${sub.slug}`}
                              onClick={closeMobileDrawer}
                              className="block py-1.5 text-[11px] font-medium text-neutral-500 hover:text-black hover:translate-x-1 transition-all duration-150 uppercase tracking-wider"
                            >
                              {sub.name}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <>
                  <Link href="/category/topwear" onClick={closeMobileDrawer} className="block py-2 text-xs font-medium text-neutral-700 hover:text-black">Topwear</Link>
                  <Link href="/category/winterwear" onClick={closeMobileDrawer} className="block py-2 text-xs font-medium text-neutral-700 hover:text-black">Winterwear</Link>
                  <Link href="/category/bottomwear" onClick={closeMobileDrawer} className="block py-2 text-xs font-medium text-neutral-700 hover:text-black">Bottomwear</Link>
                  <Link href="/category/footwear-accessories" onClick={closeMobileDrawer} className="block py-2 text-xs font-medium text-neutral-700 hover:text-black">Footwear & Accessories</Link>
                </>
              )}
            </div>

            <div className="pt-4 border-t border-neutral-100 space-y-2">
              <InstallAppButton variant="compact" onOpenGuide={closeMobileDrawer} />
              <div className="space-y-1">
                <Link
                  href="/about"
                  onClick={closeMobileDrawer}
                  className="block py-2 text-xs font-medium text-neutral-600 hover:text-black hover:translate-x-1 transition-all duration-150 uppercase tracking-wider"
                >
                  Our Story
                </Link>
              <Link
                href="/track-order"
                onClick={closeMobileDrawer}
                className="block py-2 text-xs font-medium text-neutral-600 hover:text-black hover:translate-x-1 transition-all duration-150 uppercase tracking-wider"
              >
                Track Order
              </Link>
              <Link
                href="/contact"
                onClick={closeMobileDrawer}
                className="block py-2 text-xs font-medium text-neutral-600 hover:text-black hover:translate-x-1 transition-all duration-150 uppercase tracking-wider"
              >
                Support & Contact
              </Link>
              </div>
            </div>
          </div>

          {/* Drawer Footer */}
          <div className="p-4 border-t border-neutral-100 bg-neutral-50">
            {user ? (
              <div className="flex items-center justify-between gap-2">
                <Link href="/profile" onClick={closeMobileDrawer} className="flex items-center gap-2.5 min-w-0">
                  <UserAvatar user={user} sizeClass="w-8 h-8" textClass="text-xs" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-neutral-900 truncate">{user.name || "Member"}</p>
                    <p className="text-[11px] text-neutral-500 truncate">{user.email}</p>
                  </div>
                </Link>
                <button
                  onClick={handleLogout}
                  className="p-2 text-red-600 hover:bg-red-50 rounded shrink-0"
                  aria-label="Logout"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                onClick={closeMobileDrawer}
                className="block w-full py-2.5 bg-black text-white text-xs font-bold uppercase tracking-wider text-center active:scale-[0.98] transition-transform"
              >
                Sign In / Register
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* 5. Mobile Sticky Bottom Navigation (Store | Wishlist | Home | Support | Account) */}
      {!isProductPage && (
        <nav
          aria-label="Mobile Bottom Navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-neutral-200 z-40 py-2 px-2 shadow-[0_-2px_10px_rgba(0,0,0,0.04)]"
        >
          <div className="grid grid-cols-5 items-center">
            {/* 1. Store (Far Left) */}
            <Link
              href="/shop"
              className={`flex flex-col items-center justify-center gap-1 py-0.5 ${pathname === '/shop' || pathname?.startsWith('/category/') || pathname === '/categories' || pathname === '/new'
                ? 'text-black font-bold'
                : 'text-neutral-500 hover:text-black'
                }`}
            >
              <Store className="w-5 h-5" />
              <span className="text-[10px] tracking-wider uppercase font-semibold">Store</span>
            </Link>

            {/* 2. Wishlist */}
            <Link
              href="/wishlist"
              className={`flex flex-col items-center justify-center gap-1 py-0.5 ${pathname === '/wishlist' ? 'text-black font-bold' : 'text-neutral-500 hover:text-black'
                }`}
            >
              <div className="relative">
                <Heart className="w-5 h-5" />
                {wishlistCount > 0 && (
                  <span className="absolute -top-1 -right-1.5 min-w-[14px] h-3.5 px-1 bg-black text-white text-[9px] rounded-full flex items-center justify-center font-bold">
                    {wishlistCount}
                  </span>
                )}
              </div>
              <span className="text-[10px] tracking-wider uppercase font-semibold">Wishlist</span>
            </Link>

            {/* 3. Home (Center) */}
            <Link
              href="/"
              className={`flex flex-col items-center justify-center gap-1 py-0.5 ${pathname === '/' ? 'text-black font-bold' : 'text-neutral-500 hover:text-black'
                }`}
            >
              <Home className="w-5 h-5" />
              <span className="text-[10px] tracking-wider uppercase font-semibold">Home</span>
            </Link>

            {/* 4. Support */}
            <Link
              href={user ? '/profile/support' : '/contact'}
              className={`flex flex-col items-center justify-center gap-1 py-0.5 ${pathname === '/profile/support' || pathname === '/contact'
                ? 'text-black font-bold'
                : 'text-neutral-500 hover:text-black'
                }`}
            >
              <Headset className="w-5 h-5" />
              <span className="text-[10px] tracking-wider uppercase font-semibold">Support</span>
            </Link>

            {/* 5. Account (Far Right) */}
            <Link
              href={user ? '/profile' : '/login'}
              className={`flex flex-col items-center justify-center gap-1 py-0.5 ${(pathname?.startsWith('/profile') && pathname !== '/profile/support') || pathname === '/login'
                ? 'text-black font-bold'
                : 'text-neutral-500 hover:text-black'
                }`}
            >
              {user ? (
                <UserAvatar user={user} sizeClass="w-5 h-5" textClass="text-[9px]" />
              ) : (
                <User className="w-5 h-5" />
              )}
              <span className="text-[10px] tracking-wider uppercase font-semibold">Account</span>
            </Link>
          </div>
        </nav>
      )}

      {/* Cart Drawer */}
      <CartDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
      />
    </>
  );
}
