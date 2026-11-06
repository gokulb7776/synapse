/**
 * Export Service — Streams non-stub notes as a ZIP of .md files.
 * Sanitizes titles for filesystem safety, handles reserved names, prevents
 * path traversal, deduplicates filenames, and caps at 5,000 notes.
 */
import archiver from 'archiver';
import { getSession } from '../config/neo4j.js';

const RESERVED_NAMES = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

/**
 * Sanitize a note title into a safe base filename without extension.
 * Replaces invalid characters, strips directory separators, handles reserved names.
 *
 * @param {string} title
 * @returns {string} Safe base filename
 */
export function sanitizeFilename(title) {
  if (!title || typeof title !== 'string') {
    return 'untitled';
  }

  // 1. Strip leading path traversal sequences (e.g. ../../)
  let safe = title.replace(/^(\.\.[\/\\])+/g, '');

  // 2. Replace illegal characters and path separators with _
  safe = safe.replace(/[:*?"<>|\x00-\x1f\x7f/\\]/g, '_');

  // 3. Collapse sequences of underscores and surrounding spaces
  safe = safe.replace(/(\s*_\s*)+/g, '_');

  // 4. Collapse regular whitespace to a single space
  safe = safe.replace(/\s+/g, ' ');

  // 5. Strip leading/trailing dots, underscores and spaces
  safe = safe.replace(/^[._\s]+|[._\s]+$/g, '');

  // 6. Check reserved names (case-insensitive)
  if (RESERVED_NAMES.has(safe.toLowerCase())) {
    safe = `${safe}_note`;
  }

  return safe || 'untitled';
}

/**
 * Generate a unique filename among a set of seen filenames.
 * Appends (1), (2), etc. if a collision occurs.
 *
 * @param {string} baseName
 * @param {Map<string, number>} seenMap
 * @returns {string} Unique filename with .md extension
 */
export function getUniqueFilename(baseName, seenMap) {
  const lower = baseName.toLowerCase();
  const count = seenMap.get(lower) || 0;
  seenMap.set(lower, count + 1);

  if (count === 0) {
    return `${baseName}.md`;
  }
  return `${baseName} (${count}).md`;
}

/**
 * Stream a zip archive of the user's notes directly to the HTTP response.
 *
 * @param {string} userId - User ID
 * @param {import('express').Response} res - Express response stream
 * @returns {Promise<number>} Number of exported notes
 */
export async function streamExport(userId, res) {
  const session = getSession('READ');

  try {
    // Fetch non-stub notes owned by user, capped at 5000
    const result = await session.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
       WHERE n.isStub = false
       RETURN n.id AS id, n.title AS title, n.body AS body
       ORDER BY n.createdAt ASC
       LIMIT 5000`,
      { userId }
    );

    const notes = result.records.map(r => ({
      id: r.get('id'),
      title: r.get('title') || 'Untitled',
      body: r.get('body') || '',
    }));

    // Configure headers for streaming zip download
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="synapse-export.zip"');

    const archive = archiver('zip', {
      zlib: { level: 6 },
    });

    archive.on('error', (err) => {
      console.error('[export] Archive error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Export compression error' });
      }
    });

    // Pipe archive to response
    archive.pipe(res);

    const seenFilenames = new Map();

    for (const note of notes) {
      const base = sanitizeFilename(note.title);
      const filename = getUniqueFilename(base, seenFilenames);
      archive.append(note.body, { name: filename });
    }

    await archive.finalize();
    return notes.length;
  } finally {
    await session.close();
  }
}
