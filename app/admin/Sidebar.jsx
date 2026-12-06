'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect, useMemo } from 'react';
import {
  ChevronDown, ChevronRight, ExternalLink,
  LayoutDashboard, MessageSquare, MessageCircle, ShoppingBag, FolderTree,
  Image as ImageIcon, Zap, Images,
  Package, Ticket, Truck, DollarSign,
  Users, Star, Mail, FileText, Bell,
  BarChart3, ClipboardList, Brain, TrendingUp,
  HeartPulse, Database, HardDrive, ArchiveRestore,
  Terminal, FileWarning, ScrollText, Settings, Search, Tag, X,
  Boxes, RotateCcw, Megaphone, Award, Sparkles, HelpCircle
} from 'lucide-react';
import BrandLogo from '../components/BrandLogo';

export const SIDEBAR_STORAGE_KEY = 'stellar.admin.sidebar.sections';

export const DEFAULT_OPEN_SECTIONS = new Set(['MAIN', 'CATALOG', 'SALES', 'CUSTOMERS']);

export const menuSections = [
  {
    title: 'MAIN',
    items: [
      { name: 'Dashboard', href: '/admin/dashboard', Icon: LayoutDashboard },
      { name: 'Orders', href: '/admin/orders', Icon: Package },
    ],
  },
  {
    title: 'CATALOG',
    items: [
      { name: 'Products', href: '/admin/products', Icon: ShoppingBag },
      { name: 'Inventory', href: '/admin/inventory', Icon: Boxes },
      { name: 'Categories', href: '/admin/categories', Icon: FolderTree },
      { name: 'Brands', href: '/admin/brands', Icon: Award },
      { name: 'SKU Master', href: '/admin/sku-management', Icon: Tag },
      { name: 'Banners', href: '/admin/banners', Icon: ImageIcon },
      { name: 'Flash Sale', href: '/admin/flash-sale', Icon: Zap },
      { name: 'Quick Icons', href: '/admin/quick-channels', Icon: Sparkles },
      { name: 'Media Library', href: '/admin/media', Icon: Images },
    ],
  },
  {
    title: 'SALES',
    items: [
      { name: 'Coupons', href: '/admin/coupons', Icon: Ticket },
      { name: 'Campaigns', href: '/admin/campaigns', Icon: Megaphone },
      { name: 'Shipping', href: '/admin/shipping', Icon: Truck },
      { name: 'Returns & Refunds', href: '/admin/returns', Icon: RotateCcw },
      { name: 'Revenue', href: '/admin/revenue', Icon: DollarSign },
    ],
  },
  {
    title: 'CUSTOMERS',
    items: [
      { name: 'Users', href: '/admin/users', Icon: Users },
      { name: 'Subscribers', href: '/admin/subscribers', Icon: Users },
      { name: 'Support & Tickets', href: '/admin/support', Icon: MessageSquare },
      { name: 'Chats', href: '/admin/chat', Icon: MessageCircle },
      { name: 'Reviews', href: '/admin/reviews', Icon: Star },
      { name: 'Q&A', href: '/admin/qna', Icon: HelpCircle },
      { name: 'Contact Messages', href: '/admin/contact', Icon: Mail },
      { name: 'Webmail', href: '/admin/webmail', Icon: Mail },
    ],
  },
  {
    title: 'STAFF',
    items: [
      { name: 'Activity Logs', href: '/admin/activity-logs', Icon: ScrollText },
      { name: 'Page Logs', href: '/admin/page-logs', Icon: FileWarning },
    ],
  },
  {
    title: 'CONTENT',
    items: [
      { name: 'Pages', href: '/admin/pages', Icon: FileText },
      { name: 'Notifications', href: '/admin/notifications', Icon: Bell },
      { name: 'SEO', href: '/admin/seo', Icon: Search },
    ],
  },
  {
    title: 'ANALYTICS',
    items: [
      { name: 'Analytics', href: '/admin/analytics', Icon: BarChart3 },
      { name: 'Reports', href: '/admin/reports', Icon: ClipboardList },
      { name: 'User Intelligence', href: '/admin/user-intelligence', Icon: Brain },
      { name: 'Marketing Intel', href: '/admin/marketing-intel', Icon: TrendingUp },
    ],
  },
  {
    title: 'SYSTEM',
    items: [
      { name: 'System Health', href: '/admin/system-health', Icon: HeartPulse },
      { name: 'Database', href: '/admin/database', Icon: Database },
      { name: 'Cache', href: '/admin/cache', Icon: HardDrive },
      { name: 'Backup & Restore', href: '/admin/backup', Icon: ArchiveRestore },
      { name: 'Build Logs', href: '/admin/build-logs', Icon: Terminal },
    ],
  },
  {
    title: 'SETTINGS',
    items: [
      { name: 'Site Settings', href: '/admin/settings', Icon: Settings },
    ],
  },
];

function getDefaultSectionMap(sections) {
  const map = {};
  for (const s of sections) {
    map[s.title] = DEFAULT_OPEN_SECTIONS.has(s.title);
  }
  return map;
}

function isItemAllowedForRole(item, adminRole) {
  if (!item.roles || !Array.isArray(item.roles) || item.roles.length === 0) return true;
  if (!adminRole) return true;
  if (adminRole === 'admin' || adminRole === 'super_admin') return true;
  return item.roles.includes(adminRole);
}

