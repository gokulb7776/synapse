/**
 * Note service — CRUD operations with link sync, tag sync, and stub lifecycle.
 * All Cypher queries are scoped through (:User {id})-[:OWNS]->(n).
 */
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
import { parseNote, normalizeTitle, rewriteWikiLinks, extractSnippet } from '../utils/parser.js';
import { diffLinks, diffTags } from './linkSyncService.js';
import { scheduleDebouncedRecompute } from './insightsService.js';

function validateNoteContentLimits(body, links, tags) {
  if (typeof body === 'string' && body.length > MAX_BODY_CHARS) {
    return {
      error: `Note body exceeds maximum of ${MAX_BODY_CHARS.toLocaleString()} characters`,
      status: 400,
      code: 'QUOTA_BODY_EXCEEDED',
    };
  }
  if (tags.length > MAX_TAGS_PER_NOTE) {
    return {
      error: `Note exceeds maximum of ${MAX_TAGS_PER_NOTE} tags per note`,
      status: 400,
      code: 'QUOTA_TAGS_EXCEEDED',
    };
  }
  if (links.length > MAX_LINKS_PER_NOTE) {
    return {
      error: `Note exceeds maximum of ${MAX_LINKS_PER_NOTE} outgoing links per note`,
      status: 400,
      code: 'QUOTA_LINKS_EXCEEDED',
    };
  }
  return null;
}

/**
 * Create a new note. If a stub with the same normalized title exists, promote it.
 * In ONE transaction: upsert note, diff links, add/remove LINKS_TO, sync tags.
 */
export async function createNote(userId, { title, body, seeded = false }) {
  const safeBody = body || '';
  const { links, tags, linkTitles } = parseNote(safeBody);

  const limitViolation = validateNoteContentLimits(safeBody, links, tags);
  if (limitViolation) {
    return limitViolation;
  }

  const capacity = await checkGlobalCapacity();
  if (capacity.exceeded) {
    return { error: 'capacity_reached', status: 503 };
  }

  const session = getSession('WRITE');
  const tx = session.beginTransaction();

  try {
    const noteId = uuidv4();
    const titleNorm = normalizeTitle(title);
    const now = new Date().toISOString();
    const isSeeded = Boolean(seeded);

    // Check if a stub exists with this normalized title for this user
    const stubResult = await tx.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {titleNorm: $titleNorm, isStub: true})
       RETURN n.id AS id`,
      { userId, titleNorm }
    );

    const isPromotingStub = stubResult.records.length > 0;

    if (!isPromotingStub) {
      // Check uniqueness: no other note with same titleNorm for this user
      const dupCheck = await tx.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {titleNorm: $titleNorm})
         RETURN n.id AS id LIMIT 1`,
        { userId, titleNorm }
      );
      if (dupCheck.records.length > 0) {
        await tx.rollback();
        return { error: 'A note with this title already exists', status: 409, code: 'DUPLICATE_TITLE' };
      }
    }

    // Enforce per-user note quota (including stubs and any new stubs this note creates)
    const countRes = await tx.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
       RETURN count(n) AS totalCount,
              [x IN collect(n.titleNorm) WHERE x IN $links] AS existingLinkTargets`,
      { userId, links }
    );
    const currentTotal = toCount(countRes.records[0]?.get('totalCount'));
    const existingTargets = new Set(countRes.records[0]?.get('existingLinkTargets') || []);
    const selfCreatedStubs = links.filter((l) => l !== titleNorm && !existingTargets.has(l)).length;
    const netAdded = (isPromotingStub ? 0 : 1) + selfCreatedStubs;

    if (currentTotal + netAdded > MAX_NOTES_PER_USER) {
      await tx.rollback();
      return {
        error: `Account limit reached: maximum ${MAX_NOTES_PER_USER.toLocaleString()} notes (including stubs) per user`,
        status: 403,
        code: 'QUOTA_NOTES_EXCEEDED',
      };
    }

    let actualId = noteId;
    if (isPromotingStub) {
      // Promote the stub
      actualId = stubResult.records[0].get('id');
      await tx.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: $id})
         SET n.title = $title, n.titleNorm = $titleNorm, n.body = $body,
             n.isStub = false, n.seeded = $isSeeded, n.updatedAt = datetime($now)`,
        { userId, id: actualId, title, titleNorm, body: safeBody, isSeeded, now }
      );
    } else {
      // Create the note and OWNS relationship (ensuring user node exists)
      await tx.run(
        `MERGE (u:User {id: $userId})
         ON CREATE SET u.createdAt = datetime($now), u.updatedAt = datetime($now)
         CREATE (n:Note {
           id: $id, title: $title, titleNorm: $titleNorm,
           body: $body, isStub: false, seeded: $isSeeded,
           createdAt: datetime($now), updatedAt: datetime($now)
         })
         CREATE (u)-[:OWNS]->(n)`,
        { userId, id: actualId, title, titleNorm, body: safeBody, isSeeded, now }
      );
    }

    // Sync links: create LINKS_TO edges and stub notes for missing targets
    await syncLinks(tx, userId, actualId, [], links, isSeeded, linkTitles);

    // Sync tags
    await syncTags(tx, userId, actualId, [], tags, isSeeded);

    await tx.commit();

    scheduleDebouncedRecompute(userId);

    return {
      note: {
        id: actualId,
        title,
        titleNorm,
        body: safeBody,
        isStub: false,
        seeded: isSeeded,
        createdAt: now,
        updatedAt: now,
      },
    };
  } catch (err) {
    await tx.rollback();
    throw err;
  } finally {
    await session.close();
  }
}

