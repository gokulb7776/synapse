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
    if (isDevBypass) {
      return {
        uid: 'dev-user-bypass',
        email: 'dev@synapse.local',
        displayName: 'Dev User',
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

  const logout = useCallback(async () => {
    if (isDevBypass) {
      setUser(null);
      return;
    }
    await firebaseLogout();
  }, [isDevBypass]);

  const value = {
    user,
    loading,
    error,
    login,
    signup,
    googleLogin,
    logout,
    clearError: () => setError(null),
  };

  useEffect(() => {
    if (user) {
      localStorage.setItem('synapse_auth_active', 'true');
    } else {
      localStorage.removeItem('synapse_auth_active');
    }
  }, [user]);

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