function MenuSection({ section, isOpen, onToggle, activeHref, onItemClick }) {
  const isActiveSection = section.items.some((item) => !item.external && item.href === activeHref);

  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => onToggle(section.title)}
        className={`w-full flex items-center justify-between px-3 py-2 text-[10px] font-bold uppercase tracking-[0.14em] rounded-lg transition-colors cursor-pointer ${isActiveSection
            ? 'text-black bg-neutral-100 font-extrabold border border-neutral-200'
            : 'text-neutral-500 hover:text-black hover:bg-neutral-50 border border-transparent'
          }`}
      >
        <span>{section.title}</span>
        {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>

      {isOpen && (
        <div className="space-y-1 mt-1 pl-0.5">
          {section.items.map((item) => {
            const isItemActive = !item.external && item.href === activeHref;
            const ItemIcon = item.Icon;
            return item.external ? (
              <a
                key={item.href}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onItemClick}
                className="flex items-center justify-between px-3.5 py-2 rounded-lg text-sm font-medium text-neutral-700 hover:text-black hover:bg-neutral-100 border border-transparent transition-all"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ItemIcon className="w-4 h-4 shrink-0 text-neutral-500" />
                  <span className="truncate">{item.name}</span>
                </div>
                <ExternalLink className="w-3 h-3 text-neutral-400 shrink-0" />
              </a>
            ) : (
              <Link
                key={item.href}
                href={item.href}
                onClick={onItemClick}
                className={`flex items-center justify-between gap-2 px-3.5 py-2 rounded-lg text-sm transition-all ${isItemActive
                    ? 'bg-black text-white font-semibold shadow-sm'
                    : 'text-neutral-700 hover:text-black hover:bg-neutral-100 border border-transparent font-medium'
                  }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ItemIcon className={`w-4 h-4 shrink-0 ${isItemActive ? 'text-white' : 'text-neutral-500'}`} />
                  <span className="truncate">{item.name}</span>
                </div>
                {item.badge !== undefined && item.badge !== null && item.badge !== '' && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full shrink-0 ${isItemActive ? 'bg-white/20 text-white' : 'bg-neutral-200 text-neutral-800'
                      }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function Sidebar({ isOpen = false, onClose = () => { }, adminRole = null }) {
  const pathname = usePathname();
  const currentPath = pathname ? pathname.replace(/\/+$/, '') || '/' : '';

  const [role, setRole] = useState(adminRole);
  const [openSections, setOpenSections] = useState(() => getDefaultSectionMap(menuSections));

  // Sync adminRole prop or fetch safely from /api/auth/admin-me if omitted
  useEffect(() => {
    if (adminRole) {
      setRole(adminRole);
      return;
    }
    let mounted = true;
    fetch('/api/auth/admin-me', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (mounted && data?.user?.role) {
          setRole(data.user.role);
        }
      })
      .catch(() => { });
    return () => {
      mounted = false;
    };
  }, [adminRole]);

  // Hydrate persisted open/closed section map from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          setOpenSections((prev) => ({ ...prev, ...parsed }));
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Auto-close mobile off-canvas drawer on route change
  useEffect(() => {
    onClose();
  }, [pathname, onClose]);

  const visibleSections = useMemo(() => {
    return menuSections
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => isItemAllowedForRole(item, role)),
      }))
      .filter((section) => section.items.length > 0);
  }, [role]);

  const activeHref = useMemo(() => {
    const allInternalItems = visibleSections
      .flatMap((section) => section.items)
      .filter((item) => !item.external);

    const activeItem = allInternalItems
      .filter((item) => {
        const itemPath = item.href.replace(/\/+$/, '') || '/';
        return currentPath === itemPath || currentPath.startsWith(itemPath + '/');
      })
      .sort((a, b) => b.href.length - a.href.length)[0];

    return activeItem ? activeItem.href : null;
  }, [visibleSections, currentPath]);

  const handleToggleSection = (title) => {
    setOpenSections((prev) => {
      const next = { ...prev, [title]: !prev[title] };
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  return (
    <>
      {/* Mobile Off-Canvas Backdrop (< 1024px) */}
      {isOpen && (
        <div
          onClick={onClose}
          aria-hidden="true"
          className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-40 lg:hidden"
        />
      )}

      <aside
        aria-label="Admin navigation sidebar"
        className={`w-[280px] bg-white fixed inset-y-0 left-0 h-full overflow-y-auto overscroll-contain z-50 lg:z-40 border-r border-neutral-200 flex flex-col shadow-sm transition-transform duration-200 ease-out ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
      >
        {/* Sticky Brand Header */}
        <div className="sticky top-0 p-5 border-b border-neutral-200 bg-white/95 backdrop-blur-sm z-10">
          <div className="flex items-center justify-between gap-2">
            <BrandLogo size="sm" />
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 bg-black text-white text-[9px] font-bold tracking-[0.16em] uppercase rounded-sm">
                ADMIN
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close navigation menu"
                className="lg:hidden p-1.5 rounded-lg text-neutral-600 hover:text-black hover:bg-neutral-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Navigation List */}
        <nav className="p-3 pb-24 flex-1">
          {visibleSections.map((section) => (
            <MenuSection
              key={section.title}
              section={section}
              isOpen={Boolean(openSections[section.title])}
              onToggle={handleToggleSection}
              activeHref={activeHref}
              onItemClick={onClose}
            />
          ))}
        </nav>

        {/* Bottom Sticky Action */}
        <div className="sticky bottom-0 w-full p-4 border-t border-neutral-200 bg-white z-10">
          <Link
            href="/"
            onClick={onClose}
            className="flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-black hover:bg-neutral-800 text-white rounded-lg font-bold text-xs uppercase tracking-wider transition-colors shadow-sm"
          >
            <span>View Website →</span>
          </Link>
        </div>
      </aside>
    </>
  );
}
