/**
 * Auth context and hook.
 * Provides authentication state and methods throughout the app.
 */
import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  auth,
  loginWithEmail,
  signupWithEmail,
  loginWithGoogle,
  logout as firebaseLogout,
  onAuthStateChanged,
} from '../services/firebase.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // Dev-only bypass: active strictly when Vite DEV mode is true and VITE_AUTH_BYPASS === 'true'
  const isDevBypass = import.meta.env.DEV && import.meta.env.VITE_AUTH_BYPASS === 'true';

  const [user, setUser] = useState(() => {
    if (typeof window !== 'undefined' && localStorage.getItem('synapse_demo_active') === 'true') {
      return {
        uid: 'demo-user-synapse',
        email: 'demo@synapse.local',
        displayName: 'Demo User',
        isDemo: true,
        getIdToken: async () => 'dev-demo-token',
      };
    }
    if (isDevBypass) {
      const isDemo = import.meta.env.VITE_DEV_BYPASS_UID === 'demo-user-synapse' || (typeof window !== 'undefined' && localStorage.getItem('synapse_demo_active') === 'true');
      return {
        uid: import.meta.env.VITE_DEV_BYPASS_UID || 'dev-user-bypass',
        email: import.meta.env.VITE_DEV_BYPASS_EMAIL || 'dev@synapse.local',
        displayName: isDemo ? 'Demo User' : 'Dev User',
        isDemo,
        getIdToken: async () => 'dev-demo-token',
      };
    }
    return null;
  });
  const [loading, setLoading] = useState(() => !isDevBypass);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isDevBypass) {
      return;
    }
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        if (firebaseUser.uid === 'demo-user-synapse' || (typeof window !== 'undefined' && localStorage.getItem('synapse_demo_active') === 'true')) {
          firebaseUser.isDemo = true;
        }
      }
      setUser(firebaseUser);
      setLoading(false);
    });
    return unsub;
  }, [isDevBypass]);

  const login = useCallback(async (email, password) => {
    setError(null);
    try {
      await loginWithEmail(email, password);
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }, []);

  const signup = useCallback(async (email, password) => {
    setError(null);
    try {
      await signupWithEmail(email, password);
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }, []);

  const googleLogin = useCallback(async () => {
    setError(null);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }, []);


  const loginWithDemo = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:3001'}/auth/demo`, {
        method: 'POST',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to start demo session');
      }
      const data = await res.json();
      if (isDevBypass || data.token === 'dev-demo-token') {
        const demoUser = {
          uid: data.uid || 'demo-user-synapse',
          email: data.email || 'demo@synapse.local',
          displayName: 'Demo User',
          isDemo: true,
          getIdToken: async () => 'dev-demo-token',
        };
        setUser(demoUser);
        localStorage.setItem('synapse_demo_active', 'true');
        localStorage.setItem('synapse_auth_active', 'true');
        return demoUser;
      }
      const { signInWithCustomToken } = await import('firebase/auth');
      const cred = await signInWithCustomToken(auth, data.token);
      cred.user.isDemo = true;
      localStorage.setItem('synapse_demo_active', 'true');
      localStorage.setItem('synapse_auth_active', 'true');
      setUser(cred.user);
      return cred.user;
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }, [isDevBypass]);

  const logout = useCallback(async () => {
    if (isDevBypass) {
      setUser(null);
      return;
    }
    await firebaseLogout();
    try {
      localStorage.removeItem('synapse_demo_active');
      localStorage.removeItem('synapse_auth_active');
    } catch {}
  }, [isDevBypass]);

  const value = {
    user,
    loading,
    error,
    login,
    signup,
    googleLogin,
    logout,
    loginWithDemo,
    clearError: () => setError(null),
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
