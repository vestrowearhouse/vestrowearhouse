"use client";

import { useEffect } from "react";

export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js?v=4", { updateViaCache: "none" })
        .then((reg) => {
          reg.update().catch(() => {});
        })
        .catch((err) => {
          console.warn("[SW] Registration failed:", err);
        });
    }

    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      window.__vestroDeferredPrompt = e;
      window.dispatchEvent(new Event("vestro-pwa-installable"));
    };

    const handleAppInstalled = () => {
      window.__vestroDeferredPrompt = null;
      window.dispatchEvent(new Event("vestro-pwa-installed"));
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  return null;
}
