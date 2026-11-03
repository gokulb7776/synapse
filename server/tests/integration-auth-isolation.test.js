/**
 * Integration Test: Live Database Auth Isolation & Multi-user Security
 *
 * Verifies against a REAL Neo4j database instance:
 * 1. User B cannot read User A's note by ID (returns 404 / Note not found).
 * 2. User B cannot update User A's note (returns 404 / Note not found).
 * 3. User B cannot delete User A's note (returns 404 / Note not found).
 * 4. User B cannot inspect backlinks for User A's note.
 * 5. User B listing notes does not see User A's notes.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getSession, verifyConnection } from '../src/config/neo4j.js';
import {
  createNote,
  getNote,
  updateNote,
  deleteNote,
  listNotes,
  getBacklinks,
} from '../src/services/noteService.js';

const isLiveDbConfigured = Boolean(process.env.TEST_NEO4J_URI);

describe.skipIf(!isLiveDbConfigured)('Live Neo4j Auth Isolation (Multi-User)', { timeout: 15000 }, () => {
  let isDbConnected = false;
  const userAId = `test-user-a-${Date.now()}`;
  const userBId = `test-user-b-${Date.now()}`;
  let userANoteId = null;

  beforeAll(async () => {
    if (!isLiveDbConfigured) return;
    isDbConnected = await verifyConnection();
    if (!isDbConnected) {
      console.warn('⚠️ Neo4j not connected. Integration auth tests require active database credentials in TEST_NEO4J_URI.');
      return;
    }

    // Seed test users in Neo4j
    const session = getSession('WRITE');
    try {
      await session.run(
        `MERGE (a:User {id: $userAId}) SET a.email = 'userA@test.com'
         MERGE (b:User {id: $userBId}) SET b.email = 'userB@test.com'`,
        { userAId, userBId }
      );
    } finally {
      await session.close();
    }
  });

  afterAll(async () => {
    if (!isDbConnected) return;

    // Clean up test data completely
    const session = getSession('WRITE');
    try {
      await session.run(
        `MATCH (u:User) WHERE u.id IN [$userAId, $userBId]
         OPTIONAL MATCH (u)-[:OWNS]->(n:Note)
         OPTIONAL MATCH (t:Tag {ownerId: u.id})
         DETACH DELETE n, t, u`,
        { userAId, userBId }
      );
    } finally {
      await session.close();
    }
  });

  it('User A can create a private note with a link to [[Concept X]]', async () => {
    if (!isDbConnected) {
      console.log('Skipping test: No active Neo4j connection');
      return;
    }

    const res = await createNote(userAId, {
      title: 'User A Secret Strategy',
      body: 'Contains sensitive details and links to [[Concept X]]. #confidential',
    });

    expect(res.error).toBeUndefined();
    expect(res.note).toBeDefined();
    expect(res.note.title).toBe('User A Secret Strategy');
    userANoteId = res.note.id;
  });

  it('User A creates an isolated note with no links or tags -> returns links: [] and tags: []', async () => {
    if (!isDbConnected) return;

    const res = await createNote(userAId, {
      title: 'Completely Isolated Note',
      body: 'No links and no tags here.',
    });

    expect(res.error).toBeUndefined();
    expect(res.note).toBeDefined();

    const fetched = await getNote(userAId, res.note.id);
    expect(fetched.error).toBeUndefined();
    expect(fetched.note.links).toEqual([]);
    expect(fetched.note.tags).toEqual([]);
  });

  it('Rename scenario: renaming target rewrites referring note and preserves edge upon subsequent edit', async () => {
    if (!isDbConnected) return;

    // 1. Create Note A with [[Initial Target]]
    const noteA = await createNote(userAId, {
      title: 'Referencing Note A',
      body: 'I reference [[Initial Target]] in my body.',
    });
    expect(noteA.error).toBeUndefined();

    // 2. Promote or create Target note
    const targetNote = await createNote(userAId, {
      title: 'Initial Target',
      body: 'Body of the target note.',
    });
    expect(targetNote.error).toBeUndefined();
    const targetId = targetNote.note.id;

    // 3. Rename Target to "Initial Target Renamed"
    const renameRes = await updateNote(userAId, targetId, {
      title: 'Initial Target Renamed',
    });
    expect(renameRes.error).toBeUndefined();

    // 4. Verify Note A body was rewritten to [[Initial Target Renamed]]
    const fetchedA = await getNote(userAId, noteA.note.id);
    expect(fetchedA.note.body).toContain('[[Initial Target Renamed]]');

    // 5. Subsequent edit to Note A
    const editARes = await updateNote(userAId, noteA.note.id, {
      body: fetchedA.note.body + ' And some additional notes.',
    });
    expect(editARes.error).toBeUndefined();

    // 6. Verify edge still points to targetId and NO stub for "initial target" was created
    const refreshedA = await getNote(userAId, noteA.note.id);
    const linkedIds = refreshedA.note.links.map(l => l.id);
    expect(linkedIds).toContain(targetId);

    const checkStub = await getSession('READ').run(
      `MATCH (u:User {id: $userAId})-[:OWNS]->(n:Note {titleNorm: 'initial target'})
       RETURN n.id AS id`,
      { userAId }
    );
    expect(checkStub.records.length).toBe(0);
  });

  it('User B CANNOT read User A note by ID', async () => {
    if (!isDbConnected) return;

    const res = await getNote(userBId, userANoteId);
    expect(res.status).toBe(404);
    expect(res.error).toMatch(/not found/i);
    expect(res.note).toBeUndefined();
  });

  it('User B CANNOT update User A note', async () => {
    if (!isDbConnected) return;

    const res = await updateNote(userBId, userANoteId, {
      title: 'Hacked by User B',
      body: 'Compromised content',
    });

    expect(res.status).toBe(404);
    expect(res.error).toMatch(/not found/i);

    // Verify User A's note is unchanged
    const originalNote = await getNote(userAId, userANoteId);
    expect(originalNote.note.title).toBe('User A Secret Strategy');
  });

  it('User B CANNOT delete User A note', async () => {
    if (!isDbConnected) return;

    const res = await deleteNote(userBId, userANoteId);
    expect(res.status).toBe(404);
    expect(res.error).toMatch(/not found/i);

    // Verify note still exists for User A
    const originalNote = await getNote(userAId, userANoteId);
    expect(originalNote.note).toBeDefined();
    expect(originalNote.note.id).toBe(userANoteId);
  });

  it('User B CANNOT see User A note in listNotes', async () => {
    if (!isDbConnected) return;

    const res = await listNotes(userBId);
    expect(res.notes).toBeDefined();
    const leaked = res.notes.find(n => n.id === userANoteId);
    expect(leaked).toBeUndefined();
  });

  it('User B CANNOT see backlinks for User A note', async () => {
    if (!isDbConnected) return;

    const res = await getBacklinks(userBId, userANoteId);
    expect(res.status).toBe(404);
    expect(res.error).toMatch(/not found/i);
  });

  it('Stub creation preserves original casing from the first link (trimmed) with lowercase titleNorm', async () => {
    if (!isDbConnected) return;

    // Create note linking to a non-existent target with mixed casing and padding whitespace
    const parent = await createNote(userAId, {
      title: 'Note Linking to New Stub',
      body: 'Investigating [[  Quantum Supremacy Benchmarks  ]] in depth.',
    });
    expect(parent.error).toBeUndefined();

    const session = getSession('READ');
    try {
      const q = await session.run(
        `MATCH (u:User {id: $userAId})-[:OWNS]->(stub:Note {titleNorm: 'quantum supremacy benchmarks'})
         RETURN stub.title AS title, stub.titleNorm AS titleNorm, stub.isStub AS isStub`,
        { userAId }
      );
      expect(q.records.length).toBe(1);
      const stub = q.records[0];
      expect(stub.get('title')).toBe('Quantum Supremacy Benchmarks'); // original casing preserved and trimmed
      expect(stub.get('titleNorm')).toBe('quantum supremacy benchmarks'); // lowercased for matching
      expect(stub.get('isStub')).toBe(true);
    } finally {
      await session.close();
    }
  });
});