/**
 * Get a single note by ID (must be owned by userId).
 */
export async function getNote(userId, noteId) {
  const session = getSession('READ');
  try {
    const result = await session.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: $noteId})
       OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
       OPTIONAL MATCH (n)-[:LINKS_TO]->(linked:Note)
       WITH n,
            [t IN collect(DISTINCT t) WHERE t IS NOT NULL | t.name] AS tags,
            [x IN collect(DISTINCT linked) WHERE x IS NOT NULL | {id: x.id, title: x.title, isStub: x.isStub}] AS links
       RETURN n {
         .id, .title, .titleNorm, .body, .isStub,
         .createdAt, .updatedAt,
         tags: tags,
         links: links
       } AS note`,
      { userId, noteId }
    );

    if (result.records.length === 0) {
      return { error: 'Note not found', status: 404 };
    }

    const note = result.records[0].get('note');
    return { note: formatNote(note) };
  } finally {
    await session.close();
  }
}

/**
 * List all notes for a user (with pagination).
 */
export async function listNotes(userId, { limit = 50, offset = 0, includeStubs = false } = {}) {
  const session = getSession('READ');
  try {
    const stubFilter = includeStubs ? '' : 'AND n.isStub = false';
    const result = await session.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
       WHERE true ${stubFilter}
       OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
       WITH n, [t IN collect(DISTINCT t) WHERE t IS NOT NULL | t.name] AS tags
       RETURN n { .id, .title, .titleNorm, .isStub, .createdAt, .updatedAt, tags: tags } AS note
       ORDER BY n.updatedAt DESC
       SKIP toInteger($offset) LIMIT toInteger($limit)`,
      { userId, offset: parseInt(offset), limit: parseInt(limit) }
    );

    const notes = result.records.map(r => formatNote(r.get('note')));

    // Get total count
    const countResult = await session.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
       WHERE true ${stubFilter}
       RETURN count(n) AS total`,
      { userId }
    );
    const total = countResult.records[0]?.get('total')?.toNumber?.() ?? 0;

    return { notes, total };
  } finally {
    await session.close();
  }
}

/**
 * Update a note. Reparse body, diff old vs new links/tags, sync in one transaction.
 */
export async function updateNote(userId, noteId, updates) {
  const session = getSession('WRITE');
  const tx = session.beginTransaction();

  try {
    // Fetch current note (must be owned by user)
    const current = await tx.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: $noteId})
       OPTIONAL MATCH (n)-[:LINKS_TO]->(linked:Note)
       OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
       WITH n,
            [x IN collect(DISTINCT linked) WHERE x IS NOT NULL | x.titleNorm] AS oldLinks,
            [t IN collect(DISTINCT t) WHERE t IS NOT NULL | t.name] AS oldTags
       RETURN n { .id, .title, .titleNorm, .body, .isStub, .seeded, .updatedAt } AS note,
              oldLinks, oldTags`,
      { userId, noteId }
    );

    if (current.records.length === 0) {
      await tx.rollback();
      await session.close();
      return { error: 'Note not found', status: 404 };
    }

    const record = current.records[0];
    const oldNote = record.get('note');
    const oldUpdatedAt = oldNote.updatedAt?.toString?.() ?? oldNote.updatedAt ?? null;
    const oldLinks = record.get('oldLinks').filter(Boolean);
    const oldTags = record.get('oldTags').filter(Boolean);

    // Optimistic concurrency check: reject stale tab overwrites with 409 unless force=true
    if (updates.expectedUpdatedAt && !updates.force && oldUpdatedAt) {
      const expectedMs = Date.parse(updates.expectedUpdatedAt);
      const actualMs = Date.parse(oldUpdatedAt);
      const mismatch =
        Number.isFinite(expectedMs) && Number.isFinite(actualMs)
          ? expectedMs !== actualMs
          : String(updates.expectedUpdatedAt) !== String(oldUpdatedAt);

      if (mismatch) {
        await tx.rollback();
        return {
          error: 'This note was changed elsewhere since you opened it.',
          status: 409,
          code: 'NOTE_CONFLICT',
          currentNote: {
            ...oldNote,
            updatedAt: oldUpdatedAt,
          },
        };
      }
    }

    const newTitle = (updates.title ?? oldNote.title).trim();
    const newBody = updates.body ?? oldNote.body;
    const newTitleNorm = normalizeTitle(newTitle);
    const now = new Date().toISOString();

    // Parse and validate per-note body/tag/link limits before applying mutations
    const { links: newLinks, tags: newTags, linkTitles } = parseNote(newBody);
    const limitViolation = validateNoteContentLimits(newBody, newLinks, newTags);
    if (limitViolation) {
      await tx.rollback();
      return limitViolation;
    }

    // Check per-user 1,000-note cap if new stub targets would be created
    const addedLinkTargets = newLinks.filter((l) => !oldLinks.includes(l) && l !== newTitleNorm);
    if (addedLinkTargets.length > 0) {
      const capRes = await tx.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
         RETURN count(n) AS totalCount,
                [x IN collect(n.titleNorm) WHERE x IN $addedLinkTargets] AS existingTargets`,
        { userId, addedLinkTargets }
      );
      const currentTotal = toCount(capRes.records[0]?.get('totalCount'));
      const existingSet = new Set(capRes.records[0]?.get('existingTargets') || []);
      const newStubs = addedLinkTargets.filter((l) => !existingSet.has(l)).length;
      if (currentTotal + newStubs > MAX_NOTES_PER_USER) {
        await tx.rollback();
        return {
          error: `Account limit reached: maximum ${MAX_NOTES_PER_USER.toLocaleString()} notes (including stubs) per user`,
          status: 403,
          code: 'QUOTA_NOTES_EXCEEDED',
        };
      }
    }

    // If title changed, check for uniqueness and cascade rename to backlinking notes
    if (newTitleNorm !== oldNote.titleNorm) {
      const dupCheck = await tx.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {titleNorm: $titleNorm})
         WHERE n.id <> $noteId
         RETURN n.id AS id LIMIT 1`,
        { userId, titleNorm: newTitleNorm, noteId }
      );
      if (dupCheck.records.length > 0) {
        await tx.rollback();
        return { error: 'A note with this title already exists', status: 409, code: 'DUPLICATE_TITLE' };
      }

      // Rewrite [[Old Title]] to [[New Title]] in all notes owned by the user linking to this note
      const backlinkNotes = await tx.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(source:Note)-[:LINKS_TO]->(target:Note {id: $noteId})
         RETURN source.id AS id, source.body AS body`,
        { userId, noteId }
      );

      for (const record of backlinkNotes.records) {
        const sourceId = record.get('id');
        const sourceBody = record.get('body') || '';
        const rewritten = rewriteWikiLinks(sourceBody, oldNote.title, newTitle);
        if (rewritten !== sourceBody) {
          await tx.run(
            `MATCH (u:User {id: $userId})-[:OWNS]->(s:Note {id: $sourceId})
             SET s.body = $rewritten, s.updatedAt = datetime($now)`,
            { userId, sourceId, rewritten, now }
          );
        }
      }
    }

    // Update the note (and promote stub if edited directly)
    await tx.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: $noteId})
       SET n.title = $title, n.titleNorm = $titleNorm,
           n.body = $body, n.isStub = false, n.updatedAt = datetime($now)`,
      { userId, noteId, title: newTitle, titleNorm: newTitleNorm, body: newBody, now }
    );

    // Sync links (diff and update)
    await syncLinks(tx, userId, noteId, oldLinks, newLinks, Boolean(oldNote.seeded), linkTitles);

    // Sync tags (diff and update)
    await syncTags(tx, userId, noteId, oldTags, newTags);

    await tx.commit();

    scheduleDebouncedRecompute(userId);

    return {
      note: {
        id: noteId,
        title: newTitle,
        titleNorm: newTitleNorm,
        body: newBody,
        isStub: false,
        seeded: Boolean(oldNote.seeded),
        updatedAt: now,
      },
    };
  } catch (err) {
    await tx.rollback();
    throw err;
  } finally {
    await session.close();
  }
}

