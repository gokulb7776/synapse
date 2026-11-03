/**
 * Wiki-link and tag parser for Knowledge Graph Explorer.
 * Pure module — zero dependencies on Express, Neo4j, or Firebase.
 */

/**
 * Normalize a note title: trim, collapse whitespace, lowercase.
 * @param {string} title
 * @returns {string}
 */
export function normalizeTitle(title) {
  if (!title || typeof title !== 'string') return '';
  return title.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Parse a markdown body to extract [[wiki links]] and #tags.
 * Ignores content inside fenced code blocks and inline code.
 *
 * @param {string} body - The markdown body text
 * @returns {{ links: string[], tags: string[] }}
 */
export function parseNote(body) {
  if (!body || typeof body !== 'string') {
    return { links: [], tags: [] };
  }

  // Step 1: Strip fenced code blocks (``` ... ```)
  // Handles ``` with optional language identifier
  let cleaned = body.replace(/^(`{3,})[^\n]*\n[\s\S]*?^\1\s*$/gm, '');

  // Step 2: Strip inline code (` ... `)
  // Handle both single and multiple backticks for inline code
  cleaned = cleaned.replace(/`{1,2}[^`]*`{1,2}/g, '');

  // Step 3: Extract [[wiki links]]
  const links = extractLinks(cleaned);

  // Step 4: Extract #tags
  const tags = extractTags(cleaned);

  return { links, tags };
}

/**
 * Extract unique wiki links from cleaned text.
 * Handles [[Title]] and [[Title|alias]] syntax.
 * @param {string} text - Text with code blocks already removed
 * @returns {string[]}
 */
function extractLinks(text) {
  const linkRegex = /\[\[([^\]]+?)\]\]/g;
  const seen = new Set();
  const links = [];
  let match;

  while ((match = linkRegex.exec(text)) !== null) {
    let target = match[1];

    // Handle [[Title|alias]] — extract just the Title part
    const pipeIndex = target.indexOf('|');
    if (pipeIndex !== -1) {
      target = target.substring(0, pipeIndex);
    }

    // Trim whitespace
    target = target.trim();

    // Skip empty targets
    if (!target) continue;

    // Deduplicate case-insensitively using normalized form
    const normalized = normalizeTitle(target);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      links.push(normalized);
    }
  }

  return links;
}

/**
 * Extract unique #tags from cleaned text.
 * Tags must start with a letter and can contain letters, numbers, hyphens, underscores.
 * Ignores markdown headings (# Heading) and URL fragments (url#fragment).
 * @param {string} text - Text with code blocks already removed
 * @returns {string[]}
 */
function extractTags(text) {
  // Tag pattern: # followed by a letter, then letters/numbers/hyphens/underscores
  // Must be preceded by start of string, whitespace, or certain punctuation
  // Must NOT be preceded by alphanumeric (to avoid URL fragments), / & = (URL parts)
  const tagRegex = /(?:^|(?<=[\s,;:!?.()\[\]{}""'']))#([a-zA-Z][a-zA-Z0-9_-]*)/gm;
  const seen = new Set();
  const tags = [];
  let match;

  while ((match = tagRegex.exec(text)) !== null) {
    const tag = match[1].toLowerCase();

    if (!seen.has(tag)) {
      seen.add(tag);
      tags.push(tag);
    }
  }

  return tags;
}
