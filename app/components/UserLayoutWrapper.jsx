"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import Navbar from "./Navbar";
import { CategoryProvider } from "../context/CategoryContext";
import { WishlistProvider } from "../context/WishlistContext";
import { CartProvider } from "../context/CartContext";
import dynamic from "next/dynamic";

// Lazy-load Footer — it's below the fold and not needed for first paint
const Footer = dynamic(() => import("./Footer"), { ssr: true });

export default function UserLayoutWrapper({ children, footerSettings = null, initialCategories = null }) {
  const pathname = usePathname();

  // Capture ?ref=CODE from any storefront or signup URL so referred users keep attribution
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const rawRef = params.get("ref");
      if (!rawRef) return;
      const cleanRef = rawRef.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 24);
      if (!cleanRef) return;
      localStorage.setItem("vestro_referral_code", cleanRef);
      document.cookie = `vestro_ref=${encodeURIComponent(cleanRef)}; path=/; max-age=2592000; SameSite=Lax`;
    } catch (_) {}
  }, [pathname]);
  
  // Check if we're on an admin route
  const isSpecialRoute = pathname?.startsWith("/admin") || pathname?.startsWith("/admin-login");

  return (
    <>
      {isSpecialRoute ? (
        children
      ) : (
        <CategoryProvider>
          <WishlistProvider>
            <CartProvider>
              <Navbar initialCategories={initialCategories} siteSettings={footerSettings} />
              {children}
              <Footer settings={footerSettings} />
            </CartProvider>
          </WishlistProvider>
        </CategoryProvider>
      )}
    </>
  );
}

