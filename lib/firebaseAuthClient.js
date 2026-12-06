import { signInWithPopup, signInWithRedirect, getRedirectResult } from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured } from '@/lib/firebase';

function getStoredReferralCode() {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('ref');
    if (fromQuery) return fromQuery.trim().toUpperCase();
    const fromStorage = localStorage.getItem('vestro_referral_code');
    if (fromStorage) return fromStorage.trim().toUpperCase();
    const match = document.cookie.match(/(?:^|;\s*)vestro_ref=([^;]+)/);
    if (match?.[1]) return decodeURIComponent(match[1]).trim().toUpperCase();
  } catch (_) {}
  return '';
}

/**
 * Exchange a Firebase User's ID token with our backend to mint the HTTP-only session cookie.
 */
export async function exchangeFirebaseUserSession(firebaseUser) {
  const idToken = await firebaseUser.getIdToken();
  const referralCode = getStoredReferralCode();

  const res = await fetch('/api/auth/google-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      idToken,
      uid: firebaseUser.uid,
      email: firebaseUser.email,
      name: firebaseUser.displayName,
      photoURL: firebaseUser.photoURL,
      ...(referralCode ? { referralCode } : {}),
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Google login failed');
  }
  if (!data.user) {
    throw new Error('User data not received');
  }
  try {
    localStorage.removeItem('vestro_referral_code');
  } catch (_) {}
  return data.user;
}

/**
 * Translate Firebase Auth errors into clear user-facing Bengali messages.
 */
export function getFirebaseAuthErrorMessage(err, fallback = 'গুগল লগইনে সমস্যা হয়েছে। আবার চেষ্টা করুন।') {
  if (!err) return fallback;
  if (err.code === 'auth/unauthorized-domain') {
    return 'Firebase-এ এই ডোমেইনটি অনুমোদিত নয়। Firebase Console → Authentication → Settings → Authorized domains-এ আপনার ডোমেইন যুক্ত করুন।';
  }
  if (err.code === 'auth/operation-not-allowed') {
    return 'Firebase Console → Authentication → Sign-in method-এ Google চালু করুন।';
  }
  return err.message || fallback;
}

/**
 * Trigger Google sign-in via Firebase popup, falling back to redirect if popups are blocked.
 * Returns `{ cancelled: true }` if user closed the popup, or `{ redirected: true }` if redirecting.
 */
export async function signInWithFirebaseGoogle() {
  if (!isFirebaseConfigured || !auth) {
    throw new Error('গুগল লগইন বর্তমানে কনফিগার করা নেই। অনুগ্রহ করে ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন।');
  }

  try {
    const result = await signInWithPopup(auth, googleProvider);
    if (!result?.user) {
      throw new Error('গুগল অ্যাকাউন্ট পাওয়া যায়নি।');
    }
    const user = await exchangeFirebaseUserSession(result.user);
    return { user };
  } catch (err) {
    if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') {
      return { cancelled: true };
    }
    if (err.code === 'auth/popup-blocked') {
      await signInWithRedirect(auth, googleProvider);
      return { redirected: true };
    }
    throw err;
  }
}

/**
 * Complete any pending Firebase redirect sign-in on page mount.
 */
export async function completeFirebaseGoogleRedirect() {
  if (!isFirebaseConfigured || !auth) return null;
  const result = await getRedirectResult(auth);
  if (!result?.user) return null;
  return exchangeFirebaseUserSession(result.user);
}
