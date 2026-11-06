import { useState, useEffect, lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { BRAND } from '../brand.js';
import { LogoMark } from '../components/brand/Logo.jsx';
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

  useEffect(() => {
    document.title = BRAND.documentTitle;
  }, []);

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
              {githubUrl && (
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary appear appear--soft"
                  style={{ '--d': '1.08s' }}
                >
                  {BRAND.landing.cta.secondary}
                </a>
              )}
            </div>
          </div>
        </main>

        {/* ─── Stats Footer ─────────────────────────────────────────── */}
        <footer className="stats">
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
        </footer>
      </div>
    </div>
  );
}
