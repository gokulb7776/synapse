import React from 'react';

const SAFE_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

/**
 * Validate URL against safe schemes; strictly blocks javascript:, data:, vbscript:, etc.
 * Allows relative paths (/foo, #bar, ./baz) and http/https/mailto/tel URLs.
 *
 * @param {string | undefined | null} rawUrl
 * @returns {string | null} Sanitized URL or null if unsafe
 */
export function sanitizeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;

  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Remove control chars & whitespace when inspecting scheme to block "java\nscript:" tricks
  const normalized = trimmed.replace(/[\u0000-\u001F\u007F\s]+/g, '');
  if (!normalized) return null;

  // Explicitly block dangerous schemes
  if (/^(javascript|data|vbscript):/i.test(normalized)) {
    return null;
  }

  // Relative paths and anchor links (no protocol scheme before first slash/question/hash)
  if (
    normalized.startsWith('/') ||
    normalized.startsWith('#') ||
    normalized.startsWith('./') ||
    normalized.startsWith('../')
  ) {
    // Reject protocol-relative //evil.com if desired? Treat // as external http/https check below
    if (normalized.startsWith('//')) {
      return trimmed;
    }
    return trimmed;
  }

  // Check if URL has an explicit scheme
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(normalized);
  if (!hasScheme) {
    // Plain relative link like "page.html"
    return trimmed;
  }

  try {
    const parsed = new URL(normalized);
    if (!SAFE_URL_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

/**
 * True when URL points to an external http(s) or protocol-relative resource.
 */
export function isExternalUrl(url) {
  if (!url || typeof url !== 'string') return false;
  return /^https?:\/\//i.test(url.trim()) || url.trim().startsWith('//');
}

function decodeBasicEntities(str) {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * Render server search snippet safely as React nodes without dangerouslySetInnerHTML.
 * Only literal <mark>...</mark> wrappers become <mark> elements; all other text/HTML renders as inert text.
 */
export function SafeSnippet({ html = '', className }) {
  if (!html || typeof html !== 'string') return null;

  const parts = [];
  const regex = /<mark>([\s\S]*?)<\/mark>/g;
  let lastIndex = 0;
  let match;
  let key = 0;

  while ((match = regex.exec(html)) !== null) {
    if (match.index > lastIndex) {
      parts.push(decodeBasicEntities(html.slice(lastIndex, match.index)));
    }
    parts.push(<mark key={key++}>{decodeBasicEntities(match[1])}</mark>);
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < html.length) {
    parts.push(decodeBasicEntities(html.slice(lastIndex)));
  }

  return <div className={className}>{parts}</div>;
}
