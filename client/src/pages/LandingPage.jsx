import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.jsx';
import InteractiveRibbon from '../components/landing/InteractiveRibbon.jsx';
import './landing.css';

export default function LandingPage() {
  const { user } = useAuth();
  const [activeFaq, setActiveFaq] = useState(null);

  const toggleFaq = (idx) => {
    setActiveFaq(activeFaq === idx ? null : idx);
  };

  return (
    <div className="landing">
      {/* ─── 3D Cursor-Interactive Ribbon WebGL Canvas ────────────────── */}
      <InteractiveRibbon />

      {/* ─── Procedural Noise & Ambient Background Glow ───────────────── */}
      <div className="landing-grain" aria-hidden="true" />
      <div className="landing-ambient-glow" aria-hidden="true" />

      <div className="landing-page">
        {/* ─── Header ─────────────────────────────────────────────────── */}
        <header className="landing-header">
          <Link to="/" className="landing-logo" aria-label="Vesper.ai">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" className="vesper-logo-svg">
              <rect x="4" y="3" width="4.5" height="18" rx="2.25" fill="#ffffff" transform="rotate(-18 4 3)" />
              <rect x="13.5" y="5.5" width="4.5" height="18" rx="2.25" fill="url(#vesper-grad)" transform="rotate(-18 13.5 5.5)" />
              <defs>
                <linearGradient id="vesper-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0.3" />
                </linearGradient>
              </defs>
            </svg>
            <span className="logo-text">Vesper<span className="logo-suffix">.ai</span></span>
          </Link>

          <nav className="landing-nav" aria-label="Primary Navigation">
            <a href="#benefits" className="nav-pill">Benefits</a>
            <a href="#how-it-works" className="nav-pill">How It Works</a>
            <a href="#faqs" className="nav-pill">FAQs</a>
            <a href="#pricing" className="nav-pill">Pricing</a>
          </nav>

          <div className="header-actions">
            <Link to={user ? '/app' : '/signup'} className="btn btn-header-cta">
              {user ? 'Open App' : 'Start for Free'}
            </Link>
          </div>
        </header>

        {/* ─── Hero Section ───────────────────────────────────────────── */}
        <main className="landing-hero" id="top">
          <div className="hero-content">
            {/* Pill Badge */}
            <div className="hero-badge">
              <span className="badge-dot" />
              <span className="badge-text">Operational AI Infrastructure</span>
            </div>

            {/* Headline matching video typography */}
            <h1 className="hero-h1">
              <span className="h1-serif">Train AI agents on your</span>
              <span className="h1-sans">workflows in minutes.</span>
            </h1>

            {/* Subtitle */}
            <p className="hero-subtitle">
              Deploy adaptive AI agents that learn, execute, and scale operational tasks across your business.
            </p>

            {/* CTA Buttons */}
            <div className="hero-actions">
              <Link to={user ? '/app' : '/signup'} className="btn btn-hero-primary">
                {user ? 'Open App' : 'Start for Free'}
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h14M12 5l7 7-7 7" />
                </svg>
              </Link>
              <a href="#how-it-works" className="btn btn-hero-secondary">
                See it in action
              </a>
            </div>
          </div>
        </main>

        {/* ─── Bottom Stats Bar (Matching Video) ──────────────────────── */}
        <section className="landing-stats" aria-label="Key Metrics">
          <div className="stat-card">
            <div className="stat-icon-wrapper">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
              </svg>
            </div>
            <span className="stat-label"><strong>4.2M+</strong> workflows automated</span>
          </div>

          <div className="stat-card">
            <div className="stat-icon-wrapper">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
                <polyline points="17 6 23 6 23 12" />
              </svg>
            </div>
            <span className="stat-label"><strong>92%</strong> reduction in manual operations</span>
          </div>

          <div className="stat-card">
            <div className="stat-icon-wrapper">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
            </div>
            <span className="stat-label"><strong>180+</strong> operational teams onboarded</span>
          </div>
        </section>

        {/* ─── Interactive Workflow & Graph Feature Section ───────────── */}
        <section className="section-feature" id="benefits">
          <div className="section-header">
            <span className="section-tag">ENGINEERING HIGHLIGHTS</span>
            <h2 className="section-title">Built for mission-critical enterprise autonomy.</h2>
            <p className="section-desc">
              Every agent execution connects directly to a persistent, bidirectional knowledge graph ensuring zero hallucination.
            </p>
          </div>

          <div className="features-grid">
            <div className="feature-card">
              <div className="feature-glow" />
              <div className="feature-icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </div>
              <h3 className="feature-h3">Autonomous Execution Loops</h3>
              <p className="feature-p">
                Agents execute multi-step tool calls, parse live environment telemetry, and self-correct unexpected failure modes autonomously.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-glow" />
              <div className="feature-icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
              </div>
              <h3 className="feature-h3">Knowledge Graph Memory</h3>
              <p className="feature-p">
                Context is stored as structured Neo4j property graph nodes. Bidirectional wiki links index organizational intelligence with sub-millisecond retrieval.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-glow" />
              <div className="feature-icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
              </div>
              <h3 className="feature-h3">Multi-User Auth Isolation</h3>
              <p className="feature-p">
                Zero data leakage guaranteed. Every query, edge traversal, and tag count is mathematically scoped strictly to the authenticated tenant.
              </p>
            </div>
          </div>
        </section>

        {/* ─── How It Works ───────────────────────────────────────────── */}
        <section className="section-pipeline" id="how-it-works">
          <div className="section-header">
            <span className="section-tag">WORKFLOW PIPELINE</span>
            <h2 className="section-title">From raw knowledge to autonomous execution.</h2>
          </div>

          <div className="steps-container">
            <div className="step-item">
              <div className="step-num">01</div>
              <h4 className="step-title">Ingest & Map Workflows</h4>
              <p className="step-body">
                Draft SOPs and operational guidelines in markdown with <code>[[Wiki Links]]</code> and <code>#tags</code>.
              </p>
            </div>
            <div className="step-item">
              <div className="step-num">02</div>
              <h4 className="step-title">Visual Knowledge Topology</h4>
              <p className="step-body">
                Our Cytoscape.js engine parses relationships in real time, exposing cluster hubs, dependencies, and stubs.
              </p>
            </div>
            <div className="step-item">
              <div className="step-num">03</div>
              <h4 className="step-title">Deploy Adaptive Agents</h4>
              <p className="step-body">
                Deploy autonomous workers that execute tools within ephemeral microVM sandboxes with human verification.
              </p>
            </div>
          </div>
        </section>

        {/* ─── Pricing Section ────────────────────────────────────────── */}
        <section className="section-pricing" id="pricing">
          <div className="section-header">
            <span className="section-tag">TRANSPARENT PRICING</span>
            <h2 className="section-title">Predictable plans for teams scaling autonomy.</h2>
          </div>

          <div className="pricing-grid">
            <div className="pricing-card">
              <div className="pricing-badge">DEVELOPER</div>
              <div className="pricing-price">$0 <span>/ month</span></div>
              <p className="pricing-desc">Full access to Graph Explorer, 300 notes, and local sandboxed workflows.</p>
              <ul className="pricing-features">
                <li>✓ Full Cytoscape Graph Explorer</li>
                <li>✓ Real-time [[Wiki Link]] Autocomplete</li>
                <li>✓ Neo4j Graph DB Integration</li>
                <li>✓ Single user private isolation</li>
              </ul>
              <Link to="/signup" className="btn btn-pricing-ghost">Get Started Free</Link>
            </div>

            <div className="pricing-card pricing-featured">
              <div className="pricing-tag">MOST POPULAR</div>
              <div className="pricing-badge">SCALE TEAM</div>
              <div className="pricing-price">$49 <span>/ seat / mo</span></div>
              <p className="pricing-desc">Unlimited notes, autonomous tool agent swarms, and cross-cluster bridges.</p>
              <ul className="pricing-features">
                <li>✓ Unlimited Notes & Graph Nodes</li>
                <li>✓ Agent Communication Bus & Kafka Sync</li>
                <li>✓ Custom Graph Traversal & Depth Filters</li>
                <li>✓ Dedicated Aura Neo4j Cluster</li>
                <li>✓ Priority SLA & Webhook Triggers</li>
              </ul>
              <Link to="/signup" className="btn btn-pricing-solid">Start 14-Day Free Trial</Link>
            </div>

            <div className="pricing-card">
              <div className="pricing-badge">ENTERPRISE</div>
              <div className="pricing-price">Custom</div>
              <p className="pricing-desc">On-premises VPC deployment, SOC2 compliance, and custom MCP integrations.</p>
              <ul className="pricing-features">
                <li>✓ Custom VPC / On-Prem Neo4j Deployment</li>
                <li>✓ SAML SSO & RBAC Governance</li>
                <li>✓ Custom Agent Tool Protocols (MCP)</li>
                <li>✓ 99.99% Uptime Guarantee</li>
              </ul>
              <a href="mailto:support@vesper.ai" className="btn btn-pricing-ghost">Contact Sales</a>
            </div>
          </div>
        </section>

        {/* ─── FAQ Accordion ─────────────────────────────────────────── */}
        <section className="section-faqs" id="faqs">
          <div className="section-header">
            <span className="section-tag">FREQUENTLY ASKED QUESTIONS</span>
            <h2 className="section-title">Everything you need to know.</h2>
          </div>

          <div className="faq-list">
            {[
              {
                q: 'How does the cursor animation work in the background?',
                a: 'The background is powered by a custom WebGL shader running in Three.js at 60fps. It renders a 3D parametric S-curve ribbon with simplex noise, screen-space cursor displacement, and real-time rim lighting.',
              },
              {
                q: 'How are wiki links and graph nodes synchronized?',
                a: 'Whenever you save a note containing [[Target Note]], our server-side parser diffs outgoing links in a single Neo4j transaction, materializing missing targets as stubs while preserving original casing.',
              },
              {
                q: 'Is my data isolated from other organizations?',
                a: 'Yes. Every Cypher query and API route is cryptographically authenticated via Firebase ID tokens and strictly scoped through (:User {id})-[:OWNS]->(n). Even truncated graphs never return cross-tenant data.',
              },
              {
                q: 'Can I connect my own Neo4j Aura database?',
                a: 'Yes. Simply set the NEO4J_URI, NEO4J_USERNAME, and NEO4J_PASSWORD environment variables in your server configuration to point to any local or cloud Aura instance.',
              },
            ].map((item, idx) => (
              <div
                key={idx}
                className={`faq-item ${activeFaq === idx ? 'faq-open' : ''}`}
                onClick={() => toggleFaq(idx)}
              >
                <div className="faq-question">
                  <span>{item.q}</span>
                  <div className="faq-chevron">{activeFaq === idx ? '−' : '+'}</div>
                </div>
                {activeFaq === idx && <div className="faq-answer">{item.a}</div>}
              </div>
            ))}
          </div>
        </section>

        {/* ─── Footer ─────────────────────────────────────────────────── */}
        <footer className="landing-footer">
          <div className="footer-top">
            <div className="footer-brand">
              <span className="footer-logo">Vesper.ai</span>
              <p className="footer-tagline">Operational AI infrastructure and graph-powered intelligence.</p>
            </div>
            <div className="footer-status">
              <span className="status-indicator-live" />
              <span>All Systems Operational</span>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© 2026 Vesper.ai Inc. All rights reserved.</span>
            <div className="footer-links">
              <a href="#top">Back to top ↑</a>
              <Link to="/login">Sign In</Link>
              <Link to="/signup">Register</Link>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
