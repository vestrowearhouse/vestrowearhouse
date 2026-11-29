import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'vestrowearhouse-68326';
const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || 'vestrowearhouse-68326.firebaseapp.com';
const expectedAuthDomain = projectId ? `${projectId}.firebaseapp.com` : undefined;

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'AIzaSyC0OJySQ5N5Ix0znxsJgkwTGej5h2x43Ak',
  authDomain: authDomain || expectedAuthDomain,
  projectId,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || 'vestrowearhouse-68326.firebasestorage.app',
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '135187867181',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '1:135187867181:web:89eedac99ea5e3ae7bbaa4',
};

const measurementId = process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || 'G-K244M8BE7Y';
if (measurementId) {
  firebaseConfig.measurementId = measurementId;
}

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId &&
  firebaseConfig.appId
);

export const app = isFirebaseConfigured
  ? getApps().length === 0
    ? initializeApp(firebaseConfig)
    : getApps()[0]
  : null;

export const auth = app ? getAuth(app) : null;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export let analytics = null;
if (typeof window !== 'undefined' && app) {
  import('firebase/analytics')
    .then(async ({ getAnalytics, isSupported }) => {
      if (await isSupported()) {
        analytics = getAnalytics(app);
      }
    })
    .catch(() => {});
}
