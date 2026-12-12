import { useState, useEffect, lazy, Suspense } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BRAND } from '../brand.js';
import { API_URL } from '../config/apiBase.js';
import { LogoMark } from '../components/brand/Logo.jsx';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import './landing.css';

const InteractiveHeroBackground = lazy(() => import('../components/landing/InteractiveHeroBackground.jsx'));

/**
 * Lightweight hook to detect authenticated user session on the landing page
 * without importing the heavy (~170 kB) Firebase Auth Web SDK bundle.
 *
 * NOTE ON INTERNAL FIREBASE IMPLEMENTATION DETAIL:
 * This check inspects Firebase Web SDK's internal IndexedDB database ('firebaseLocalStorageDb')
 * and object store ('firebaseLocalStorage'), where Firebase persists the active user token.
 * Because this relies on an internal Firebase storage convention, all IndexedDB access is
 * defensively wrapped in nested try/catch blocks with error event handlers.
 * If IndexedDB is blocked, unsupported, throws an access error (e.g. in strict private browsing),
 * or if Firebase changes its internal database schema in a future version, it gracefully falls
 * back to the signed-out state.
 */
function useIsSignedIn() {
  const [signedIn, setSignedIn] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (import.meta.env.DEV && import.meta.env.VITE_AUTH_BYPASS === 'true') {
      return true;
    }
    try {
      return localStorage.getItem('synapse_auth_active') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (import.meta.env.DEV && import.meta.env.VITE_AUTH_BYPASS === 'true') {
      setSignedIn(true);
      return;
    }

    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      setSignedIn(false);
      return;
    }

    try {
      const req = window.indexedDB.open('firebaseLocalStorageDb');

      req.onerror = () => {
        // Fall back cleanly to signed-out state
        setSignedIn(false);
      };

      req.onblocked = () => {
        setSignedIn(false);
      };

      req.onsuccess = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains('firebaseLocalStorage')) {
            setSignedIn(false);
            db.close();
            return;
          }

          const tx = db.transaction('firebaseLocalStorage', 'readonly');
          const store = tx.objectStore('firebaseLocalStorage');
          const getAll = store.getAll();

          getAll.onsuccess = () => {
            try {
              const items = getAll.result || [];
              const hasUser = items.some(item => item && item.value && item.value.uid);
              if (hasUser) {
                setSignedIn(true);
                try {
                  localStorage.setItem('synapse_auth_active', 'true');
                } catch {}
              } else {
                setSignedIn(false);
                try {
                  localStorage.removeItem('synapse_auth_active');
                } catch {}
              }
            } catch {
              setSignedIn(false);
            } finally {
              db.close();
            }
          };

          getAll.onerror = () => {
            setSignedIn(false);
            db.close();
          };
        } catch {
          setSignedIn(false);
        }
      };
    } catch {
      // Defensive fallback to signed-out state on any unexpected error
      setSignedIn(false);
    }
  }, []);

  return signedIn;
}