/**
 * Delete a note. Also cleans up orphaned stubs.
 */
export async function deleteNote(userId, noteId) {
  const session = getSession('WRITE');
  const tx = session.beginTransaction();

  try {
    // Verify ownership
    const check = await tx.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: $noteId})
       RETURN n.id AS id`,
      { userId, noteId }
    );

    if (check.records.length === 0) {
      await tx.rollback();
      await session.close();
      return { error: 'Note not found', status: 404 };
    }

    // Find stubs that this note links to (for cleanup after deletion)
    const stubTargets = await tx.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: $noteId})-[:LINKS_TO]->(target:Note {isStub: true})
       WHERE target.id <> $noteId
       RETURN target.id AS id, target.titleNorm AS titleNorm`,
      { userId, noteId }
    );

    // Check if any OTHER note owned by this user still links to this note
    const incomingRes = await tx.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(other:Note)-[:LINKS_TO]->(n:Note {id: $noteId})
       WHERE other.id <> $noteId
       RETURN count(other) AS incomingCount`,
      { userId, noteId }
    );
    const incomingCount = toCount(incomingRes.records[0]?.get('incomingCount'));
    let convertedToStub = false;

    if (incomingCount > 0) {
      // Preserve incoming links by demoting the deleted note into a stub (see DECISIONS D18)
      const now = new Date().toISOString();
      await tx.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: $noteId})
         OPTIONAL MATCH (n)-[l:LINKS_TO]->()
         OPTIONAL MATCH (n)-[t:TAGGED]->()
         DELETE l, t
         SET n.isStub = true, n.body = '', n.seeded = false,
             n.pageRank = null, n.communityId = null,
             n.updatedAt = datetime($now)`,
        { userId, noteId, now }
      );
      convertedToStub = true;
    } else {
      // Delete the note and all its relationships
      await tx.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: $noteId})
         DETACH DELETE n`,
        { userId, noteId }
      );
    }

    // Clean up orphaned tags for this user
    await tx.run(
      `MATCH (t:Tag {ownerId: $userId})
       WHERE NOT exists { ()-[:TAGGED]->(t) }
       DELETE t`,
      { userId }
    );

    // Clean up orphaned stubs: if a stub has no more incoming LINKS_TO and is still empty
    for (const record of stubTargets.records) {
      const stubId = record.get('id');
      await tx.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(stub:Note {id: $stubId, isStub: true})
         WHERE NOT exists { (stub)<-[:LINKS_TO]-() }
               AND (stub.body IS NULL OR stub.body = '')
         DETACH DELETE stub`,
        { userId, stubId }
      );
    }

    await tx.commit();
    scheduleDebouncedRecompute(userId);
    return { success: true, convertedToStub };
  } catch (err) {
    await tx.rollback();
    throw err;
  } finally {
    await session.close();
  }
}

