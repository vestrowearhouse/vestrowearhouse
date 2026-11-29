'use client';

import { useState, useEffect, useCallback } from 'react';
import { Shield, LogOut, AlertTriangle, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';

const SESSION_DURATION_SECONDS = 10 * 60;

export default function SessionTimer() {
  const router = useRouter();
  const [timeLeft, setTimeLeft] = useState(SESSION_DURATION_SECONDS);
  const [isWarning, setIsWarning] = useState(false);
  const [isCritical, setIsCritical] = useState(false);
  const [showAlert, setShowAlert] = useState(false);
  const [extending, setExtending] = useState(false);
  const [extendError, setExtendError] = useState('');

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleLogout = useCallback(async () => {
    try {
      await fetch('/api/auth/admin-logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch (error) {
      console.error('Logout failed:', error);
    } finally {
      sessionStorage.clear();
      router.push('/admin-login?expired=true');
    }
  }, [router]);

  const handleExtendSession = async () => {
    if (extending) return;
    setExtending(true);
    setExtendError('');
    try {
      const res = await fetch('/api/auth/admin-extend', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        if (res.status === 401) {
          sessionStorage.clear();
          router.push('/admin-login?expired=true');
          return;
        }
        setExtendError(data.error || 'Could not extend session');
        return;
      }

      const now = Date.now();
      sessionStorage.setItem('sessionStart', String(now));
      setTimeLeft(SESSION_DURATION_SECONDS);
      setIsWarning(false);
      setIsCritical(false);
      setShowAlert(false);
    } catch {
      setExtendError('Network error while extending session');
    } finally {
      setExtending(false);
    }
  };

  // Main timer countdown synced with sessionStorage sessionStart
  useEffect(() => {
    if (!sessionStorage.getItem('sessionStart')) {
      sessionStorage.setItem('sessionStart', String(Date.now()));
    }

    const tick = () => {
      const sessionStart = parseInt(sessionStorage.getItem('sessionStart') || String(Date.now()), 10);
      const elapsed = Math.floor((Date.now() - sessionStart) / 1000);
      const remaining = Math.max(0, SESSION_DURATION_SECONDS - elapsed);

      setTimeLeft(remaining);
      setIsWarning(remaining <= 180);
      setIsCritical(remaining <= 60);

      if (remaining <= 180 && remaining > 0) {
        setShowAlert(true);
      }

      if (remaining === 0) {
        handleLogout();
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [handleLogout]);

  return (
    <>
      <div
        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-colors duration-300 ${
          isCritical
            ? 'bg-rose-50 border-rose-300 text-rose-800'
            : isWarning
            ? 'bg-amber-50 border-amber-300 text-amber-900'
            : 'bg-neutral-50 border-neutral-200 text-neutral-800'
        }`}
      >
        <Shield
          className={`w-4 h-4 shrink-0 ${
            isCritical ? 'text-rose-600 animate-pulse' : isWarning ? 'text-amber-600' : 'text-emerald-600'
          }`}
        />

        <span className="text-xs font-bold whitespace-nowrap tabular-nums">
          Session: {formatTime(timeLeft)}
        </span>

        {isWarning && (
          <button
            type="button"
            onClick={handleExtendSession}
            disabled={extending}
            className="ml-1 px-2.5 py-1 bg-black hover:bg-neutral-800 text-white text-[11px] font-bold rounded-md transition-colors disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-1"
            title="Validate with server and extend session by 10 minutes"
          >
            <RefreshCw className={`w-3 h-3 ${extending ? 'animate-spin' : ''}`} />
            {extending ? 'Extending...' : 'Extend Session'}
          </button>
        )}

        {isCritical && (
          <button
            type="button"
            onClick={handleLogout}
            className="p-1 hover:bg-rose-200/70 rounded transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
            title="Logout now"
          >
            <LogOut className="w-3.5 h-3.5 text-rose-700" />
          </button>
        )}
      </div>

      {/* 2-Minute Expiry Warning Toast */}
      {showAlert && (
        <div className="fixed bottom-4 right-4 bg-white border-2 border-amber-300 rounded-2xl shadow-xl p-4 max-w-sm z-50">
          <div className="flex gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-sm font-black text-black">Session Expiring Soon</h3>
              <p className="text-xs text-neutral-700 mt-1">
                Your admin session expires in <strong className="tabular-nums">{formatTime(timeLeft)}</strong>. Extend your session or save your work.
              </p>
              {extendError && (
                <p className="text-[11px] font-semibold text-rose-600 mt-1">{extendError}</p>
              )}
              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={handleExtendSession}
                  disabled={extending}
                  className="px-3.5 py-1.5 bg-black hover:bg-neutral-800 text-white text-xs font-bold rounded-lg transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${extending ? 'animate-spin' : ''}`} />
                  {extending ? 'Validating...' : 'Extend session'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAlert(false)}
                  className="px-2.5 py-1.5 text-xs font-semibold text-neutral-600 hover:text-black rounded-lg hover:bg-neutral-100"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
