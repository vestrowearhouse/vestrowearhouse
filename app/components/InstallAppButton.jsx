"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Smartphone, Download, CheckCircle2, Share, MoreVertical, X } from "lucide-react";

export default function InstallAppButton({ variant = "card", className = "", onOpenGuide }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (typeof window === "undefined") return;

    const standalone =
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      window.navigator?.standalone === true;
    setIsInstalled(Boolean(standalone));

    const ua = window.navigator?.userAgent || "";
    setIsIOS(/iPad|iPhone|iPod/.test(ua) && !window.MSStream);

    if (window.__vestroDeferredPrompt) {
      setDeferredPrompt(window.__vestroDeferredPrompt);
    }

    const onInstallable = () => {
      setDeferredPrompt(window.__vestroDeferredPrompt || null);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
      setIsInstalled(true);
      setShowGuideModal(false);
    };

    window.addEventListener("vestro-pwa-installable", onInstallable);
    window.addEventListener("vestro-pwa-installed", onInstalled);

    return () => {
      window.removeEventListener("vestro-pwa-installable", onInstallable);
      window.removeEventListener("vestro-pwa-installed", onInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    const promptEvent = deferredPrompt || (typeof window !== "undefined" ? window.__vestroDeferredPrompt : null);

    if (promptEvent && typeof promptEvent.prompt === "function") {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice?.outcome === "accepted") {
          window.__vestroDeferredPrompt = null;
          setDeferredPrompt(null);
          setIsInstalled(true);
          return;
        }
      } catch (_) {}
    }

    if (typeof onOpenGuide === "function") onOpenGuide();
    setShowGuideModal(true);
  };

  const guideModal =
    mounted && showGuideModal
      ? createPortal(
          <div
            className="fixed inset-0 z-[99999] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowGuideModal(false)}
          >
            <div
              className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-neutral-200 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between bg-neutral-50">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-black text-white flex items-center justify-center">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold uppercase tracking-wider text-neutral-900">
                      Install Vestro App
                    </h3>
                    <p className="text-[11px] text-neutral-500">
                      Add Vestro Wear House to your Home Screen
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  aria-label="Close install instructions"
                  className="p-1.5 text-neutral-400 hover:text-black rounded-full hover:bg-neutral-200 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs text-neutral-700 leading-relaxed">
                {isIOS ? (
                  <ol className="space-y-3">
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-black text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        1
                      </span>
                      <span>
                        Safari ব্রাউজারের নিচে বা উপরে থাকা{" "}
                        <strong className="inline-flex items-center gap-1 text-black">
                          Share <Share className="w-3.5 h-3.5" />
                        </strong>{" "}
                        আইকনে ট্যাপ করুন।
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-black text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        2
                      </span>
                      <span>
                        নিচে স্ক্রল করে <strong className="text-black">&ldquo;Add to Home Screen&rdquo;</strong> অপশনে ট্যাপ করুন।
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-black text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        3
                      </span>
                      <span>
                        উপরে ডানদিকে <strong className="text-black">&ldquo;Add&rdquo;</strong> চাপলেই আপনার ফোনের হোম স্ক্রিনে অ্যাপ আইকন চলে আসবে।
                      </span>
                    </li>
                  </ol>
                ) : (
                  <ol className="space-y-3">
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-black text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        1
                      </span>
                      <span>
                        ব্রাউজারের উপরে ডানদিকে থাকা{" "}
                        <strong className="inline-flex items-center gap-0.5 text-black">
                          মেনু <MoreVertical className="w-3.5 h-3.5" />
                        </strong>{" "}
                        আইকনে ট্যাপ করুন।
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-black text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        2
                      </span>
                      <span>
                        <strong className="text-black">&ldquo;Install App&rdquo;</strong> অথবা{" "}
                        <strong className="text-black">&ldquo;Add to Home screen&rdquo;</strong> অপশন বেছে নিন।
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-black text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        3
                      </span>
                      <span>
                        <strong className="text-black">&ldquo;Install / Add&rdquo;</strong> কনফার্ম করলেই ফোনের হোম স্ক্রিনে সরাসরি অ্যাপ হিসেবে যোগ হয়ে যাবে।
                      </span>
                    </li>
                  </ol>
                )}

                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="w-full py-2.5 bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors cursor-pointer"
                >
                  বুঝেছি (Got It)
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  if (variant === "compact") {
    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          disabled={isInstalled}
          className={`w-full flex items-center justify-between py-2.5 px-3 rounded-lg border text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
            isInstalled
              ? "bg-emerald-50 border-emerald-200 text-emerald-700 cursor-default"
              : "bg-black hover:bg-neutral-800 border-black text-white"
          } ${className}`}
        >
          <span className="flex items-center gap-2">
            {isInstalled ? <CheckCircle2 className="w-4 h-4" /> : <Download className="w-4 h-4" />}
            <span>{isInstalled ? "App Installed" : "Install Vestro App"}</span>
          </span>
          {!isInstalled && <span className="text-[10px] text-neutral-300 font-semibold">PWA</span>}
        </button>
        {guideModal}
      </>
    );
  }

  return (
    <>
      <div className={`mt-4 rounded-xl border border-neutral-200 bg-neutral-50/90 p-3.5 ${className}`}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-black text-white flex items-center justify-center shrink-0 shadow-xs">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold uppercase tracking-wider text-neutral-900">
                Vestro Mobile App
              </p>
              <p className="text-[11px] text-neutral-500 leading-snug">
                ফোনের হোম স্ক্রিনে অ্যাপ হিসেবে অ্যাড করুন
              </p>
            </div>
          </div>

          {isInstalled ? (
            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold uppercase tracking-wider shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Installed</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={handleInstallClick}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-black hover:bg-neutral-800 text-white text-[11px] font-bold uppercase tracking-wider transition-colors shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Install App</span>
            </button>
          )}
        </div>
      </div>
      {guideModal}
    </>
  );
}
