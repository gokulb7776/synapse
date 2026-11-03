import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.jsx';
import './landing.css';

/**
 * Landing page — Vesper.ai theme as a React component.
 * Single component, no standalone HTML needed.
 */
export default function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="landing">
      <div className="landing-grain" />
      <div className="landing-bg" />

      <div className="landing-page">
        <header className="landing-header">
          <a href="#top" className="landing-logo" aria-label="Knowledge Graph Explorer">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
              <g transform="rotate(-30 12 12)">
                <circle cx="7.3" cy="3.2" r="1.45"/>
                <rect x="5.5" y="4.7" width="3.6" height="14.6" rx="1.8"/>
                <rect x="14.9" y="4.7" width="3.6" height="14.6" rx="1.8"/>
                <circle cx="16.7" cy="20.8" r="1.45"/>
              </g>
            </svg>
            <span>KG Explorer<span className="logo-suffix">.ai</span></span>
          </a>

          <nav className="landing-nav" aria-label="Primary">
            <a href="#features" className="nav-pill">Features</a>
            <a href="#how-it-works" className="nav-pill">How It Works</a>
            <a href="#graph" className="nav-pill">Graph View</a>
          </nav>

          <Link to={user ? '/app' : '/login'} className="btn btn-solid landing-cta">
            {user ? 'Open App' : 'Start for Free'}
          </Link>
        </header>

        <main className="landing-hero" id="top">
          <div className="hero-copy">
            <div className="landing-badge">
              <svg width="18" height="20" viewBox="0 0 24 24" fill="white" style={{ filter: 'drop-shadow(0 0 3px rgba(255,255,255,0.45))' }}>
                <path d="M12 2.6C12.55 2.6 12.88 3.15 13.08 4.7c.62 4.7 1.52 5.6 6.22 6.22 1.55.2 2.1.53 2.1 1.08s-.55.88-2.1 1.08c-4.7.62-5.6 1.52-6.22 6.22-.2 1.55-.53 2.1-1.08 2.1s-.88-.55-1.08-2.1c-.62-4.7-1.52-5.6-6.22-6.22C3.15 12.88 2.6 12.55 2.6 12s.55-.88 2.1-1.08c4.7-.62 5.6-1.52 6.22-6.22C11.12 3.15 11.45 2.6 12 2.6Z"/>
              </svg>
              <span>Knowledge Graph Infrastructure</span>
            </div>

            <h1 className="landing-h1">
              <span className="headline-line">
                Explore <em>connections</em> across your
              </span>
              <span className="headline-line">
                knowledge in seconds.
              </span>
            </h1>

            <p className="landing-lede">
              Build an interconnected knowledge base with wiki links and tags,
              visualized as an interactive graph you can explore and query.
            </p>

            <div className="hero-actions">
              <Link to={user ? '/app' : '/signup'} className="btn btn-solid btn-hero">
                {user ? 'Open App' : 'Start for Free'}
              </Link>
              <a href="#features" className="btn btn-hero-ghost btn-hero">
                See it in action
              </a>
            </div>
          </div>
        </main>

        <footer className="landing-stats">
          <div className="stat">
            <svg width="20" height="20" viewBox="0 0 24 24">
              <defs>
                <linearGradient id="g1" x1="3" y1="2" x2="14" y2="22" gradientUnits="userSpaceOnUse">
                  <stop offset="0.38" stopColor="#ffffff"/>
                  <stop offset="0.62" stopColor="#3a3a3a"/>
                </linearGradient>
                <linearGradient id="g2" x1="3" y1="2" x2="14" y2="22" gradientUnits="userSpaceOnUse">
                  <stop offset="0.38" stopColor="#3a3a3a"/>
                  <stop offset="0.62" stopColor="#ffffff"/>
                </linearGradient>
              </defs>
              <rect x="3.4" y="2.6" width="7.2" height="18.8" rx="3.6" fill="url(#g1)"/>
              <rect x="13.4" y="2.6" width="7.2" height="18.8" rx="3.6" fill="url(#g2)"/>
              <rect x="9.2" y="10.9" width="5.6" height="2.2" rx="1.1" fill="#4a4a4a"/>
            </svg>
            <span>[[Wiki links]] connect ideas</span>
          </div>

          <div className="stat">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <rect x="2.4" y="2.4" width="19.2" height="19.2" rx="6.2" fill="#ffffff"/>
              <path d="M12 7.1v7.4M8.15 12.35L12 16.2l3.85-3.85" stroke="#111" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            <span>Graph-powered exploration</span>
          </div>

          <div className="stat">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="12" cy="12" r="10"/>
              <path d="M8 12l3 3 5-5"/>
            </svg>
            <span>Full-text search + insights</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