/**
 * Get backlinks for a note (notes that link TO this note).
 */
export async function getBacklinks(userId, noteId) {
  const session = getSession('READ');
  try {
    // Verify ownership
    const check = await session.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: $noteId})
       RETURN n.id AS id, n.title AS title`,
      { userId, noteId }
    );
    if (check.records.length === 0) {
      return { error: 'Note not found', status: 404 };
    }
    const targetTitle = check.records[0].get('title');

    const result = await session.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(source:Note)-[:LINKS_TO]->(n:Note {id: $noteId})
       RETURN source { .id, .title, .isStub, .updatedAt, .body } AS note
       ORDER BY source.updatedAt DESC`,
      { userId, noteId }
    );

    const backlinks = result.records.map(r => {
      const note = r.get('note');
      const snippet = extractSnippet(note.body, targetTitle);
      return {
        id: note.id,
        title: note.title,
        isStub: Boolean(note.isStub),
        updatedAt: note.updatedAt ? (typeof note.updatedAt.toString === 'function' ? note.updatedAt.toString() : note.updatedAt) : null,
        snippet,
      };
    });
    return { backlinks };
  } finally {
    await session.close();
  }
}

// ─── Internal helpers ─────────────────────────────────────────────

/**
 * Sync LINKS_TO edges. Creates stubs for missing targets.
 * Works within an existing transaction.
 */
