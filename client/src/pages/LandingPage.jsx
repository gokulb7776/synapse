import { useState, useEffect, lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.jsx';
import { BRAND } from '../brand.js';
import './landing.css';

const InteractiveHeroBackground = lazy(() => import('../components/landing/InteractiveHeroBackground.jsx'));

export default function LandingPage() {
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    document.title = BRAND.documentTitle;
  }, []);

  useEffect(() => {
    // Sync menu-open state to body for scrolling lock if needed
    if (menuOpen) {
      document.body.classList.add('menu-open-body');
    } else {
      document.body.classList.remove('menu-open-body');
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };

    const handleResize = () => {
      if (window.innerWidth >= 901) setMenuOpen(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
      document.body.classList.remove('menu-open-body');
    };
  }, [menuOpen]);

  const toggleMenu = () => setMenuOpen((prev) => !prev);
  const closeMenu = () => setMenuOpen(false);

  const primaryTarget = user ? '/app' : '/signup';
  const primaryText = user ? 'Open App' : 'Start for Free';

  return (
    <div className={`landing-wrapper ${menuOpen ? 'menu-open' : ''}`}>
      {/* ─── 1. Ambient Grain Layer ─────────────────────────────────── */}
      <div className="grain" aria-hidden="true" />

      {/* ─── 2. Continuous Interactive WebGL2 Background (Lazy-loaded) ─── */}
      <Suspense
        fallback={
          <div
            className="hero-poster hero-poster--static"
            style={{ backgroundImage: 'url(/bg/poster.jpg)' }}
            aria-hidden="true"
          />
        }
      >
        <InteractiveHeroBackground />
      </Suspense>

      {/* ─── 3. Page Content Grid ───────────────────────────────────── */}
      <div className="page">
        {/* Mobile Backdrop */}
        <div
          className="menu-backdrop"
          id="menu-backdrop"
          onClick={closeMenu}
          aria-hidden="true"
        />

        {/* ─── Header ───────────────────────────────────────────────── */}
        <header className="header">
          <Link
            to="/"
            className="logo appear appear--scale"
            style={{ '--d': '0.08s' }}
            aria-label={BRAND.name}
            onClick={closeMenu}
          >
            <svg className="logo-mark" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
              <g transform="rotate(-30 12 12)">
                <circle cx="7.3" cy="3.2" r="1.45" />
                <rect x="5.5" y="4.7" width="3.6" height="14.6" rx="1.8" />
                <rect x="14.9" y="4.7" width="3.6" height="14.6" rx="1.8" />
                <circle cx="16.7" cy="20.8" r="1.45" />
              </g>
            </svg>
            <span>{BRAND.name}{BRAND.suffix ? <span className="logo-suffix">{BRAND.suffix}</span> : null}</span>
          </Link>

          <nav className="nav" id="site-nav" aria-label="Primary">
            <a href="#benefits" className="nav-pill appear appear--soft" style={{ '--d': '0.16s' }} onClick={closeMenu}>
              Benefits
            </a>
            <a href="#how-it-works" className="nav-pill appear appear--soft" style={{ '--d': '0.24s' }} onClick={closeMenu}>
              How It Works
            </a>
            <a href="#faqs" className="nav-pill appear appear--soft" style={{ '--d': '0.32s' }} onClick={closeMenu}>
              FAQs
            </a>
            <a href="#pricing" className="nav-pill appear appear--soft" style={{ '--d': '0.40s' }} onClick={closeMenu}>
              Pricing
            </a>
          </nav>

          <Link
            to={primaryTarget}
            className="btn btn-primary header-cta appear appear--soft"
            style={{ '--d': '0.34s' }}
          >
            {primaryText}
          </Link>

          <button
            className="burger appear appear--scale"
            id="burger-btn"
            style={{ '--d': '0.34s' }}
            aria-controls="site-nav"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            onClick={toggleMenu}
          >
            <span className="burger-bar" />
            <span className="burger-bar" />
            <span className="burger-bar" />
          </button>
        </header>

        {/* ─── Hero ─────────────────────────────────────────────────── */}
        <main className="hero" id="top">
          <div className="hero-copy">
            <div className="badge appear appear--pop" style={{ '--d': '0.22s' }}>
              <svg className="badge-star" viewBox="0 0 24 24">
                <path d="M12 2.6C12.55 2.6 12.88 3.15 13.08 4.7c.62 4.7 1.52 5.6 6.22 6.22 1.55.2 2.1.53 2.1 1.08s-.55.88-2.1 1.08c-4.7.62-5.6 1.52-6.22 6.22-.2 1.55-.53 2.1-1.08 2.1s-.88-.55-1.08-2.1c-.62-4.7-1.52-5.6-6.22-6.22C3.15 12.88 2.6 12.55 2.6 12s.55-.88 2.1-1.08c4.7-.62 5.6-1.52 6.22-6.22C11.12 3.15 11.45 2.6 12 2.6Z" />
              </svg>
              <span>Operational AI Infrastructure</span>
            </div>

            <h1 className="hero-h1">
              <span className="headline-line">
                <span className="appear appear--mask" style={{ '--d': '0.42s', display: 'inline-block' }}>
                  Train <em>AI agents</em> on your
                </span>
              </span>
              <span className="headline-line">
                <span className="appear appear--mask" style={{ '--d': '0.62s', display: 'inline-block' }}>
                  workflows in minutes.
                </span>
              </span>
            </h1>

            <p className="lede appear appear--soft" style={{ '--d': '0.82s', animationDuration: '1.25s' }}>
              Deploy adaptive AI agents that learn, execute, and scale operational tasks across your business.
            </p>

            <div className="hero-actions">
              <Link
                to={primaryTarget}
                className="btn btn-primary hero-cta appear appear--soft"
                style={{ '--d': '0.96s' }}
              >
                {primaryText}
              </Link>
              <a
                href="#demo"
                className="btn btn-secondary appear appear--soft"
                style={{ '--d': '1.08s' }}
              >
                See it in action
              </a>
            </div>
          </div>
        </main>

        {/* ─── Stats Footer ─────────────────────────────────────────── */}
        <footer className="stats">
          <div className="stat appear appear--stat" style={{ '--d': '1.12s' }}>
            <svg className="stat-icon" viewBox="0 0 24 24">
              <defs>
                <linearGradient id="g1" x1="3" y1="2" x2="14" y2="22" gradientUnits="userSpaceOnUse">
                  <stop offset="0.38" stopColor="#ffffff" />
                  <stop offset="0.62" stopColor="#3a3a3a" />
                </linearGradient>
                <linearGradient id="g2" x1="3" y1="2" x2="14" y2="22" gradientUnits="userSpaceOnUse">
                  <stop offset="0.38" stopColor="#3a3a3a" />
                  <stop offset="0.62" stopColor="#ffffff" />
                </linearGradient>
              </defs>
              <rect x="3.4" y="2.6" width="7.2" height="18.8" rx="3.6" fill="url(#g1)" />
              <rect x="13.4" y="2.6" width="7.2" height="18.8" rx="3.6" fill="url(#g2)" />
              <rect x="9.2" y="10.9" width="5.6" height="2.2" rx="1.1" fill="#4a4a4a" />
            </svg>
            <span>4.2M+ workflows automated</span>
          </div>

          <div className="stat appear appear--stat" style={{ '--d': '1.28s' }}>
            <svg className="stat-icon" viewBox="0 0 24 24" fill="none">
              <rect x="2.4" y="2.4" width="19.2" height="19.2" rx="6.2" fill="#ffffff" />
              <path d="M12 7.1v7.4M8.15 12.35L12 16.2l3.85-3.85" stroke="#111" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>92% reduction in manual operations</span>
          </div>

          <div className="stat appear appear--stat" style={{ '--d': '1.44s' }}>
            <svg className="stat-icon-wide" viewBox="0 0 40 22">
              {/* Avatar 1: Dark with pale face */}
              <circle cx="10.2" cy="11" r="9.2" fill="#2b2b2b" />
              <ellipse cx="10.2" cy="12.1" rx="4.15" ry="3.7" fill="#f4f4f4" />
              <polygon points="7.2,5 9.2,8 6.5,8" fill="#2b2b2b" />
              <polygon points="13.2,5 11.2,8 13.9,8" fill="#2b2b2b" />
              <circle cx="8.9" cy="11.5" r="0.7" fill="#1a1a1a" />
              <circle cx="11.5" cy="11.5" r="0.7" fill="#1a1a1a" />

              {/* Avatar 2: White with smile */}
              <circle cx="20.2" cy="11" r="9.2" fill="#ffffff" />
              <circle cx="17.7" cy="10" r="1.7" fill="#111" />
              <circle cx="22.7" cy="10" r="1.7" fill="#111" />
              <ellipse cx="20.2" cy="12.2" rx="1.2" ry="0.8" fill="#111" />
              <path d="M18.2 14c.7 1.1 3.3 1.1 4 0" stroke="#111" strokeWidth="1.3" strokeLinecap="round" fill="none" />

              {/* Avatar 3: Neutral charcoal avatar (matches team family) */}
              <circle cx="30.2" cy="11" r="9.2" fill="#363636" />
              <ellipse cx="30.2" cy="12.2" rx="4.15" ry="3.7" fill="#e8e8e8" />
              <circle cx="28.9" cy="11.5" r="0.7" fill="#1a1a1a" />
              <circle cx="31.5" cy="11.5" r="0.7" fill="#1a1a1a" />
              <path d="M29.2 13.6c.6.6 1.4.6 2 0" stroke="#1a1a1a" strokeWidth="1.1" strokeLinecap="round" fill="none" />
            </svg>
            <span>180+ operational teams onboarded</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