export default function LandingPage() {
  const isSignedIn = useIsSignedIn();
  const githubUrl = import.meta.env.VITE_GITHUB_URL;

  const navigate = useNavigate();
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoWaking, setDemoWaking] = useState(false);
  const [demoError, setDemoError] = useState(null);

  const handleExploreDemo = async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setDemoError('You appear to be offline. Reconnect and try again.');
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort('timeout'), 15000);
    const wakingId = setTimeout(() => setDemoWaking(true), 3000);

    try {
      setDemoLoading(true);
      setDemoWaking(false);
      setDemoError(null);
      const res = await fetch(`${API_URL}/auth/demo`, {
        method: 'POST',
        signal: controller.signal,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (res.status === 503) {
          throw new Error('Server or database is waking up. Please try again in a moment.');
        }
        throw new Error(body.error || 'Failed to initialize demo');
      }
      const data = await res.json();
      try {
        localStorage.setItem('synapse_demo_active', 'true');
        localStorage.setItem('synapse_auth_active', 'true');
      } catch {}

      if (data.token === 'dev-demo-token' || (import.meta.env.DEV && import.meta.env.VITE_AUTH_BYPASS === 'true')) {
        navigate('/app/graph');
        return;
      }
      const { signInWithCustomToken } = await import('firebase/auth');
      const { auth } = await import('../services/firebase.js');
      await signInWithCustomToken(auth, data.token);
      navigate('/app/graph');
    } catch (err) {
      console.error('Failed to explore demo:', err);
      if (err.name === 'AbortError') {
        setDemoError('The API server is waking up or timed out. Please retry.');
      } else {
        setDemoError(err.message || 'Failed to start demo');
      }
    } finally {
      clearTimeout(timeoutId);
      clearTimeout(wakingId);
      setDemoLoading(false);
      setDemoWaking(false);
    }
  };

  useDocumentHead({ title: BRAND.documentTitle, noindex: false });

  return (
    <div className="landing-wrapper">
      {/* ─── 1. Ambient Grain Layer ─────────────────────────────────── */}
      <div className="grain" aria-hidden="true" />

      {/* ─── 2. Continuous Interactive WebGL2 Background (Lazy-loaded) ─── */}
      <Suspense
        fallback={
          <div className="hero-interactive-container" aria-hidden="true">
            <img
              src="/bg/poster.jpg"
              alt=""
              fetchpriority="high"
              decoding="async"
              className="hero-poster-img hero-poster-img--static"
            />
          </div>
        }
      >
        <InteractiveHeroBackground />
      </Suspense>

      {/* ─── 3. Page Content Grid ───────────────────────────────────── */}
      <div className="page">
        {/* ─── Header: Logo Left, Right-Aligned Actions ─────────────── */}
        <header className="header">
          <Link
            to="/"
            className="logo appear appear--scale"
            style={{ '--d': '0.08s' }}
            aria-label={BRAND.name}
          >
            <LogoMark size={22} />
            <span>{BRAND.name}{BRAND.suffix ? <span className="logo-suffix">{BRAND.suffix}</span> : null}</span>
          </Link>

          <div className="header-actions">
            {githubUrl && (
              <a
                href={githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="header-github-link appear appear--soft"
                style={{ '--d': '0.12s' }}
                aria-label="View on GitHub"
                title="View on GitHub"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
                </svg>
              </a>
            )}
            {isSignedIn ? (
              <Link
                to="/app"
                className="btn btn-primary header-cta appear appear--soft"
                style={{ '--d': '0.24s' }}
              >
                {BRAND.landing.cta.headerSignedIn}
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="btn-ghost-nav appear appear--soft"
                  style={{ '--d': '0.16s' }}
                >
                  {BRAND.landing.cta.headerLogin}
                </Link>
                <Link
                  to="/signup"
                  className="btn btn-primary header-cta appear appear--soft"
                  style={{ '--d': '0.24s' }}
                >
                  {BRAND.landing.cta.headerGetStarted}
                </Link>
              </>
            )}
          </div>
        </header>

        {/* ─── Hero ─────────────────────────────────────────────────── */}
        <main className="hero" id="top">
          <div className="hero-copy">
            <div className="badge appear appear--soft" style={{ '--d': '0.28s' }}>
              <svg className="badge-star" viewBox="0 0 24 24">
                <path d="M12 2.6c.55 0 .88 2.1 1.08 4.7.62 4.7 1.52 5.6 6.22 6.22 2.6.2 4.7.53 4.7 1.08s-2.1.88-4.7 1.08c-4.7.62-5.6 1.52-6.22 6.22-.2 2.6-.53 4.7-1.08 4.7s-.88-2.1-1.08-4.7c-.62-4.7-1.52-5.6-6.22-6.22-2.6-.2-4.7-.53-4.7-1.08s2.1-.88 4.7-1.08c4.7-.62 5.6-1.52 6.22-6.22C11.12 3.15 11.45 2.6 12 2.6Z" />
              </svg>
              <span>{BRAND.landing.badge}</span>
            </div>

            <h1 className="hero-h1">
              <span className="headline-line">
                <span className="appear appear--mask" style={{ '--d': '0.42s', display: 'inline-block' }}>
                  {BRAND.landing.headline.line1Prefix}<em>{BRAND.landing.headline.line1Italic}</em>{BRAND.landing.headline.line1Suffix}
                </span>
              </span>
              <span className="headline-line">
                <span className="appear appear--mask" style={{ '--d': '0.62s', display: 'inline-block' }}>
                  {BRAND.landing.headline.line2}
                </span>
              </span>
            </h1>

            <p className="lede appear appear--soft" style={{ '--d': '0.82s', animationDuration: '1.25s' }}>
              {BRAND.landing.lede}
            </p>

            <div className="hero-actions">
              <Link
                to={isSignedIn ? '/app' : '/signup'}
                className="btn btn-primary hero-cta appear appear--soft"
                style={{ '--d': '0.96s' }}
              >
                {isSignedIn ? BRAND.landing.cta.primarySignedIn : BRAND.landing.cta.primarySignedOut}
              </Link>
              <button
                type="button"
                onClick={handleExploreDemo}
                disabled={demoLoading}
                className="btn btn-secondary appear appear--soft"
                style={{ '--d': '1.08s' }}
              >
                {demoWaking ? 'Waking server...' : demoLoading ? 'Starting demo...' : BRAND.landing.cta.secondary}
              </button>
            </div>
            {demoError && (
              <div
                role="alert"
                style={{
                  marginTop: '14px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  background: 'rgba(127, 29, 29, 0.85)',
                  border: '1px solid rgba(248, 113, 113, 0.45)',
                  color: '#fef2f2',
                  fontSize: '0.875rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  maxWidth: '520px',
                }}
              >
                <span style={{ flex: 1 }}>{demoError}</span>
                <button
                  type="button"
                  onClick={handleExploreDemo}
                  style={{
                    background: 'rgba(255,255,255,0.16)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '4px 10px',
                    cursor: 'pointer',
                    fontSize: '0.8rem',
                    fontWeight: 500,
                  }}
                >
                  Retry
                </button>
              </div>
            )}
          </div>
        </main>

        {/* ─── Stats Footer ─────────────────────────────────────────── */}
        <footer className="landing-footer">
          <div className="stats">
            <div className="stat appear appear--stat" style={{ '--d': '1.12s' }}>
              <svg className="stat-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M8.2 11.8a3.5 3.5 0 0 0 4.95 0l2.83-2.83a3.5 3.5 0 0 0-4.95-4.95l-1.42 1.41" />
                <path d="M11.8 8.2a3.5 3.5 0 0 0-4.95 0L4.02 11.03a3.5 3.5 0 0 0 4.95 4.95l1.41-1.41" />
              </svg>
              <span>{BRAND.landing.stats[0].label}</span>
            </div>

            <div className="stat appear appear--stat" style={{ '--d': '1.28s' }}>
              <svg className="stat-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="5" cy="14" r="2.2" />
                <circle cx="15" cy="14" r="2.2" />
                <circle cx="10" cy="5" r="2.2" />
                <path d="M6.8 12.6l4.4-5.2M13.2 12.6l-4.4-5.2" />
                <path d="M7.2 14h5.6" />
              </svg>
              <span>{BRAND.landing.stats[1].label}</span>
            </div>

            <div className="stat appear appear--stat" style={{ '--d': '1.44s' }}>
              <svg className="stat-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="4" y="8.5" width="12" height="9" rx="2" />
                <path d="M6.5 8.5V6a3.5 3.5 0 0 1 7 0v2.5" />
                <circle cx="10" cy="13" r="1" fill="currentColor" />
              </svg>
              <span>{BRAND.landing.stats[2].label}</span>
            </div>
          </div>

          <div className="landing-credit">
            <span>Built by Gokul B</span>
            {githubUrl && (
              <>
                <span aria-hidden="true"> · </span>
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="landing-credit-link"
                >
                  GitHub
                </a>
              </>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