async function syncLinks(tx, userId, noteId, oldLinks, newLinks, seeded = false, linkTitles = {}) {
  const { toAdd, toRemove } = diffLinks(oldLinks, newLinks);
  const isSeeded = Boolean(seeded);

  // Remove old links
  if (toRemove.length > 0) {
    await tx.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(source:Note {id: $noteId})-[r:LINKS_TO]->(target:Note)
       WHERE target.titleNorm IN $toRemove
       DELETE r`,
      { userId, noteId, toRemove }
    );

    // Clean up stubs that lost their last incoming link
    for (const titleNorm of toRemove) {
      await tx.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(stub:Note {titleNorm: $titleNorm, isStub: true})
         WHERE NOT exists { (stub)<-[:LINKS_TO]-() }
               AND (stub.body IS NULL OR stub.body = '')
         DETACH DELETE stub`,
        { userId, titleNorm }
      );
    }
  }

  // Add new links (create stubs for missing targets, storing original casing from the first link)
  if (toAdd.length > 0) {
    for (const titleNorm of toAdd) {
      const originalTitle = (linkTitles && linkTitles[titleNorm]) ? linkTitles[titleNorm] : titleNorm;
      await tx.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(source:Note {id: $sourceId})
         MERGE (u)-[:OWNS]->(target:Note {titleNorm: $titleNorm})
           ON CREATE SET target.id = $newId, target.title = $title,
                         target.body = '', target.isStub = true,
                         target.seeded = $isSeeded,
                         target.createdAt = datetime(), target.updatedAt = datetime()
         MERGE (source)-[:LINKS_TO]->(target)`,
        { userId, sourceId: noteId, titleNorm, title: originalTitle, newId: uuidv4(), isSeeded }
      );
    }
  }
}

/**
 * Sync TAGGED edges. Creates tag nodes if needed (scoped by ownerId).
 */
async function syncTags(tx, userId, noteId, oldTags, newTags, seeded = false) {
  const { toAdd, toRemove } = diffTags(oldTags, newTags);
  const isSeeded = Boolean(seeded);

  // Remove old tags
  if (toRemove.length > 0) {
    await tx.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: $noteId})-[r:TAGGED]->(t:Tag)
       WHERE t.name IN $toRemove AND t.ownerId = $userId
       DELETE r`,
      { userId, noteId, toRemove }
    );

    // Clean up orphaned tag nodes (no notes tagged with them)
    await tx.run(
      `MATCH (t:Tag {ownerId: $userId})
       WHERE t.name IN $toRemove AND NOT exists { ()-[:TAGGED]->(t) }
       DELETE t`,
      { userId, toRemove }
    );
  }

  // Add new tags
  if (toAdd.length > 0) {
    for (const tagName of toAdd) {
      await tx.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: $noteId})
         MERGE (t:Tag {name: $tagName, ownerId: $userId})
           ON CREATE SET t.seeded = $isSeeded
         MERGE (n)-[:TAGGED]->(t)`,
        { userId, noteId, tagName, isSeeded }
      );
    }
  }
}

/**
 * Format a Neo4j note record to a plain object.
 */
function formatNote(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    title: raw.title,
    titleNorm: raw.titleNorm,
    body: raw.body,
    isStub: raw.isStub ?? false,
    seeded: raw.seeded ?? false,
    createdAt: raw.createdAt?.toString?.() ?? raw.createdAt,
    updatedAt: raw.updatedAt?.toString?.() ?? raw.updatedAt,
    tags: (raw.tags ?? []).filter(Boolean),
    links: (raw.links ?? []).filter(l => l && l.id),
  };
}
