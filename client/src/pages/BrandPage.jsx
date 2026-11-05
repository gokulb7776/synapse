import { useState } from 'react';
import { Link } from 'react-router-dom';

/* ─── Concept 1: The Kinetic S (Dual-Vector Monogram) ─────────────── */
export function LogoConcept1({ size = 24, className = '', color = 'currentColor' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      style={{ display: 'inline-block', verticalAlign: 'middle' }}
    >
      {/* Top Impulse: runs right, curves down, hooks left */}
      <path
        d="M 6 6.5 H 16.5 C 17.88 6.5 19 7.62 19 9 V 9.5 C 19 10.88 17.88 12 16.5 12 H 10.5"
        stroke={color}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Bottom Counter-Impulse: runs left, curves up, hooks right */}
      <path
        d="M 18 17.5 H 7.5 C 6.12 17.5 5 16.38 5 15 V 14.5 C 5 13.12 6.12 12 7.5 12 H 13.5"
        stroke={color}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ─── Concept 2: The Tri-Vector (Tripartite Knowledge Mesh) ───────────── */
export function LogoConcept2({ size = 24, className = '', color = 'currentColor' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={color}
      className={className}
      style={{ display: 'inline-block', verticalAlign: 'middle' }}
    >
      {/* 3 identical rotational blades with central negative equilateral void */}
      <g>
        <path d="M 12 3.2 L 18.2 6.8 L 14.8 12.2 L 9.8 9.2 Z" />
      </g>
      <g transform="rotate(120 12 12)">
        <path d="M 12 3.2 L 18.2 6.8 L 14.8 12.2 L 9.8 9.2 Z" />
      </g>
      <g transform="rotate(240 12 12)">
        <path d="M 12 3.2 L 18.2 6.8 L 14.8 12.2 L 9.8 9.2 Z" />
      </g>
    </svg>
  );
}

/* ─── Concept 3: The Synaptic Cleft (Intersecting Prism Wedges) ───── */
export function LogoConcept3({ size = 24, className = '', color = 'currentColor' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={color}
      className={className}
      style={{ display: 'inline-block', verticalAlign: 'middle' }}
    >
      {/* Top Slab: sheared upper wedge */}
      <path d="M 4.5 4.5 H 14.5 L 19 13 L 6.5 9.2 Z" />
      {/* Bottom Counter-Slab: sheared lower wedge (180° rotation around center) */}
      <path d="M 19.5 19.5 H 9.5 L 5 11 L 17.5 14.8 Z" />
    </svg>
  );
}

/* ─── Concept 4: The Hex Relay (Recursive Synaptic Loop) ──────────── */
export function LogoConcept4({ size = 24, className = '', color = 'currentColor' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      style={{ display: 'inline-block', verticalAlign: 'middle' }}
    >
      {/* Segment A: Upper & Right loop descending into core */}
      <path
        d="M 5.5 8 L 12 4.2 L 18.5 8 V 16 L 13.5 13"
        stroke={color}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Segment B: Lower & Left loop ascending into core */}
      <path
        d="M 18.5 16 L 12 19.8 L 5.5 16 V 8 L 10.5 11"
        stroke={color}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* Helper to generate Favicon Data URIs */
function generateFaviconDataUri(conceptId, isDarkBg) {
  const bg = isDarkBg ? '#000000' : '#ffffff';
  const fg = isDarkBg ? '#ffffff' : '#000000';

  let innerSvg = '';
  if (conceptId === 1) {
    innerSvg = `
      <path d="M 8 8.5 H 18.5 C 19.88 8.5 21 9.62 21 11 V 11.5 C 21 12.88 19.88 14 18.5 14 H 12.5" stroke="${fg}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <path d="M 24 23.5 H 13.5 C 12.12 23.5 11 22.38 11 21 V 20.5 C 11 19.12 12.12 18 13.5 18 H 19.5" stroke="${fg}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    `;
  } else if (conceptId === 2) {
    innerSvg = `
      <g fill="${fg}">
        <path d="M 16 5.5 L 23 9.6 L 19 16.2 L 13.5 12.8 Z"/>
        <g transform="rotate(120 16 16)"><path d="M 16 5.5 L 23 9.6 L 19 16.2 L 13.5 12.8 Z"/></g>
        <g transform="rotate(240 16 16)"><path d="M 16 5.5 L 23 9.6 L 19 16.2 L 13.5 12.8 Z"/></g>
      </g>
    `;
  } else if (conceptId === 3) {
    innerSvg = `
      <g fill="${fg}">
        <path d="M 6.5 6.5 H 19 L 26 14.5 H 13.5 Z"/>
        <path d="M 25.5 25.5 H 13 L 6 17.5 H 18.5 Z"/>
      </g>
    `;
  } else if (conceptId === 4) {
    innerSvg = `
      <path d="M 7.5 10.5 L 16 5.5 L 24.5 10.5 V 21.5 L 18 17.5" stroke="${fg}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <path d="M 24.5 21.5 L 16 26.5 L 7.5 21.5 V 10.5 L 14 14.5" stroke="${fg}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${bg}"/><g transform="translate(0, 0)">${innerSvg}</g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg.trim())}`;
}

const CONCEPTS = [
  {
    id: 1,
    name: 'Concept 01 — The Kinetic S',
    subtitle: 'Dual-Vector Monogram',
    idea: 'Two opposing, precision-machined vectors interlock across a microscopic synaptic gap to form an athletic, unmistakable "S".',
    component: LogoConcept1,
  },
  {
    id: 2,
    name: 'Concept 02 — The Tri-Vector',
    subtitle: 'Tripartite Consensus Mesh',
    idea: 'Three geometric blades orbit around a central focal void, symbolizing interconnected note clusters collaborating in continuous thought.',
    component: LogoConcept2,
  },
  {
    id: 3,
    name: 'Concept 03 — The Synaptic Cleft',
    subtitle: 'Intersecting Prism Wedges',
    idea: 'Two high-tensile prism wedges meet across a shear fault line, evoking the physical junction where instructions trigger action.',
    component: LogoConcept3,
  },
  {
    id: 4,
    name: 'Concept 04 — The Hex Relay',
    subtitle: 'Recursive Synaptic Loop',
    idea: 'An isometric hexagon folded into an interlocking dual circuit, representing continuous monitoring, action, and feedback loops.',
    component: LogoConcept4,
  },
];

export default function BrandPage() {
  const [activeFaviconTab, setActiveFaviconTab] = useState(null);

  const applyFavicon = (dataUri, label) => {
    let link = document.querySelector("link[rel*='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = dataUri;
    setActiveFaviconTab(label);
  };

  return (
    <div style={{
      minHeight: '100vh',
      backgroundColor: '#000000',
      color: '#ffffff',
      fontFamily: '"Inter", system-ui, -apple-system, sans-serif',
      padding: '48px 32px 80px',
      boxSizing: 'border-box',
    }}>
      {/* Header */}
      <div style={{ maxWidth: '1240px', margin: '0 auto 48px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '6px 14px',
            borderRadius: '5px',
            background: 'linear-gradient(90deg, #333 0%, #151515 100%)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            fontSize: '12px',
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
            color: '#bbb',
          }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#fff' }} />
            Internal Brand Review
          </div>

          <Link
            to="/"
            style={{
              color: '#888',
              textDecoration: 'none',
              fontSize: '13px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            ← Back to Landing
          </Link>
        </div>

        <h1 style={{
          fontSize: '40px',
          fontWeight: 600,
          letterSpacing: '-0.04em',
          margin: '0 0 12px',
          color: '#ffffff',
        }}>
          Synapse Logo Exploration
        </h1>
        <p style={{
          fontSize: '16px',
          color: '#888',
          maxWidth: '720px',
          lineHeight: 1.5,
          margin: 0,
        }}>
          Four distinct geometric marks designed on a 24×24 grid for networked note-taking and knowledge graph infrastructure.
          Single color (<code style={{ color: '#fff' }}>currentColor</code>), zero gradients, maximum optical clarity at 16px.
        </p>
      </div>

      {/* Grid of 4 Concepts */}
      <div style={{
        maxWidth: '1240px',
        margin: '0 auto',
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(560px, 1fr))',
        gap: '32px',
      }}>
        {CONCEPTS.map((concept) => {
          const Logo = concept.component;
          const darkFavicon = generateFaviconDataUri(concept.id, true);
          const lightFavicon = generateFaviconDataUri(concept.id, false);

          return (
            <div
              key={concept.id}
              style={{
                backgroundColor: '#070707',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                borderRadius: '12px',
                padding: '32px',
                display: 'flex',
                flexDirection: 'column',
                gap: '24px',
              }}
            >
              {/* Concept Title & Idea */}
              <div>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <h2 style={{ fontSize: '20px', fontWeight: 600, margin: 0, letterSpacing: '-0.02em', color: '#fff' }}>
                    {concept.name}
                  </h2>
                  <span style={{ fontSize: '12px', color: '#666', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    {concept.subtitle}
                  </span>
                </div>
                <p style={{ fontSize: '14px', color: '#999', margin: 0, lineHeight: 1.45 }}>
                  {concept.idea}
                </p>
              </div>

              {/* 1. The Mark Alone: at 16, 24, 48px on Black & White */}
              <div>
                <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.06em', color: '#666', marginBottom: '10px' }}>
                  The Mark Alone (16px · 24px · 48px)
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                  {/* On Black */}
                  <div style={{
                    backgroundColor: '#000000',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    borderRadius: '8px',
                    padding: '20px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-around',
                    color: '#ffffff',
                  }}>
                    <div style={{ textAlign: 'center' }}>
                      <Logo size={16} />
                      <div style={{ fontSize: '10px', color: '#555', marginTop: '6px' }}>16px</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <Logo size={24} />
                      <div style={{ fontSize: '10px', color: '#555', marginTop: '6px' }}>24px</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <Logo size={48} />
                      <div style={{ fontSize: '10px', color: '#555', marginTop: '6px' }}>48px</div>
                    </div>
                  </div>

                  {/* On White */}
                  <div style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '8px',
                    padding: '20px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-around',
                    color: '#000000',
                  }}>
                    <div style={{ textAlign: 'center' }}>
                      <Logo size={16} />
                      <div style={{ fontSize: '10px', color: '#999', marginTop: '6px' }}>16px</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <Logo size={24} />
                      <div style={{ fontSize: '10px', color: '#999', marginTop: '6px' }}>24px</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <Logo size={48} />
                      <div style={{ fontSize: '10px', color: '#999', marginTop: '6px' }}>48px</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Wordmark Lockup (Inter 600, tight tracking) */}
              <div>
                <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.06em', color: '#666', marginBottom: '10px' }}>
                  Lockup with Wordmark (Inter 600 · tight tracking)
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                  {/* Lockup on Dark */}
                  <div style={{
                    backgroundColor: '#000000',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    borderRadius: '8px',
                    padding: '16px 20px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    color: '#ffffff',
                  }}>
                    <Logo size={22} />
                    <span style={{ fontSize: '17px', fontWeight: 600, letterSpacing: '-0.035em' }}>
                      Synapse
                    </span>
                  </div>

                  {/* Lockup on Light */}
                  <div style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '8px',
                    padding: '16px 20px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    color: '#000000',
                  }}>
                    <Logo size={22} />
                    <span style={{ fontSize: '17px', fontWeight: 600, letterSpacing: '-0.035em' }}>
                      Synapse
                    </span>
                  </div>
                </div>
              </div>

              {/* 3. Favicon Test & Dynamic Browser Tab Switcher */}
              <div style={{
                marginTop: 'auto',
                paddingTop: '16px',
                borderTop: '1px solid rgba(255, 255, 255, 0.08)',
              }}>
                <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.06em', color: '#666', marginBottom: '10px' }}>
                  Favicon Data URIs & Live Tab Test
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  {/* Light on Dark Data URI button */}
                  <button
                    onClick={() => applyFavicon(darkFavicon, `concept-${concept.id}-dark`)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 14px',
                      borderRadius: '6px',
                      backgroundColor: '#161616',
                      border: activeFaviconTab === `concept-${concept.id}-dark`
                        ? '1px solid #7b9fff'
                        : '1px solid rgba(255, 255, 255, 0.18)',
                      color: '#ffffff',
                      fontSize: '12px',
                      fontWeight: 500,
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                    }}
                  >
                    <img src={darkFavicon} alt="" width={16} height={16} style={{ borderRadius: '3px' }} />
                    <span>Test Light-on-Dark Tab</span>
                  </button>

                  {/* Dark on Light Data URI button */}
                  <button
                    onClick={() => applyFavicon(lightFavicon, `concept-${concept.id}-light`)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 14px',
                      borderRadius: '6px',
                      backgroundColor: '#161616',
                      border: activeFaviconTab === `concept-${concept.id}-light`
                        ? '1px solid #7b9fff'
                        : '1px solid rgba(255, 255, 255, 0.18)',
                      color: '#ffffff',
                      fontSize: '12px',
                      fontWeight: 500,
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                    }}
                  >
                    <img src={lightFavicon} alt="" width={16} height={16} style={{ borderRadius: '3px' }} />
                    <span>Test Dark-on-Light Tab</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer Info */}
      <div style={{
        maxWidth: '1240px',
        margin: '48px auto 0',
        padding: '20px',
        borderRadius: '8px',
        backgroundColor: '#0a0a0a',
        border: '1px dashed rgba(255, 255, 255, 0.14)',
        textAlign: 'center',
        fontSize: '13px',
        color: '#777',
      }}>
        💡 Click any <strong>"Test in Browser Tab"</strong> button above to preview the real favicon in your browser tab right now. None of these have been wired into the landing page or application headers yet.
      </div>
    </div>
  );
}
