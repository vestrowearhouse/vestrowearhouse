import * as admin from 'firebase-admin';
import jwt from 'jsonwebtoken';

let adminAuthInstance = null;
let isFirebaseAdminConfigured = false;

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts = null;
let cachedCertsExpiresAt = 0;

function getExpectedProjectId() {
  return (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    'vestrowearhouse-68326'
  ).trim();
}

/**
 * Fetch and cache Google's official Firebase Auth public X509 certificates.
 * Used when full Service Account JSON is not set in env, providing real RS256 signature verification.
 */
async function getGooglePublicCerts(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cachedCertsExpiresAt) {
    return cachedCerts;
  }

  const res = await fetch(GOOGLE_CERTS_URL, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Failed to fetch Google public certificates (${res.status})`);
  }

  const certs = await res.json();
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) * 1000 : 3600 * 1000;

  cachedCerts = certs;
  cachedCertsExpiresAt = now + Math.max(maxAgeMs, 60_000);
  return certs;
}

/**
 * Cryptographically verify a Firebase ID Token against Google's RS256 public certs.
 */
async function verifyIdTokenWithGoogleCerts(idToken) {
  const projectId = getExpectedProjectId();
  const decodedComplete = jwt.decode(idToken, { complete: true });
  if (!decodedComplete || !decodedComplete.header || !decodedComplete.header.kid) {
    throw new Error('Malformed Firebase ID token header');
  }

  const { kid, alg } = decodedComplete.header;
  if (alg !== 'RS256') {
    throw new Error(`Unsupported token algorithm: ${alg}`);
  }

  let certs = await getGooglePublicCerts(false);
  let pem = certs[kid];
  if (!pem) {
    certs = await getGooglePublicCerts(true);
    pem = certs[kid];
  }
  if (!pem) {
    throw new Error('Matching Google public signing certificate not found');
  }

  const payload = jwt.verify(idToken, pem, {
    algorithms: ['RS256'],
    audience: projectId,
    issuer: `https://securetoken.google.com/${projectId}`,
  });

  if (!payload || typeof payload !== 'object' || !payload.sub) {
    throw new Error('Firebase token missing subject claim');
  }

  return payload;
}

function getAdminAuth() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  
  // Check if Firebase Admin credentials are configured
  if (!projectId || !clientEmail) {
    return null;
  }

  let privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (privateKey) {
    privateKey = privateKey.replace(/^"|"$/g, '').replace(/\\n/g, '\n');
  }

  if (!privateKey) {
    return null;
  }

  if (!adminAuthInstance) {
    try {
      if (!admin.apps.length) {
        admin.initializeApp({
          credential: admin.credential.cert({
            projectId,
            clientEmail,
            privateKey,
          }),
        });
        console.log('[Firebase] Admin SDK initialized successfully');
      }
      adminAuthInstance = admin.auth();
      isFirebaseAdminConfigured = true;
    } catch (error) {
      console.error('[Firebase] Failed to initialize Admin SDK:', error.message);
      adminAuthInstance = null;
      isFirebaseAdminConfigured = false;
      return null;
    }
  }

  return adminAuthInstance;
}

export const adminAuth = {
  verifyIdToken(...args) {
    const auth = getAdminAuth();
    if (!auth) {
      throw new Error('Firebase Admin not configured - cannot verify token with service account');
    }
    return auth.verifyIdToken(...args);
  },
};

/**
 * Verify Firebase ID token.
 * Uses Firebase Admin SDK when Service Account env vars are configured,
 * and otherwise verifies RS256 signature & claims against Google's official public X509 certificates.
 */
export async function verifyFirebaseToken(idToken) {
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Invalid token: must be a non-empty string');
  }

  try {
    const auth = getAdminAuth();

    if (auth) {
      const decodedToken = await auth.verifyIdToken(idToken);
      return decodedToken;
    }

    return await verifyIdTokenWithGoogleCerts(idToken);
  } catch (error) {
    console.error('[Firebase] Token verification error:', error.message);
    throw new Error(`Firebase token error: ${error.message}`);
  }
}

export { isFirebaseAdminConfigured };
export default null;
