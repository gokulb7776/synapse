/**
 * Note service — CRUD operations with link sync, tag sync, and stub lifecycle.
 * All Cypher queries are scoped through (:User {id})-[:OWNS]->(n).
 */
import { v4 as uuidv4 } from 'uuid';
import { getSession } from '../config/neo4j.js';
import { parseNote, normalizeTitle, rewriteWikiLinks, extractSnippet } from '../utils/parser.js';
import { diffLinks, diffTags } from './linkSyncService.js';
import { scheduleDebouncedRecompute } from './insightsService.js';

/**
 * Create a new note. If a stub with the same normalized title exists, promote it.
 * In ONE transaction: upsert note, diff links, add/remove LINKS_TO, sync tags.
 */
export async function createNote(userId, { title, body, seeded = false }) {
  const session = getSession('WRITE');
  const tx = session.beginTransaction();

  try {
    const noteId = uuidv4();
    const titleNorm = normalizeTitle(title);
    const { links, tags, linkTitles } = parseNote(body || '');
    const now = new Date().toISOString();
    const isSeeded = Boolean(seeded);

    // Check if a stub exists with this normalized title for this user
    const stubResult = await tx.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {titleNorm: $titleNorm, isStub: true})
       RETURN n.id AS id`,
      { userId, titleNorm }
    );

    let actualId = noteId;
    if (stubResult.records.length > 0) {
      // Promote the stub
      actualId = stubResult.records[0].get('id');
      await tx.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: $id})
         SET n.title = $title, n.titleNorm = $titleNorm, n.body = $body,
             n.isStub = false, n.seeded = $isSeeded, n.updatedAt = datetime($now)`,
        { userId, id: actualId, title, titleNorm, body: body || '', isSeeded, now }
      );
    } else {
      // Check uniqueness: no other note with same titleNorm for this user
      const dupCheck = await tx.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {titleNorm: $titleNorm})
         RETURN n.id AS id LIMIT 1`,
        { userId, titleNorm }
      );
      if (dupCheck.records.length > 0) {
        await tx.rollback();
        await session.close();
        return { error: 'A note with this title already exists', status: 409 };
      }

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
        { userId, id: actualId, title, titleNorm, body: body || '', isSeeded, now }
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
        body: body || '',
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
       RETURN n { .id, .title, .titleNorm, .body, .isStub, .seeded } AS note,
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
    const oldLinks = record.get('oldLinks').filter(Boolean);
    const oldTags = record.get('oldTags').filter(Boolean);

    const newTitle = updates.title ?? oldNote.title;
    const newBody = updates.body ?? oldNote.body;
    const newTitleNorm = normalizeTitle(newTitle);
    const now = new Date().toISOString();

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
        await session.close();
        return { error: 'A note with this title already exists', status: 409 };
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

    // Update the note
    await tx.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: $noteId})
       SET n.title = $title, n.titleNorm = $titleNorm,
           n.body = $body, n.updatedAt = datetime($now)`,
      { userId, noteId, title: newTitle, titleNorm: newTitleNorm, body: newBody, now }
    );

    // Parse new body for links and tags
    const { links: newLinks, tags: newTags, linkTitles } = parseNote(newBody);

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
        isStub: oldNote.isStub,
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
       RETURN target.id AS id, target.titleNorm AS titleNorm`,
      { userId, noteId }
    );

    // Delete the note and all its relationships
    await tx.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {id: $noteId})
       DETACH DELETE n`,
      { userId, noteId }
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
    return { success: true };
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
