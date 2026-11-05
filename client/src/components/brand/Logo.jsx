import { BRAND } from '../../brand.js';

/**
 * Synapse Logo Mark (Concept 03: The Synaptic Cleft)
 * Two precision-sheared geometric slabs meeting across a diagonal synaptic cleft.
 * Built on a 24x24 grid, 180° rotationally symmetric around (12, 12).
 * Designed for optical clarity down to 16px as a favicon.
 */
export function LogoMark({ size = 24, className = '', color = 'currentColor', style = {} }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={color}
      className={`logo-mark ${className}`.trim()}
      aria-hidden="true"
      style={{
        display: 'inline-block',
        verticalAlign: 'middle',
        flexShrink: 0,
        ...style,
      }}
    >
      {/* Top Slab: sheared upper wedge */}
      <path d="M 4.5 4.5 H 14.5 L 19 13 L 6.5 9.2 Z" />
      {/* Bottom Counter-Slab: sheared lower wedge (180° rotation around center) */}
      <path d="M 19.5 19.5 H 9.5 L 5 11 L 17.5 14.8 Z" />
    </svg>
  );
}

/**
 * Reusable Logo Component
 * Supports mark only or mark + wordmark lockup.
 */
export function Logo({
  size = 24,
  showWordmark = false,
  markOnly = false,
  wordmarkSize,
  className = '',
  color = 'currentColor',
  style = {},
  wordmarkStyle = {},
}) {
  const renderWordmark = showWordmark && !markOnly;

  if (!renderWordmark) {
    return (
      <LogoMark
        size={size}
        className={className}
        color={color}
        style={style}
      />
    );
  }

  // Calculate proportional font size if not provided
  const computedFontSize = wordmarkSize || Math.max(14, Math.round(size * 0.85));

  return (
    <span
      className={`logo-lockup ${className}`.trim()}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: Math.max(6, Math.round(size * 0.38)),
        color,
        lineHeight: 1,
        textDecoration: 'none',
        ...style,
      }}
    >
      <LogoMark size={size} color={color} />
      <span
        className="logo-wordmark"
        style={{
          fontFamily: '"Inter", system-ui, -apple-system, sans-serif',
          fontWeight: 600,
          letterSpacing: '-0.035em',
          fontSize: `${computedFontSize}px`,
          userSelect: 'none',
          ...wordmarkStyle,
        }}
      >
        {BRAND.wordmark}
        {BRAND.suffix ? (
          <span style={{ fontWeight: 400, opacity: 0.65, marginLeft: '1px' }}>
            {BRAND.suffix}
          </span>
        ) : null}
      </span>
    </span>
  );
}

export default Logo;
