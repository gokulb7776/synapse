/**
 * Lucene query escaping and snippet generator for full-text search.
 */

/**
 * Escape Lucene query special characters:
 * + - && || ! ( ) { } [ ] ^ " ~ * ? : \ /
 * Also escapes & and | so unquoted or malformed operators never throw syntax errors.
 *
 * @param {string} str
 * @returns {string}
 */
export function escapeLuceneQuery(str) {
  if (!str || typeof str !== 'string') return '';
  return str.replace(/([+\-!(){}\[\]^"~*?:\\\/&|])/g, '\\$1');
}

/**
 * Escape HTML special characters for XSS prevention.
 * @param {string} str
 * @returns {string}
 */
export function escapeHtml(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escape special characters for RegExp.
 * @param {string} str
 * @returns {string}
 */
function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extract context snippet around matching query terms and wrap them in <mark> tags.
 * HTML-escapes content before inserting <mark> tags for safe rendering.
 *
 * @param {string} body - Note markdown body
 * @param {string} title - Note title (fallback if body is empty)
 * @param {string} rawQuery - Original user search string
 * @param {number} [contextRadius=50] - Characters before and after match
 * @returns {string} Safe HTML snippet with <mark> highlights
 */
export function buildSearchSnippet(body, title, rawQuery, contextRadius = 50) {
  const content = (body && typeof body === 'string' && body.trim().length > 0)
    ? body
    : (title || '');
  if (!content) return '';

  const terms = (rawQuery || '')
    .trim()
    .split(/\s+/)
    .map(t => t.replace(/[+\-!(){}\[\]^"~*?:\\\/&|]+/g, ''))
    .filter(t => t.length > 0);

  if (terms.length === 0) {
    const raw = content.length > contextRadius * 2
      ? content.slice(0, contextRadius * 2).trim() + ' …'
      : content.trim();
    return escapeHtml(raw);
  }

  // Find the earliest match index among all terms
  let matchIndex = -1;
  let matchLength = 0;
  for (const term of terms) {
    const regex = new RegExp(escapeRegExp(term), 'i');
    const m = regex.exec(content);
    if (m && (matchIndex === -1 || m.index < matchIndex)) {
      matchIndex = m.index;
      matchLength = m[0].length;
    }
  }

  let rawSnippet;
  if (matchIndex === -1) {
    rawSnippet = content.length > contextRadius * 2
      ? content.slice(0, contextRadius * 2).trim() + ' …'
      : content.trim();
  } else {
    let start = Math.max(0, matchIndex - contextRadius);
    let end = Math.min(content.length, matchIndex + matchLength + contextRadius);

    if (start > 0) {
      const spaceIdx = content.indexOf(' ', start);
      if (spaceIdx !== -1 && spaceIdx < matchIndex) {
        start = spaceIdx + 1;
      }
    }
    if (end < content.length) {
      const spaceIdx = content.lastIndexOf(' ', end);
      if (spaceIdx !== -1 && spaceIdx > matchIndex + matchLength) {
        end = spaceIdx;
      }
    }

    const prefix = start > 0 ? '… ' : '';
    const suffix = end < content.length ? ' …' : '';
    rawSnippet = prefix + content.slice(start, end).replace(/\s+/g, ' ').trim() + suffix;
  }

  // Locate matches on the RAW unescaped snippet first so HTML entities (&lt;, &amp;, etc.)
  // are never split by <mark> insertion, then HTML-escape every slice.
  const sortedTerms = [...new Set(terms)].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`(${sortedTerms.map(escapeRegExp).join('|')})`, 'gi');

  let result = '';
  let lastIndex = 0;
  let m;
  while ((m = pattern.exec(rawSnippet)) !== null) {
    if (m[0].length === 0) {
      pattern.lastIndex += 1;
      continue;
    }
    if (m.index > lastIndex) {
      result += escapeHtml(rawSnippet.slice(lastIndex, m.index));
    }
    result += `<mark>${escapeHtml(m[0])}</mark>`;
    lastIndex = m.index + m[0].length;
  }
  if (lastIndex < rawSnippet.length) {
    result += escapeHtml(rawSnippet.slice(lastIndex));
  }

  return result;
}
