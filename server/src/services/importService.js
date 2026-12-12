/**
 * Import Service — Two-pass batched transaction import with UNWIND.
 * Parses up to 200 .md files, strips BOM & YAML frontmatter, resolves titles,
 * checks duplicate titles (case-insensitive), creates notes, and connects links/tags.
 */
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { getSession } from '../config/neo4j.js';
import {
  MAX_NOTES_PER_USER,
  MAX_TAGS_PER_NOTE,
  MAX_LINKS_PER_NOTE,
  MAX_BODY_CHARS,
  checkGlobalCapacity,
  toCount,
} from '../config/quotas.js';
import { normalizeTitle, parseNote } from '../utils/parser.js';
import { scheduleDebouncedRecompute } from './insightsService.js';

// In-memory rate limiting: max 5 imports per user per hour
const importRateLimitMap = new Map();

/**
 * Check and record an import attempt for a user.
 * @param {string} userId
 * @returns {boolean} true if allowed, false if rate limit exceeded
 */
export function checkImportRateLimit(userId) {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000; // 1 hour
  const attempts = (importRateLimitMap.get(userId) || []).filter(t => now - t < windowMs);

  if (attempts.length >= 5) {
    return false;
  }

  attempts.push(now);
  importRateLimitMap.set(userId, attempts);
  return true;
}

/**
 * Reset import rate limit (useful for testing).
 * @param {string} [userId]
 */
export function resetImportRateLimit(userId) {
  if (userId) {
    importRateLimitMap.delete(userId);
  } else {
    importRateLimitMap.clear();
  }
}

/**
 * Parse raw markdown file buffer:
 * - Validates UTF-8 encoding
 * - Strips UTF-8 BOM
 * - Strips optional YAML frontmatter while extracting title: if present
 * - Resolves title: frontmatter title -> first H1 -> filename without extension
 *
 * @param {string} originalName - Original uploaded filename
 * @param {Buffer} buffer - Raw file buffer
 * @returns {{ title: string, body: string, filename: string }}
 */
