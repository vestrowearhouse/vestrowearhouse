"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useWishlist } from "../context/WishlistContext";
import { useRouter, usePathname } from "next/navigation";
import {
  X,
  Upload,
  Loader2,
  MapPin,
  LogOut,
  Package,
  User,
  Settings,
  AlertTriangle,
  CheckCircle,
  Bell,
  Star,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  ShoppingBag,
  ChevronRight,
  Headphones,
  Plus,
  Minus,
  Trash2,
  ArrowRight,
  Info,
  Heart,
  Tag,
  Share2,
} from "lucide-react";
import ProfileSection from "./components/ProfileSection";
import AddressesSection from "./components/AddressesSection";
import OrdersSection from "./components/OrdersSection";
import WishlistSection from "./components/WishlistSection";
import ReviewsSection from "./components/ReviewsSection";
import CouponsSection from "./components/CouponsSection";
import ReferralsSection from "./components/ReferralsSection";
import NotificationsSection from "./components/NotificationsSection";
import SupportSection from "./components/SupportSection";
import SettingsSection from "./components/SettingsSection";
import { computeProfileCompletion } from "../../lib/profileCompletion";
import { formatAddressLine, resolveOrderItemMeta } from "../../lib/bangladeshLocations";

export const PROFILE_SECTIONS = [
  { key: "profile", label: "My Profile", shortLabel: "Profile", subtitle: "Manage your personal details, photo, and clothing fit preferences.", icon: User },
  { key: "orders", label: "My Orders", shortLabel: "Orders", subtitle: "Track deliveries, check item variants, and download PDF invoices.", icon: Package },
  { key: "addresses", label: "Addresses", shortLabel: "Addresses", subtitle: "Manage saved Home and Office locations for faster checkout.", icon: MapPin },
  { key: "wishlist", label: "Wishlist", shortLabel: "Wishlist", subtitle: "Revisit favorite items and recently viewed apparel.", icon: Heart },
  { key: "reviews", label: "Reviews", shortLabel: "Reviews", subtitle: "Share verified reviews on your delivered purchases.", icon: Star },
  { key: "coupons", label: "My Coupons", shortLabel: "Coupons", subtitle: "View and copy active Vestro Wear House discount codes.", icon: Tag },
  { key: "referrals", label: "Refer & Invite", shortLabel: "Referrals", subtitle: "Share your personal referral link and track invited friends.", icon: Share2 },
  { key: "notifications", label: "Notifications & Alerts", shortLabel: "Alerts", subtitle: "Manage order alerts, price drops, restock alerts, and preferences.", icon: Bell },
  { key: "support", label: "Support", shortLabel: "Support", subtitle: "Reach customer care, open tickets, or check size & return guides.", icon: Headphones },
  { key: "settings", label: "Settings", shortLabel: "Settings", subtitle: "Manage password, email verification, active sessions, and account safety.", icon: Settings },
  { key: "cart", label: "Shopping Bag", shortLabel: "Bag", subtitle: "Review selected pieces in your bag before checkout.", icon: ShoppingBag },
];

export const VALID_PROFILE_SECTIONS = new Set(PROFILE_SECTIONS.map((s) => s.key));

export function getProfileSectionUrl(sectionKey) {
  return !sectionKey || sectionKey === "profile" ? "/profile" : `/profile/${sectionKey}`;
}

function resolveSectionFromPath(pathname, fallback = "profile") {
  if (!pathname) return VALID_PROFILE_SECTIONS.has(fallback) ? fallback : "profile";
  if (pathname === "/profile") return "profile";
  if (pathname.startsWith("/profile/")) {
    const seg = pathname.replace("/profile/", "").split("/")[0].toLowerCase();
    return VALID_PROFILE_SECTIONS.has(seg) ? seg : "profile";
  }
  return VALID_PROFILE_SECTIONS.has(fallback) ? fallback : "profile";
}

class SectionErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || "Unexpected section error" };
  }
  componentDidCatch(error) {
    console.error("[Profile SectionErrorBoundary]", error);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-white rounded-xl border border-red-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-8 text-center">
          <div className="w-11 h-11 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-5 h-5" />
          </div>
          <h4 className="text-sm font-bold uppercase tracking-wider text-neutral-900 mb-1">
            Unable to Display Section
          </h4>
          <p className="text-xs text-neutral-500 mb-5 max-w-sm mx-auto">
            We ran into an unexpected display issue here. Other account sections remain available.
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: "" });
              if (this.props.onRetry) this.props.onRetry();
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry Section</span>
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function ProfileClient({ initialSection = "profile" }) {
  const { user, logout, loading, isCheckingAuth, checkAuth } = useAuth();
  const { cart, removeFromCart, updateQuantity, fetchCart, addToCart } = useCart();
  const { wishlist, removeFromWishlist } = useWishlist();
  const router = useRouter();
  const pathname = usePathname();

  const [activeTab, setActiveTab] = useState(() => resolveSectionFromPath(pathname, initialSection));
  const [edit, setEdit] = useState(false);

  const loadedUserIdRef = useRef(null);
  const loggingOutRef = useRef(false);
  const avatarBlobUrlRef = useRef(null);

  const [profileUser, setProfileUser] = useState(null);
  const [referralInfo, setReferralInfo] = useState({ referralCode: "", referralCount: 0, referredByCode: "" });
  const [addresses, setAddresses] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [profileError, setProfileError] = useState(null);
  const [ordersError, setOrdersError] = useState(null);
  const [notificationsError, setNotificationsError] = useState(null);
  const [avatarError, setAvatarError] = useState(null);
  const [avatarImgFailed, setAvatarImgFailed] = useState(false);

  // Feature states
  const [isUploading, setIsUploading] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [notificationPrefs, setNotificationPrefs] = useState({
    orderUpdates: true,
    promotions: true,
    priceDrops: true,
    backInStock: true,
  });
  const [loadingNotifications, setLoadingNotifications] = useState(false);

  // Toast system
  const [toasts, setToasts] = useState([]);
  const toastTimerRef = useRef({});

  // Mobile swipeable tabs refs & touch tracking
  const mobileTabRefs = useRef({});
  const touchStartRef = useRef(null);

  // Logout Modal States
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutStatus, setLogoutStatus] = useState(null);

  // Profile form state
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    address: "",
    birthday: "",
    gender: "",
    sizePreferences: { topSize: "", bottomSize: "", fit: "" },
  });

  // Dynamic support settings
  const [supportSettings, setSupportSettings] = useState({
    email: "support@vestrowearhouse.com",
    whatsapp: "+880 1345-447500",
  });

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    if (toastTimerRef.current[id]) {
      clearTimeout(toastTimerRef.current[id]);
      delete toastTimerRef.current[id];
    }
  }, []);

  const showToast = useCallback(
    (type, message) => {
      if (!message) return;
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, type, message }]);
      toastTimerRef.current[id] = setTimeout(() => {
        dismissToast(id);
      }, 4200);
    },
    [dismissToast]
  );

  useEffect(() => {
    const timers = toastTimerRef.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
      if (avatarBlobUrlRef.current) {
        URL.revokeObjectURL(avatarBlobUrlRef.current);
        avatarBlobUrlRef.current = null;
      }
    };
  }, []);

  // Sync activeTab with URL path (supports browser Back/Forward + direct section URLs)
  useEffect(() => {
    if (!pathname) return;
    if (pathname === "/profile") {
      // Support legacy ?tab=... query links seamlessly
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const queryTab = params.get("tab") || params.get("section");
        if (queryTab && VALID_PROFILE_SECTIONS.has(queryTab)) {
          setActiveTab(queryTab);
          if (queryTab !== "profile") {
            router.replace(getProfileSectionUrl(queryTab), { scroll: false });
          }
          return;
        }
      }
      setActiveTab("profile");
      return;
    }

    if (pathname.startsWith("/profile/")) {
      const segment = pathname.replace("/profile/", "").split("/")[0];
      if (VALID_PROFILE_SECTIONS.has(segment)) {
        setActiveTab(segment);
      } else {
        setActiveTab("profile");
        router.replace("/profile", { scroll: false });
      }
    }
  }, [pathname, router]);

  // Center active mobile tab smoothly in horizontal strip
  useEffect(() => {
    const el = mobileTabRefs.current[activeTab];
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }, [activeTab]);

  const navigateToSection = useCallback(
    (sectionKey) => {
      const target = VALID_PROFILE_SECTIONS.has(sectionKey) ? sectionKey : "profile";
      setActiveTab(target);
      const targetUrl = getProfileSectionUrl(target);
      if (pathname !== targetUrl) {
        router.push(targetUrl, { scroll: false });
      }
    },
    [pathname, router]
  );

  const handleExpiredSession = useCallback(() => {
    if (loggingOutRef.current) return;
    setSessionExpired(true);
    try {
      localStorage.removeItem("currentUser");
    } catch (_) { }
    const redirectTarget = encodeURIComponent(pathname || "/profile");
    router.push(`/login?redirect=${redirectTarget}`);
  }, [pathname, router]);

  const fetchNotifications = useCallback(async () => {
    try {
      setLoadingNotifications(true);
      setNotificationsError(null);
      const res = await fetch(`/api/user/notifications?t=${Date.now()}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to load notifications");
      }
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      if (data.preferences) {
        setNotificationPrefs({
          orderUpdates: data.preferences.orderUpdates ?? true,
          promotions: data.preferences.promotions ?? true,
          priceDrops: data.preferences.priceDrops ?? true,
          backInStock: data.preferences.backInStock ?? true,
        });
      }
    } catch (err) {
      console.error("Failed to load notifications", err);
      setNotificationsError(err.message || "Could not load notifications right now.");
    } finally {
      setLoadingNotifications(false);
    }
  }, [handleExpiredSession]);

  const markNotificationAsRead = async (notificationId, currentStatus) => {
    if (currentStatus) return;
    setNotifications((prev) => prev.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n)));

    try {
      const res = await fetch("/api/user/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ notification_id: notificationId }),
      });
      if (res.status === 401) {
        handleExpiredSession();
      } else if (!res.ok) {
        setNotifications((prev) => prev.map((n) => (n.id === notificationId ? { ...n, is_read: false } : n)));
      }
    } catch (err) {
      console.error("Failed to mark read", err);
      setNotifications((prev) => prev.map((n) => (n.id === notificationId ? { ...n, is_read: false } : n)));
    }
  };

  const fetchOrders = useCallback(async () => {
    try {
      setLoadingOrders(true);
      setOrdersError(null);
      const res = await fetch(`/api/orders?t=${Date.now()}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to load orders");
      }
      setOrders(Array.isArray(data.orders) ? data.orders : []);
    } catch (err) {
      console.error("Failed to load orders", err);
      setOrdersError(err.message || "Could not load your orders.");
    } finally {
      setLoadingOrders(false);
    }
  }, [handleExpiredSession]);

  const fetchProfileData = useCallback(async () => {
    try {
      setLoadingProfile(true);
      setProfileError(null);
      const res = await fetch(`/api/user/profile?t=${Date.now()}`, {
        credentials: "include",
        cache: "no-store",
      });

      if (res.status === 401) {
        handleExpiredSession();
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to load profile");
      }

      setProfileUser(data.user || null);
      if (data.customerProfile) {
        setReferralInfo({
          referralCode: data.customerProfile.referralCode || "",
          referralCount: Number(data.customerProfile.referralCount || 0),
          referredByCode: data.customerProfile.referredByCode || "",
        });
      }
      const addrList = Array.isArray(data.addresses)
        ? data.addresses
        : Array.isArray(data.customerProfile?.addresses)
          ? data.customerProfile.addresses
          : [];
      setAddresses(addrList);

      if (data.ordersError) {
        setOrdersError(data.ordersError);
      } else {
        setOrders(Array.isArray(data.orders) ? data.orders : []);
      }

      const defaultAddr = addrList.find((a) => a.isDefault) || addrList[0];
      const addrString = defaultAddr?.full || formatAddressLine(data.user?.address);
      setFormData({
        name: data.user?.name || "",
        phone: data.user?.phone || "",
        address: addrString,
        birthday: data.customerProfile?.birthday || "",
        gender: data.customerProfile?.gender || "",
        sizePreferences: {
          topSize: data.customerProfile?.sizePreferences?.topSize || "",
          bottomSize: data.customerProfile?.sizePreferences?.bottomSize || "",
          fit: data.customerProfile?.sizePreferences?.fit || "",
        },
      });
    } catch (error) {
      console.error("[Profile] Error fetching profile:", error);
      setProfileError(error.message || "Failed to load your profile.");
    } finally {
      setLoadingProfile(false);
    }
  }, [handleExpiredSession]);

  const currentUserId = user?.id || user?._id || user?.uid || null;

  // Redirect if unauthenticated; fetch profile & notifications once per authenticated user session
  useEffect(() => {
    if (loggingOutRef.current) return;
    if (!loading && !isCheckingAuth && !currentUserId) {
      loadedUserIdRef.current = null;
      const redirectTarget = encodeURIComponent(pathname || "/profile");
      router.push(`/login?redirect=${redirectTarget}`);
      return;
    }

    if (currentUserId && loadedUserIdRef.current !== currentUserId) {
      loadedUserIdRef.current = currentUserId;
      fetchProfileData();
      fetchNotifications();
    }
  }, [currentUserId, loading, isCheckingAuth, router, pathname, fetchProfileData, fetchNotifications]);

  // Seed form inputs strictly before authoritative API data arrives (never clobber intentional empties)
  useEffect(() => {
    if (user && !profileUser && !edit) {
      const addrString = formatAddressLine(user.address);
      setFormData((prev) => ({
        ...prev,
        name: prev.name || user.name || "",
        phone: prev.phone || user.phone || "",
        address: prev.address || addrString || "",
      }));
    }
  }, [user, profileUser, edit]);

  // Reset image fallback when avatar changes
  const activeAvatarSrc = avatarPreview || profileUser?.avatar || user?.photoURL || user?.avatar || "";
  useEffect(() => {
    setAvatarImgFailed(false);
  }, [activeAvatarSrc]);

  // Fetch support settings
  useEffect(() => {
    const cached =
      typeof window !== "undefined"
        ? sessionStorage.getItem("vestro_settings_cache") || sessionStorage.getItem("stellar_settings_cache")
        : null;
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        setSupportSettings({
          email: parsed.contactEmail || parsed.email || "support@vestrowearhouse.com",
          whatsapp: parsed.whatsappNumber || parsed.whatsapp_url || parsed.contactPhone || parsed.phone || "+880 1345-447500",
        });
        return;
      } catch (_) { }
    }

    fetch("/api/settings")
      .then((res) => res.json())
      .then((data) => {
        if (data?.settings) {
          try {
            sessionStorage.setItem("vestro_settings_cache", JSON.stringify(data.settings));
          } catch (_) { }
          setSupportSettings({
            email: data.settings.contactEmail || data.settings.email || "support@vestrowearhouse.com",
            whatsapp: data.settings.whatsappNumber || data.settings.whatsapp_url || data.settings.contactPhone || data.settings.phone || "+880 1345-447500",
          });
        }
      })
      .catch((err) => console.error("Failed to load settings", err));
  }, []);

  // Refresh orders if visiting Orders tab cleanly
  useEffect(() => {
    if (activeTab === "orders" && user && orders.length === 0 && !ordersError && !loadingOrders) {
      fetchOrders();
    }
  }, [activeTab, user, orders.length, ordersError, loadingOrders, fetchOrders]);

  // Swipe handlers for mobile content panel (switches left/right between top tabs cleanly)
  const handleTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e) => {
    if (!touchStartRef.current || e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    const dt = Date.now() - touchStartRef.current.time;
    touchStartRef.current = null;

    // Require clear horizontal swipe (not vertical scroll)
    if (dt < 500 && Math.abs(dx) > 75 && Math.abs(dy) < 45 && Math.abs(dx) > Math.abs(dy) * 1.8) {
      const currentIdx = PROFILE_SECTIONS.findIndex((s) => s.key === activeTab);
      if (currentIdx === -1) return;
      if (dx < 0 && currentIdx < PROFILE_SECTIONS.length - 1) {
        navigateToSection(PROFILE_SECTIONS[currentIdx + 1].key);
      } else if (dx > 0 && currentIdx > 0) {
        navigateToSection(PROFILE_SECTIONS[currentIdx - 1].key);
      }
    }
  };

  // Keyboard ArrowLeft / ArrowRight navigation across tabs
  const handleTabKeyDown = (e, idx) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = PROFILE_SECTIONS[(idx + 1) % PROFILE_SECTIONS.length];
      navigateToSection(next.key);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = PROFILE_SECTIONS[(idx - 1 + PROFILE_SECTIONS.length) % PROFILE_SECTIONS.length];
      navigateToSection(prev.key);
    }
  };

  // Logout Handlers
  const handleLogoutClick = () => {
    setShowLogoutModal(true);
    setLogoutStatus(null);
  };

  const performLogout = async () => {
    loggingOutRef.current = true;
    setIsLoggingOut(true);
    setLogoutStatus(null);

    try {
      const result = await logout();
      if (!result.success) {
        console.warn("[Profile] Logout returned error, continuing anyway:", result.error);
      }
      setLogoutStatus("success");
      await new Promise((resolve) => setTimeout(resolve, 250));
      window.location.href = "/";
    } catch (error) {
      console.error("[Profile] Logout error:", error);
      loggingOutRef.current = false;
      setLogoutStatus("error");
      setIsLoggingOut(false);
    }
  };

  const cancelLogout = () => {
    setShowLogoutModal(false);
    setLogoutStatus(null);
    setIsLoggingOut(false);
  };

  // Profile Picture Upload Handler (Cloudinary via /api/user/avatar)
  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setAvatarError(null);
    const allowedTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      const msg = "Only JPG, PNG, and WebP images are allowed.";
      setAvatarError(msg);
      showToast("error", msg);
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      const msg = "Image size must be 2MB or smaller.";
      setAvatarError(msg);
      showToast("error", msg);
      return;
    }

    if (avatarBlobUrlRef.current) {
      URL.revokeObjectURL(avatarBlobUrlRef.current);
      avatarBlobUrlRef.current = null;
    }
    const objectUrl = URL.createObjectURL(file);
    avatarBlobUrlRef.current = objectUrl;
    setAvatarPreview(objectUrl);
    setIsUploading(true);

    const formPayload = new FormData();
    formPayload.append("avatar", file);

    try {
      const res = await fetch("/api/user/avatar", {
        method: "POST",
        credentials: "include",
        body: formPayload,
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to update profile picture.");
      }
      if (data.url && avatarBlobUrlRef.current) {
        URL.revokeObjectURL(avatarBlobUrlRef.current);
        avatarBlobUrlRef.current = null;
      }
      setAvatarPreview(data.url || objectUrl);
      showToast("success", "Profile photo updated.");
      await fetchProfileData();
      if (checkAuth) await checkAuth();
    } catch (err) {
      console.error("Avatar upload failed:", err);
      if (avatarBlobUrlRef.current) {
        URL.revokeObjectURL(avatarBlobUrlRef.current);
        avatarBlobUrlRef.current = null;
      }
      setAvatarPreview(null);
      const msg = err.message || "Avatar upload failed. Please try again.";
      setAvatarError(msg);
      showToast("error", msg);
    } finally {
      setIsUploading(false);
    }
  };

  // Save Profile Data (never sends raw address string over structured addresses)
  const handleSaveProfile = async () => {
    try {
      setSavingProfile(true);
      const payload = {
        name: formData.name,
        phone: formData.phone,
        birthday: formData.birthday || "",
        gender: formData.gender || "",
        sizePreferences: formData.sizePreferences,
      };
      const res = await fetch("/api/user/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to update profile");
      }
      setEdit(false);
      showToast("success", "Profile updated successfully.");
      await fetchProfileData();
      if (checkAuth) await checkAuth();
    } catch (err) {
      console.error(err);
      showToast("error", err.message || "Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  // Refresh address book after Add / Edit / Set Default / Delete
  const handleRefreshAddresses = async (updatedList) => {
    if (Array.isArray(updatedList)) {
      setAddresses(updatedList);
      const def = updatedList.find((a) => a.isDefault) || updatedList[0];
      setFormData((prev) => ({
        ...prev,
        address: def ? def.full : "",
      }));
    }
    await fetchProfileData();
    if (checkAuth) await checkAuth();
  };

  if (sessionExpired) {
    return (
      <div className="min-h-[75vh] bg-white flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full bg-white border border-neutral-200 rounded-xl p-8 text-center shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-extrabold uppercase tracking-tight text-neutral-900 mb-1.5">
            Session Expired
          </h2>
          <p className="text-sm text-neutral-500 mb-6">
            Your session has ended for security reasons. Sign in again to access your account.
          </p>
          <button
            type="button"
            onClick={() => router.push(`/login?redirect=${encodeURIComponent(pathname || "/profile")}`)}
            className="px-6 py-3 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
          >
            Sign In Again
          </button>
        </div>
      </div>
    );
  }

  if (!isLoggingOut && (loading || isCheckingAuth || (!user && !profileUser))) {
    return <ProfilePageSkeleton />;
  }

  const activeUser = profileUser || user;
  const currentSection = PROFILE_SECTIONS.find((s) => s.key === activeTab) || PROFILE_SECTIONS[0];
  const unreadNotificationCount = notifications.filter((n) => !n.is_read).length;

  // Profile completion calculated from real required data (optional fields excluded)
  const completion = computeProfileCompletion(
    {
      ...activeUser,
      name: formData.name || activeUser?.name,
      phone: formData.phone || activeUser?.phone,
      avatar: activeAvatarSrc || activeUser?.avatar,
      address: formData.address || activeUser?.address,
    },
    {
      birthday: formData.birthday,
      gender: formData.gender,
      sizePreferences: formData.sizePreferences,
    },
    addresses
  );
  const completionScore = completion.score;

  const displayInitial = (activeUser?.name || activeUser?.email || "V").trim().charAt(0).toUpperCase();

  return (
    <div className="min-h-screen bg-[#f2f2ef] text-neutral-900 pt-8 pb-32 md:pb-24">
      {/* Toast Notifications */}
      <div
        role="status"
        aria-live="polite"
        className="fixed top-20 right-4 left-4 sm:left-auto sm:w-[352px] z-[110] flex flex-col gap-2 pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              className={`pointer-events-auto flex items-start gap-2.5 p-3.5 rounded-lg border shadow-sm bg-white ${toast.type === "error"
                  ? "border-red-300 text-red-700"
                  : toast.type === "success"
                    ? "border-emerald-300 text-emerald-800"
                    : "border-neutral-300 text-neutral-900"
                }`}
            >
              {toast.type === "error" ? (
                <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
              ) : toast.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
              ) : (
                <Info className="w-4 h-4 text-neutral-700 flex-shrink-0 mt-0.5" />
              )}
              <p className="text-xs font-medium flex-1 leading-relaxed">{toast.message}</p>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="text-neutral-400 hover:text-neutral-900 p-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Main Storefront Container — aligned flush with Navbar gutters */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-8">
        {/* Refined Monochrome Account Header + Breadcrumb */}
        <header className="bg-neutral-50/80 border border-neutral-200 rounded-2xl px-5 py-5 sm:px-7 sm:py-6 mb-6 md:mb-8 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between gap-3">
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-400"
            >
              <Link
                href="/"
                className="hover:text-black transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
              >
                Home
              </Link>
              <ChevronRight className="w-3 h-3 text-neutral-300" />
              <Link
                href="/profile"
                onClick={(e) => {
                  if (activeTab !== "profile") {
                    e.preventDefault();
                    navigateToSection("profile");
                  }
                }}
                className="hover:text-black transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
              >
                My Account
              </Link>
              <ChevronRight className="w-3 h-3 text-neutral-300" />
              <span className="text-neutral-900">{currentSection.shortLabel}</span>
            </nav>

            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-neutral-200 text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-700">
              {(() => {
                const SectionIcon = currentSection.icon;
                return <SectionIcon className="w-3 h-3 text-black" />;
              })()}
              <span>{currentSection.label}</span>
            </span>
          </div>

          <div className="mt-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-1 h-10 sm:h-11 bg-black rounded-full flex-shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <h1 className="text-2xl sm:text-3xl font-extrabold uppercase tracking-[0.06em] text-neutral-900 leading-none">
                  My Account
                </h1>
                <p className="text-xs text-neutral-500 mt-1.5 leading-relaxed">
                  {currentSection.subtitle}
                </p>
              </div>
            </div>

            <div className="bg-white border border-neutral-200 rounded-xl px-4 py-2.5 flex items-center gap-3.5 sm:gap-4 w-full lg:w-auto overflow-hidden">
              <div className="min-w-0 flex-1 lg:flex-initial">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-400">
                  Signed In As
                </p>
                <p
                  className="text-xs font-semibold text-neutral-900 truncate max-w-[200px] sm:max-w-[230px]"
                  title={activeUser?.email || ""}
                >
                  {activeUser?.email}
                </p>
              </div>

              <div className="h-7 w-px bg-neutral-200 flex-shrink-0" aria-hidden="true" />

              <button
                type="button"
                onClick={() => navigateToSection("orders")}
                className="text-left flex-shrink-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black rounded px-1"
              >
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-400 group-hover:text-neutral-600 transition-colors">
                  Orders
                </p>
                <p className="text-xs font-extrabold text-neutral-900 tabular-nums">
                  {orders.length}
                </p>
              </button>

              <div className="h-7 w-px bg-neutral-200 flex-shrink-0" aria-hidden="true" />

              <button
                type="button"
                onClick={() => navigateToSection("profile")}
                className="text-left flex-shrink-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black rounded px-1"
              >
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-400 group-hover:text-neutral-600 transition-colors">
                  Profile
                </p>
                <p className="text-xs font-extrabold text-neutral-900 tabular-nums">
                  {completionScore}%
                </p>
              </button>
            </div>
          </div>
        </header>

        {/* Mobile Compact Header + Swipeable Top Tabs */}
        <div className="md:hidden mb-6 space-y-4">
          {/* Compact User Card */}
          <div className="bg-white border border-neutral-200 rounded-xl p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] flex items-center gap-3.5">
            <div className="relative w-14 h-14 flex-shrink-0 group">
              <div className="w-full h-full rounded-full overflow-hidden bg-black text-white border border-neutral-200 flex items-center justify-center text-lg font-bold">
                {isUploading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-white" />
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
              <label
                htmlFor="avatarUploadMobile"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                }}
                aria-label="Upload profile picture"
                className="absolute -bottom-1 -right-1 w-6 h-6 bg-black text-white rounded-full border-2 border-white flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
              >
                <Upload className="w-3 h-3" />
              </label>
              <input
                type="file"
                id="avatarUploadMobile"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={handleImageUpload}
              />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold uppercase tracking-wide text-neutral-900 truncate">
                  {activeUser?.name || "Member"}
                </p>
                <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-700 flex-shrink-0">
                  {completionScore}%
                </span>
              </div>
              <p className="text-xs text-neutral-500 truncate mt-0.5">{activeUser?.email}</p>
              <div className="w-full h-1.5 bg-neutral-100 rounded-full overflow-hidden mt-2">
                <div
                  className="h-full bg-black transition-all duration-500"
                  style={{ width: `${completionScore}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogoutClick}
              disabled={isLoggingOut}
              aria-label="Logout"
              className="p-2 text-red-600 hover:bg-red-50 rounded-lg border border-transparent hover:border-red-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

          {avatarError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {avatarError}
            </p>
          )}

          {/* Horizontally Swipeable Top Tabs */}
          <div
            role="tablist"
            aria-label="Account sections"
            className="flex items-center gap-2 overflow-x-auto touch-pan-x snap-x snap-mandatory pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {PROFILE_SECTIONS.map((tab, idx) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  ref={(el) => {
                    mobileTabRefs.current[tab.key] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => navigateToSection(tab.key)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`snap-start flex-shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border text-xs font-bold uppercase tracking-wider transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-1 ${isActive
                      ? "bg-black text-white border-black shadow-sm"
                      : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                    }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.shortLabel}</span>
                  {tab.key === "referrals" && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums ${isActive ? "bg-white text-black" : "bg-neutral-900 text-white"
                        }`}
                    >
                      {referralInfo.referralCount || 0}
                    </span>
                  )}
                  {tab.key === "notifications" && unreadNotificationCount > 0 && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${isActive ? "bg-white text-black" : "bg-red-600 text-white"
                        }`}
                    >
                      {unreadNotificationCount}
                    </span>
                  )}
                  {tab.key === "wishlist" && (wishlist?.length || 0) > 0 && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${isActive ? "bg-white text-black" : "bg-neutral-900 text-white"
                        }`}
                    >
                      {wishlist.length}
                    </span>
                  )}
                  {tab.key === "cart" && (cart?.items?.length || 0) > 0 && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${isActive ? "bg-white text-black" : "bg-neutral-900 text-white"
                        }`}
                    >
                      {cart.items.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Desktop Sidebar + Content Grid */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 lg:gap-8">
          {/* Desktop Sidebar */}
          <aside className="hidden md:block md:col-span-1">
            <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-6 sticky top-24">
              <div className="flex flex-col items-center text-center">
                {/* Black Default Avatar with Upload Overlay */}
                <div className="relative w-24 h-24 mb-3.5 group">
                  <div className="w-full h-full rounded-full overflow-hidden bg-black text-white border border-neutral-200 flex items-center justify-center text-2xl font-extrabold">
                    {isUploading ? (
                      <Loader2 className="w-7 h-7 animate-spin text-white" />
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
                      <User className="w-8 h-8 text-white" />
                    )}
                  </div>

                  <label
                    htmlFor="avatarUploadDesktop"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.currentTarget.click();
                      }
                    }}
                    aria-label="Change profile photo"
                    className="absolute inset-0 bg-black/60 rounded-full flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
                  >
                    <Upload className="w-4 h-4 mb-1" />
                    <span className="text-[10px] font-bold uppercase tracking-wider">Change</span>
                  </label>
                  <input
                    type="file"
                    id="avatarUploadDesktop"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={handleImageUpload}
                  />
                </div>

                {avatarError && (
                  <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5 mb-2.5 w-full">
                    {avatarError}
                  </p>
                )}

                <h2 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900 truncate max-w-full">
                  {activeUser?.name || "Member"}
                </h2>
                <p className="text-xs text-neutral-500 truncate max-w-full mt-0.5">{activeUser?.email}</p>

                {/* Profile Progress */}
                <div className="w-full mt-5 pt-4 border-t border-neutral-100">
                  <div className="flex justify-between text-[11px] font-bold uppercase tracking-wider mb-1.5">
                    <span className="text-neutral-500">Profile Complete</span>
                    <span className="text-neutral-900">{completionScore}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-neutral-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-black transition-all duration-500"
                      style={{ width: `${completionScore}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Navigation Menu */}
              <nav role="tablist" aria-label="Account sections" className="mt-6 space-y-1">
                {PROFILE_SECTIONS.map((tab, idx) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => navigateToSection(tab.key)}
                      onKeyDown={(e) => handleTabKeyDown(e, idx)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-1 ${isActive
                          ? "bg-black text-white"
                          : "text-neutral-700 hover:bg-neutral-50 hover:text-black"
                        }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4" />
                        <span>{tab.label}</span>
                      </span>
                      {tab.key === "referrals" && (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums ${isActive ? "bg-white text-black" : "bg-neutral-900 text-white"
                            }`}
                        >
                          {referralInfo.referralCount || 0}
                        </span>
                      )}
                      {tab.key === "notifications" && unreadNotificationCount > 0 && (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isActive ? "bg-white text-black" : "bg-red-600 text-white"
                            }`}
                        >
                          {unreadNotificationCount}
                        </span>
                      )}
                      {tab.key === "wishlist" && (wishlist?.length || 0) > 0 && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${isActive ? "bg-white text-black" : "bg-neutral-900 text-white"
                            }`}
                        >
                          {wishlist.length}
                        </span>
                      )}
                      {tab.key === "cart" && (cart?.items?.length || 0) > 0 && (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isActive ? "bg-white text-black" : "bg-neutral-200 text-neutral-900"
                            }`}
                        >
                          {cart.items.length}
                        </span>
                      )}
                    </button>
                  );
                })}

                <div className="pt-3 mt-3 border-t border-neutral-100">
                  <button
                    type="button"
                    onClick={handleLogoutClick}
                    disabled={isLoggingOut}
                    className="w-full text-left px-3.5 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider text-red-600 hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-1"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{isLoggingOut ? "Logging out..." : "Log Out"}</span>
                  </button>
                </div>
              </nav>
            </div>
          </aside>

          {/* Main Section Panel (with touch swipe support for mobile tabs) */}
          <div
            className="md:col-span-3 min-w-0"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                {/* SECTION 1: PROFILE */}
                {activeTab === "profile" && (
                  <SectionErrorBoundary onRetry={fetchProfileData}>
                    <ProfileSection
                      activeUser={activeUser}
                      formData={formData}
                      setFormData={setFormData}
                      edit={edit}
                      setEdit={setEdit}
                      loadingProfile={loadingProfile}
                      profileUser={profileUser}
                      profileError={profileError}
                      savingProfile={savingProfile}
                      handleSaveProfile={handleSaveProfile}
                      fetchProfileData={fetchProfileData}
                      completion={completion}
                      activeAvatarSrc={activeAvatarSrc}
                      avatarImgFailed={avatarImgFailed}
                      setAvatarImgFailed={setAvatarImgFailed}
                      isUploading={isUploading}
                      handleImageUpload={handleImageUpload}
                      avatarError={avatarError}
                      navigateToSection={navigateToSection}
                      referralInfo={referralInfo}
                      showToast={showToast}
                    />
                  </SectionErrorBoundary>
                )}

                {/* SECTION 2: ORDERS */}
                {activeTab === "orders" && (
                  <SectionErrorBoundary onRetry={fetchOrders}>
                    <OrdersSection
                      activeUser={activeUser}
                      orders={orders}
                      loadingOrders={loadingOrders}
                      ordersError={ordersError}
                      fetchOrders={fetchOrders}
                      fetchCart={fetchCart}
                      showToast={showToast}
                      handleExpiredSession={handleExpiredSession}
                    />
                  </SectionErrorBoundary>
                )}

                {/* SECTION 3: ADDRESSES */}
                {activeTab === "addresses" && (
                  <SectionErrorBoundary onRetry={fetchProfileData}>
                    <AddressesSection
                      activeUser={activeUser}
                      addresses={addresses}
                      onRefreshAddresses={handleRefreshAddresses}
                      showToast={showToast}
                      handleExpiredSession={handleExpiredSession}
                    />
                  </SectionErrorBoundary>
                )}

                {/* SECTION 4: WISHLIST & RECENTLY VIEWED */}
                {activeTab === "wishlist" && (
                  <SectionErrorBoundary>
                    <WishlistSection
                      wishlist={wishlist}
                      removeFromWishlist={removeFromWishlist}
                      addToCart={addToCart}
                      showToast={showToast}
                    />
                  </SectionErrorBoundary>
                )}

                {/* SECTION 5: MY REVIEWS */}
                {activeTab === "reviews" && (
                  <SectionErrorBoundary>
                    <ReviewsSection
                      showToast={showToast}
                      handleExpiredSession={handleExpiredSession}
                    />
                  </SectionErrorBoundary>
                )}

                {/* SECTION 6: MY COUPONS */}
                {activeTab === "coupons" && (
                  <SectionErrorBoundary>
                    <CouponsSection
                      showToast={showToast}
                      handleExpiredSession={handleExpiredSession}
                    />
                  </SectionErrorBoundary>
                )}

                {/* SECTION 6B: REFER & INVITE */}
                {activeTab === "referrals" && (
                  <SectionErrorBoundary>
                    <ReferralsSection
                      initialReferralInfo={referralInfo}
                      showToast={showToast}
                      handleExpiredSession={handleExpiredSession}
                    />
                  </SectionErrorBoundary>
                )}

                {/* SECTION 7: NOTIFICATIONS, PREFERENCES & ALERTS */}
                {activeTab === "notifications" && (
                  <SectionErrorBoundary onRetry={fetchNotifications}>
                    <NotificationsSection
                      notifications={notifications}
                      setNotifications={setNotifications}
                      preferences={notificationPrefs}
                      setPreferences={setNotificationPrefs}
                      loadingNotifications={loadingNotifications}
                      notificationsError={notificationsError}
                      fetchNotifications={fetchNotifications}
                      markNotificationAsRead={markNotificationAsRead}
                      showToast={showToast}
                      handleExpiredSession={handleExpiredSession}
                    />
                  </SectionErrorBoundary>
                )}

                {/* SECTION 8: SUPPORT */}
                {activeTab === "support" && (
                  <SectionErrorBoundary>
                    <SupportSection
                      orders={orders}
                      supportSettings={supportSettings}
                      showToast={showToast}
                      handleExpiredSession={handleExpiredSession}
                    />
                  </SectionErrorBoundary>
                )}

                {/* SECTION 9: SETTINGS */}
                {activeTab === "settings" && (
                  <SectionErrorBoundary>
                    <SettingsSection
                      activeUser={activeUser}
                      orders={orders}
                      fetchProfileData={fetchProfileData}
                      checkAuth={checkAuth}
                      showToast={showToast}
                      handleExpiredSession={handleExpiredSession}
                    />
                  </SectionErrorBoundary>
                )}

                {/* SECTION 7: SHOPPING BAG / CART */}
                {activeTab === "cart" && (
                  <SectionErrorBoundary>
                    <div className="bg-white rounded-xl border border-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 sm:p-6">
                      <div className="flex items-center justify-between pb-5 mb-6 border-b border-neutral-100">
                        <div>
                          <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-wider text-neutral-900">
                            Shopping Bag
                          </h2>
                          <p className="text-xs text-neutral-500 mt-0.5">
                            Review your selected items before checkout.
                          </p>
                        </div>
                        <span className="text-xs bg-neutral-100 border border-neutral-200 text-neutral-900 px-3 py-1 rounded-full font-bold uppercase tracking-wider">
                          {cart?.items?.length || 0} Items
                        </span>
                      </div>

                      {cart?.items?.length > 0 ? (
                        <div className="space-y-3.5">
                          {cart.items.map((item, index) => {
                            const product = item?.product;
                            if (!product) return null;
                            const productId = product._id || product.id || item.productId || item.id || index;
                            const variantSku = item.variantSku || item.variantData?.variantSku || null;
                            const itemKey = `${productId}-${variantSku || index}`;
                            const meta = resolveOrderItemMeta(item);
                            const price = item.variantPrice || product.sellingPrice || product.price || 0;
                            const image =
                              item.variantData?.variantImage ||
                              product.featuredImage ||
                              (product.images && product.images[0]) ||
                              product.image ||
                              "/placeholder.png";
                            const productHref = product.slug ? `/product/${product.slug}` : "/shop";

                            return (
                              <div
                                key={itemKey}
                                className="flex items-center gap-4 p-4 border border-neutral-200 rounded-xl bg-white hover:border-neutral-300 transition-colors"
                              >
                                <Link
                                  href={productHref}
                                  className="w-[72px] h-[72px] sm:w-20 sm:h-20 relative flex-shrink-0 bg-neutral-50 rounded-lg overflow-hidden border border-neutral-200 block"
                                >
                                  <img src={image} alt={product.name} className="w-full h-full object-cover" />
                                </Link>

                                <div className="flex-1 min-w-0">
                                  <Link
                                    href={productHref}
                                    className="font-bold text-neutral-900 text-sm truncate pr-2 block hover:underline"
                                  >
                                    {product.name}
                                  </Link>
                                  {(meta.size || meta.color || meta.extraAttrs?.length > 0) && (
                                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-neutral-600">
                                      {meta.size && (
                                        <span className="px-2 py-0.5 bg-neutral-100 rounded border border-neutral-200 font-semibold">
                                          Size: {meta.size}
                                        </span>
                                      )}
                                      {meta.color && (
                                        <span className="px-2 py-0.5 bg-neutral-100 rounded border border-neutral-200 font-semibold">
                                          Color: {meta.color}
                                        </span>
                                      )}
                                      {meta.extraAttrs?.map((a) => (
                                        <span
                                          key={`${a.key}-${a.value}`}
                                          className="px-2 py-0.5 bg-neutral-100 rounded border border-neutral-200 font-semibold"
                                        >
                                          {a.key}: {a.value}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  <p className="text-neutral-900 font-extrabold text-sm mt-1">
                                    ৳{Number(price).toLocaleString()}
                                  </p>
                                </div>

                                <div className="flex flex-col items-end gap-2">
                                  <div className="flex items-center gap-1.5 bg-neutral-50 rounded-lg p-1 border border-neutral-200">
                                    <button
                                      type="button"
                                      onClick={() => updateQuantity(productId, item.quantity - 1, variantSku)}
                                      disabled={item.quantity <= 1}
                                      aria-label="Decrease quantity"
                                      className="w-7 h-7 flex items-center justify-center bg-white hover:bg-neutral-100 rounded border border-neutral-200 text-neutral-800 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <span className="text-xs font-bold w-6 text-center">{item.quantity}</span>
                                    <button
                                      type="button"
                                      onClick={() => updateQuantity(productId, item.quantity + 1, variantSku)}
                                      aria-label="Increase quantity"
                                      className="w-7 h-7 flex items-center justify-center bg-white hover:bg-neutral-100 rounded border border-neutral-200 text-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => removeFromCart(productId, variantSku)}
                                    className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 rounded"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Remove</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}

                          <div className="pt-5 border-t border-neutral-200 mt-5">
                            <div className="flex justify-between items-center mb-4">
                              <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                                Subtotal
                              </span>
                              <span className="text-xl font-extrabold text-neutral-900">
                                ৳{Number(cart?.total || 0).toLocaleString()}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => router.push("/checkout")}
                              className="w-full py-3.5 bg-black text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-neutral-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
                            >
                              Proceed to Checkout
                            </button>
                          </div>
                        </div>
                      ) : (
                        <EmptyState
                          icon={ShoppingBag}
                          title="Your Bag Is Empty"
                          description="Add apparel or accessories to your bag to get started."
                          actionLabel="Shop New Arrivals"
                          onAction={() => router.push("/shop")}
                        />
                      )}
                    </div>
                  </SectionErrorBoundary>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Logout Confirmation Modal */}
      <AnimatePresence>
        {showLogoutModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 flex items-center justify-center z-[100] p-4 backdrop-blur-sm"
            onClick={cancelLogout}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-neutral-200 rounded-xl shadow-xl max-w-md w-full p-7"
            >
              {logoutStatus === "success" ? (
                <div className="text-center">
                  <div className="mb-4 flex justify-center">
                    <CheckCircle className="w-12 h-12 text-emerald-600" />
                  </div>
                  <h2 className="text-lg font-extrabold uppercase tracking-wider text-neutral-900 mb-2">
                    Logged Out
                  </h2>
                  <p className="text-neutral-500 text-xs mb-5">
                    You have been signed out safely. Redirecting...
                  </p>
                  <div className="flex justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-black" />
                  </div>
                </div>
              ) : logoutStatus === "error" ? (
                <div className="text-center">
                  <div className="mb-4 flex justify-center">
                    <AlertTriangle className="w-12 h-12 text-red-600" />
                  </div>
                  <h2 className="text-lg font-extrabold uppercase tracking-wider text-neutral-900 mb-2">
                    Logout Error
                  </h2>
                  <p className="text-neutral-500 text-xs mb-6">
                    Something went wrong while signing out. Please try again.
                  </p>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={cancelLogout}
                      className="flex-1 px-4 py-2.5 border border-neutral-300 rounded-lg text-neutral-700 text-xs font-bold uppercase tracking-wider hover:border-black transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={performLogout}
                      className="flex-1 px-4 py-2.5 bg-black text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-neutral-800 transition-colors"
                    >
                      Try Again
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="mb-5 flex justify-center">
                    <div className="p-3.5 bg-red-50 border border-red-200 rounded-full">
                      <LogOut className="w-6 h-6 text-red-600" />
                    </div>
                  </div>
                  <h2 className="text-lg font-extrabold uppercase tracking-wider text-neutral-900 mb-2 text-center">
                    Confirm Log Out
                  </h2>
                  <p className="text-neutral-500 text-xs mb-6 text-center leading-relaxed">
                    Are you sure you want to log out? You will need to sign in again to manage orders or account details.
                  </p>

                  <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-3.5 mb-6">
                    <p className="text-xs text-neutral-700">
                      <span className="font-bold">Note:</span> Items in your bag and wishlist remain saved for your next visit.
                    </p>
                  </div>

                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={cancelLogout}
                      disabled={isLoggingOut}
                      className="flex-1 px-4 py-2.5 border border-neutral-300 rounded-lg text-neutral-700 text-xs font-bold uppercase tracking-wider hover:border-black disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={performLogout}
                      disabled={isLoggingOut}
                      className="flex-1 px-4 py-2.5 bg-red-600 text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-red-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                    >
                      {isLoggingOut ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Logging out...</span>
                        </>
                      ) : (
                        <>
                          <LogOut className="w-4 h-4" />
                          <span>Log Out</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- Reusable Monochrome UI Helpers ---------- */

function EmptyState({ icon: Icon, title, description, actionLabel, onAction }) {
  return (
    <div className="text-center py-12 px-4 bg-neutral-50/70 rounded-xl border border-neutral-200">
      <div className="w-12 h-12 rounded-full bg-black text-white flex items-center justify-center mx-auto mb-3.5">
        <Icon className="w-5 h-5" />
      </div>
      <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900 mb-1.5">{title}</h3>
      <p className="text-xs text-neutral-500 mb-5 max-w-xs mx-auto leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-neutral-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
        >
          <span>{actionLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

function ProfilePageSkeleton() {
  return (
    <div className="min-h-screen bg-[#f2f2ef] pt-8 pb-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="bg-neutral-50/80 border border-neutral-200 rounded-2xl px-5 py-5 sm:px-7 sm:py-6 mb-6 md:mb-8 space-y-3 animate-pulse">
          <div className="h-3 w-44 bg-neutral-200 rounded" />
          <div className="h-8 w-56 bg-neutral-200 rounded" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 lg:gap-8 animate-pulse">
          <div className="hidden md:block bg-white border border-neutral-200 rounded-xl p-6 space-y-4 h-fit">
            <div className="w-24 h-24 rounded-full bg-neutral-200 mx-auto" />
            <div className="h-4 w-32 bg-neutral-200 rounded mx-auto" />
            <div className="h-3 w-40 bg-neutral-100 rounded mx-auto" />
            <div className="space-y-2 pt-4">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-9 bg-neutral-100 rounded-lg" />
              ))}
            </div>
          </div>
          <div className="md:col-span-3 bg-white border border-neutral-200 rounded-xl p-6">
            <ProfileFieldsSkeleton />
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfileFieldsSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="flex justify-between items-center pb-4 border-b border-neutral-100">
        <div className="h-5 w-44 bg-neutral-200 rounded" />
        <div className="h-9 w-28 bg-neutral-200 rounded-lg" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="space-y-2">
            <div className="h-3 w-24 bg-neutral-200 rounded" />
            <div className="h-10 bg-neutral-100 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}
