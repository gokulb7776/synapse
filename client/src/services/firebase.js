/**
 * Firebase client SDK initialization.
 */
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  connectAuthEmulator,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Connect to Firebase Auth Emulator when enabled for local testing (never in production)
if (!import.meta.env.PROD && import.meta.env.VITE_USE_AUTH_EMULATOR === 'true') {
  const emulatorHost = import.meta.env.VITE_AUTH_EMULATOR_HOST || 'http://localhost:9099';
  connectAuthEmulator(auth, emulatorHost, { disableWarnings: true });
}

const googleProvider = new GoogleAuthProvider();

export async function loginWithEmail(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

export async function signupWithEmail(email, password) {
  return createUserWithEmailAndPassword(auth, email, password);
}

export async function loginWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function logout() {
  return signOut(auth);
}

/**
 * Get the current user's ID token for API calls.
 * @param {boolean} [forceRefresh=false] - Force Firebase token refresh
 */
export async function getIdToken(forceRefresh = false) {
  if (import.meta.env.DEV && import.meta.env.VITE_AUTH_BYPASS === 'true') {
    const isDemo =
      (typeof window !== 'undefined' && localStorage.getItem('synapse_demo_active') === 'true') ||
      import.meta.env.VITE_DEV_BYPASS_UID === 'demo-user-synapse';
    return isDemo ? 'dev-demo-token' : 'dev-bypass-token';
  }
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken(forceRefresh);
}

export { onAuthStateChanged };