export function parseMarkdownFile(originalName, buffer) {
  const filename = path.basename(originalName);

  // Validate UTF-8 / check for binary null bytes
  const text = buffer.toString('utf8');
  if (text.includes('\0')) {
    throw new Error(`File "${filename}" contains binary data or invalid characters`);
  }

  // Strip BOM if present
  let content = text;
  if (content.charCodeAt(0) === 0xFEFF) {
    content = content.slice(1);
  }

  // Check optional YAML frontmatter at start
  let frontmatterTitle = null;
  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (fmMatch) {
    const fmText = fmMatch[1];
    content = content.slice(fmMatch[0].length);

    // Look for title: in YAML frontmatter (with optional quotes)
    const titleMatch = fmText.match(/^title:\s*(?:["'](.*)["']|(.*))$/m);
    if (titleMatch) {
      const extracted = (titleMatch[1] !== undefined ? titleMatch[1] : titleMatch[2]).trim();
      if (extracted) {
        frontmatterTitle = extracted;
      }
    }
  }

  // Priority 1: Frontmatter title
  if (frontmatterTitle) {
    return { title: frontmatterTitle, body: content, filename };
  }

  // Priority 2: First H1 markdown heading (# Heading)
  const h1Match = content.match(/^#\s+(.+)$/m);
  if (h1Match) {
    const h1Title = h1Match[1].trim();
    if (h1Title) {
      return { title: h1Title, body: content, filename };
    }
  }

  // Priority 3: Filename without extension
  const ext = path.extname(filename);
  const nameWithoutExt = filename.slice(0, -ext.length).trim();
  const title = nameWithoutExt || 'Untitled';

  return { title, body: content, filename };
}

/**
 * Execute a two-pass batched import inside a single Neo4j transaction.
 *
 * Pass 1: Create all new notes and promote any existing stubs.
 *         Skip notes whose title already exists as a non-stub note (case-insensitive).
 * Pass 2: Sync links and tags for all imported notes. Because all notes in the batch
 *         were created in Pass 1, [[links]] to notes that arrive later in the same batch
 *         resolve to real notes rather than creating stubs.
 *
 * @param {string} userId - User ID
 * @param {Array<{ originalname: string, buffer: Buffer }>} files - Uploaded files
 * @returns {Promise<{ created: number, skipped: Array<{ filename: string, title: string, reason: string }>, stubsCreated: number, errors: Array<string> }>}
 */
export async function importNotes(userId, files) {
  const capacity = await checkGlobalCapacity();
  if (capacity.exceeded) {
    return { error: 'capacity_reached', status: 503 };
  }

  const skipped = [];
  const errors = [];
  const parsedFiles = [];

  // Parse each uploaded file and check per-note size/tag/link quotas
  for (const file of files) {
    try {
      const parsed = parseMarkdownFile(file.originalname, file.buffer);
      if (parsed.body.length > MAX_BODY_CHARS) {
        errors.push({
          filename: parsed.filename,
          error: `Note body exceeds maximum of ${MAX_BODY_CHARS.toLocaleString()} characters`,
        });
        continue;
      }
      const { links, tags } = parseNote(parsed.body);
      if (tags.length > MAX_TAGS_PER_NOTE) {
        errors.push({
          filename: parsed.filename,
          error: `Note exceeds maximum of ${MAX_TAGS_PER_NOTE} tags per note`,
        });
        continue;
      }
      if (links.length > MAX_LINKS_PER_NOTE) {
        errors.push({
          filename: parsed.filename,
          error: `Note exceeds maximum of ${MAX_LINKS_PER_NOTE} outgoing links per note`,
        });
        continue;
      }
      parsedFiles.push(parsed);
    } catch (err) {
      errors.push({ filename: path.basename(file.originalname), error: err.message });
    }
  }

  if (parsedFiles.length === 0) {
    return { created: 0, skipped, stubsCreated: 0, errors };
  }

  // Deduplicate within the incoming batch: first occurrence wins
  const batchSeenNorms = new Set();
  const uniqueParsedFiles = [];

  for (const item of parsedFiles) {
    const norm = normalizeTitle(item.title);
    if (batchSeenNorms.has(norm)) {
      skipped.push({
        filename: item.filename,
        title: item.title,
        reason: 'Duplicate title in import batch',
      });
    } else {
      batchSeenNorms.add(norm);
      uniqueParsedFiles.push({ ...item, titleNorm: norm });
    }
  }

  const session = getSession('WRITE');
  const tx = session.beginTransaction();

  try {
    const now = new Date().toISOString();
    const batchTitleNorms = uniqueParsedFiles.map(f => f.titleNorm);

    // Ensure User node exists
    await tx.run(
      `MERGE (u:User {id: $userId})
       ON CREATE SET u.createdAt = datetime($now), u.updatedAt = datetime($now)`,
      { userId, now }
    );

    // Query existing notes for this user that match incoming titles
    const existingResult = await tx.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
       WHERE n.titleNorm IN $batchTitleNorms
       RETURN n.id AS id, n.titleNorm AS titleNorm, n.isStub AS isStub`,
      { userId, batchTitleNorms }
    );

    const existingMap = new Map();
    for (const record of existingResult.records) {
      existingMap.set(record.get('titleNorm'), {
        id: record.get('id'),
        isStub: record.get('isStub'),
      });
    }

    const toCreate = [];
    const toPromote = [];

    for (const item of uniqueParsedFiles) {
      const existing = existingMap.get(item.titleNorm);
      if (existing) {
        if (!existing.isStub) {
          // Already exists as a non-stub note: SKIP (never overwrite)
          skipped.push({
            filename: item.filename,
            title: item.title,
            reason: 'Note with title already exists',
          });
        } else {
          // Exists as a stub: promote to full note
          toPromote.push({
            id: existing.id,
            title: item.title,
            titleNorm: item.titleNorm,
            body: item.body || '',
          });
        }
      } else {
        // Brand new note
        toCreate.push({
          id: uuidv4(),
          title: item.title,
          titleNorm: item.titleNorm,
          body: item.body || '',
        });
      }
    }

    // Enforce per-user 1,000-note quota (counting existing notes/stubs + new notes + new stubs)
    const userNoteRes = await tx.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
       RETURN count(n) AS existingTotal, collect(n.titleNorm) AS existingNorms`,
      { userId }
    );
    const existingTotal = toCount(userNoteRes.records[0]?.get('existingTotal'));
    const knownTitleNorms = new Set(userNoteRes.records[0]?.get('existingNorms') || []);
    for (const item of toCreate) {
      knownTitleNorms.add(item.titleNorm);
    }
    const newStubNorms = new Set();
    for (const note of [...toCreate, ...toPromote]) {
      const { links } = parseNote(note.body);
      for (const linkNorm of links) {
        if (!knownTitleNorms.has(linkNorm)) {
          newStubNorms.add(linkNorm);
        }
      }
    }
    if (existingTotal + toCreate.length + newStubNorms.size > MAX_NOTES_PER_USER) {
      await tx.rollback();
      return {
        error: `Account limit reached: maximum ${MAX_NOTES_PER_USER.toLocaleString()} notes (including stubs) per user`,
        status: 403,
        code: 'QUOTA_NOTES_EXCEEDED',
      };
    }

    // ─── Pass 1: Create all new notes & promote existing stubs ───────────

    if (toPromote.length > 0) {
      await tx.run(
        `UNWIND $toPromote AS item
         MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: item.id})
         SET n.title = item.title,
             n.titleNorm = item.titleNorm,
             n.body = item.body,
             n.isStub = false,
             n.updatedAt = datetime($now)`,
        { userId, toPromote, now }
      );
    }

    if (toCreate.length > 0) {
      await tx.run(
        `MATCH (u:User {id: $userId})
         UNWIND $toCreate AS item
         CREATE (n:Note {
           id: item.id,
           title: item.title,
           titleNorm: item.titleNorm,
           body: item.body,
           isStub: false,
           seeded: false,
           createdAt: datetime($now),
           updatedAt: datetime($now)
         })
         CREATE (u)-[:OWNS]->(n)`,
        { userId, toCreate, now }
      );
    }

    // ─── Pass 2: Sync links and tags for all imported notes ─────────────
    // Both toCreate and toPromote are now full notes in the user's graph!

    const importedNotes = [...toCreate, ...toPromote];
    const linkPairs = [];
    const tagPairs = [];

    for (const note of importedNotes) {
      const { links, tags, linkTitles } = parseNote(note.body);

      // Links: build pairs
      for (const targetNorm of links) {
        linkPairs.push({
          sourceId: note.id,
          targetTitleNorm: targetNorm,
          targetOriginalTitle: linkTitles[targetNorm] || targetNorm,
          newStubId: uuidv4(),
        });
      }

      // Tags: build pairs
      for (const tag of tags) {
        tagPairs.push({
          noteId: note.id,
          tag,
        });
      }
    }

    let stubsCreated = 0;

    // Batch link creation
    if (linkPairs.length > 0) {
      const linkResult = await tx.run(
        `UNWIND $linkPairs AS pair
         MATCH (u:User {id: $userId})-[:OWNS]->(source:Note {id: pair.sourceId})
         MERGE (u)-[:OWNS]->(target:Note {titleNorm: pair.targetTitleNorm})
           ON CREATE SET target.id = pair.newStubId,
                         target.title = pair.targetOriginalTitle,
                         target.body = '',
                         target.isStub = true,
                         target.seeded = false,
                         target.createdAt = datetime($now),
                         target.updatedAt = datetime($now)
         MERGE (source)-[:LINKS_TO]->(target)
         RETURN target.id AS targetId, (target.id = pair.newStubId) AS createdStub`,
        { userId, linkPairs, now }
      );

      const createdStubIds = new Set();
      for (const record of linkResult.records) {
        if (record.get('createdStub') === true) {
          createdStubIds.add(record.get('targetId'));
        }
      }
      stubsCreated = createdStubIds.size;
    }

    // Batch tag creation
    if (tagPairs.length > 0) {
      await tx.run(
        `UNWIND $tagPairs AS pair
         MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: pair.noteId})
         MERGE (t:Tag {name: pair.tag, ownerId: $userId})
         MERGE (n)-[:TAGGED]->(t)`,
        { userId, tagPairs }
      );
    }

    await tx.commit();

    // Trigger debounced insights recompute
    scheduleDebouncedRecompute(userId);

    return {
      created: toCreate.length + toPromote.length,
      skipped,
      stubsCreated,
      errors,
    };
  } catch (err) {
    await tx.rollback();
    throw err;
  } finally {
    await session.close();
  }
}
