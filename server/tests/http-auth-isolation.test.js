/**
 * HTTP-Level Auth Isolation & Route Security Tests (supertest)
 *
 * Verifies the full Express middleware + routing pipeline:
 * 1. Missing Authorization header returns 401.
 * 2. Invalid or expired token returns 401.
 * 3. User B cannot read User A's note via GET /notes/:id (returns 404).
 * 4. User B cannot update User A's note via PUT /notes/:id (returns 404).
 * 5. User B cannot delete User A's note via DELETE /notes/:id (returns 404).
 * 6. User B cannot fetch backlinks for User A's note via GET /notes/:id/backlinks (returns 404).
 * 7. User A's note remains unaltered.
 *
 * Cleans up all test data on completion.
 * Live route tests against Neo4j run when TEST_NEO4J_URI is set.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import request from 'supertest';

// Mock Firebase Admin token verification only
vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
      if (token === 'valid-token-user-a') {
        return { uid: 'http-test-user-a', email: 'usera@example.com' };
      }
      if (token === 'valid-token-user-b') {
        return { uid: 'http-test-user-b', email: 'userb@example.com' };
      }
      if (token && token.startsWith('token-for-')) {
        const uid = token.replace('token-for-', '');
        return { uid, email: `${uid}@example.com` };
      }
      throw new Error('Invalid or expired token');
    }),
  },
  default: {},
}));

import app from '../src/index.js';
import { getSession } from '../src/config/neo4j.js';

const isLiveDbConfigured = Boolean(process.env.TEST_NEO4J_URI);

describe('HTTP Route Security & Auth Middleware', () => {
  it('returns 401 when Authorization header is missing', async () => {
    const res = await request(app).get('/notes');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/missing or invalid/i);
  });

  it('returns 401 when Authorization header is not a Bearer token', async () => {
    const res = await request(app)
      .get('/notes')
      .set('Authorization', 'Basic dXNlcjpwYXNz');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/missing or invalid/i);
  });

  it('returns 401 when token is invalid or expired', async () => {
    const res = await request(app)
      .get('/notes')
      .set('Authorization', 'Bearer invalid-token-12345');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/invalid or expired/i);
  });

  it('returns 401 on /graph when Authorization header is missing', async () => {
    const res = await request(app).get('/graph');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/missing or invalid/i);
  });

  it('returns 401 on /tags when Authorization header is missing', async () => {
    const res = await request(app).get('/tags');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/missing or invalid/i);
  });
});

describe.skipIf(!isLiveDbConfigured)('HTTP-Level Multi-User Isolation (Live Database)', { timeout: 15000 }, () => {
  let userANoteId = null;

  afterAll(async () => {
    if (!isLiveDbConfigured) return;
    const session = getSession('WRITE');
    try {
      await session.run(
        `MATCH (u:User) WHERE u.id IN ['http-test-user-a', 'http-test-user-b'] OR u.id STARTS WITH 'test-upsert-' OR u.id STARTS WITH 'test-user-a-bulk-' OR u.id STARTS WITH 'test-user-b-bulk-'
         OPTIONAL MATCH (u)-[:OWNS]->(n:Note)
         OPTIONAL MATCH (t:Tag {ownerId: u.id})
         DETACH DELETE n, t, u`
      );
    } finally {
      await session.close();
    }
  });

  it('User A creates a note via POST /notes', async () => {
    const res = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer valid-token-user-a')
      .send({
        title: 'User A Private Note',
        body: 'Confidential thoughts linking to [[Strategy]]. #alpha',
      });

    expect(res.status).toBe(201);
    expect(res.body.id).toBeDefined();
    expect(res.body.title).toBe('User A Private Note');
    userANoteId = res.body.id;
  });

  it('User B gets 404 when requesting User A note via GET /notes/:id', async () => {
    const res = await request(app)
      .get(`/notes/${userANoteId}`)
      .set('Authorization', 'Bearer valid-token-user-b');

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });

  it('User B gets 404 when updating User A note via PUT /notes/:id', async () => {
    const res = await request(app)
      .put(`/notes/${userANoteId}`)
      .set('Authorization', 'Bearer valid-token-user-b')
      .send({
        title: 'Tampered Title',
        body: 'Overwritten body',
      });

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });

  it('User B gets 404 when deleting User A note via DELETE /notes/:id', async () => {
    const res = await request(app)
      .delete(`/notes/${userANoteId}`)
      .set('Authorization', 'Bearer valid-token-user-b');

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });

  it('User B gets 404 when fetching backlinks for User A note via GET /notes/:id/backlinks', async () => {
    const res = await request(app)
      .get(`/notes/${userANoteId}/backlinks`)
      .set('Authorization', 'Bearer valid-token-user-b');

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });

  it('User B gets 404 on /graph with center=userANoteId', async () => {
    const res = await request(app)
      .get(`/graph?center=${userANoteId}`)
      .set('Authorization', 'Bearer valid-token-user-b');

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });

  it('User B never sees User A nodes, edges or tags via GET /graph and GET /tags', async () => {
    // Check User B graph (must not contain User A note or edges)
    const graphRes = await request(app)
      .get('/graph')
      .set('Authorization', 'Bearer valid-token-user-b');

    expect(graphRes.status).toBe(200);
    expect(graphRes.body.nodes).toEqual([]);
    expect(graphRes.body.edges).toEqual([]);

    // Check User B tags (must not contain User A tags like #alpha)
    const tagsRes = await request(app)
      .get('/tags')
      .set('Authorization', 'Bearer valid-token-user-b');

    expect(tagsRes.status).toBe(200);
    expect(tagsRes.body).toEqual([]);
  });

  it('User A can successfully fetch their own note via GET /notes/:id', async () => {
    const res = await request(app)
      .get(`/notes/${userANoteId}`)
      .set('Authorization', 'Bearer valid-token-user-a');

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('User A Private Note');
    expect(res.body.body).toContain('Confidential thoughts');
  });

  it('POST and PUT /notes ignore seeded:true in payload (Zod strips unknown keys)', async () => {
    const postRes = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer valid-token-user-a')
      .send({
        title: 'User Note Attempting Seed Flag',
        body: 'Payload includes seeded: true which must be stripped',
        seeded: true,
      });

    expect(postRes.status).toBe(201);
    expect(postRes.body.seeded).toBe(false);

    const session = getSession('READ');
    try {
      const q = await session.run(
        `MATCH (u:User {id: 'http-test-user-a'})-[:OWNS]->(n:Note {id: $id})
         RETURN n.seeded AS seeded`,
        { id: postRes.body.id }
      );
      expect(q.records[0].get('seeded')).toBe(false);
    } finally {
      await session.close();
    }

    const putRes = await request(app)
      .put(`/notes/${postRes.body.id}`)
      .set('Authorization', 'Bearer valid-token-user-a')
      .send({
        title: 'User Note Updated With Seed Flag',
        seeded: true,
      });

    expect(putRes.status).toBe(200);
    expect(putRes.body.seeded).toBe(false);
  });

  it('auth middleware upserts User with MERGE on id (seed note first, then first login sets email with 1 User node)', async () => {
    const { createNote } = await import('../src/services/noteService.js');
    const uidX = `test-upsert-${Date.now()}`;

    // 1. Seed a note directly for uidX without prior User login / email
    const seededNote = await createNote(uidX, {
      title: 'Seeded Note Before First Login',
      body: 'Note body created prior to user authentication',
    });
    expect(seededNote.note).toBeDefined();

    // 2. Simulate first login by uidX via HTTP request with auth token carrying email
    const res = await request(app)
      .get('/notes')
      .set('Authorization', `Bearer token-for-${uidX}`);

    expect(res.status).toBe(200);

    // 3. Verify exactly one User node exists in Neo4j with the login email
    const session = getSession('READ');
    try {
      const q = await session.run(
        `MATCH (u:User {id: $uidX})
         RETURN count(u) AS userCount, u.email AS email`,
        { uidX }
      );
      expect(q.records.length).toBe(1);
      expect(q.records[0].get('userCount').toNumber()).toBe(1);
      expect(q.records[0].get('email')).toBe(`${uidX}@example.com`);
    } finally {
      await session.close();
    }
  });

  it('user B owns 50 notes and user A calls GET /graph and GET /tags and receives strictly isolated counts', async () => {
    const { createNote } = await import('../src/services/noteService.js');
    const bulkUserA = `test-user-a-bulk-${Date.now()}`;
    const bulkUserB = `test-user-b-bulk-${Date.now()}`;

    // User A owns 2 notes with #tagA
    const noteA1 = await createNote(bulkUserA, {
      title: 'User A Knowledge 1',
      body: 'Contains #tagA and links to [[User A Knowledge 2]]',
    });
    const noteA2 = await createNote(bulkUserA, {
      title: 'User A Knowledge 2',
      body: 'Contains #tagA as well',
    });
    expect(noteA1.note).toBeDefined();
    expect(noteA2.note).toBeDefined();

    // User B owns 50 notes with #tagB and internal links
    for (let i = 1; i <= 50; i++) {
      const nextI = (i % 50) + 1;
      await createNote(bulkUserB, {
        title: `User B Bulk Note ${i}`,
        body: `Note ${i} content tagged with #tagB linking to [[User B Bulk Note ${nextI}]]`,
      });
    }

    // User A calls GET /graph
    const graphRes = await request(app)
      .get('/graph')
      .set('Authorization', `Bearer token-for-${bulkUserA}`);

    expect(graphRes.status).toBe(200);
    expect(graphRes.body.nodes).toHaveLength(2);
    expect(graphRes.body.edges).toHaveLength(1);
    const returnedIds = new Set(graphRes.body.nodes.map(n => n.id));
    expect(returnedIds.has(noteA1.note.id)).toBe(true);
    expect(returnedIds.has(noteA2.note.id)).toBe(true);
    expect(graphRes.body.truncated).toBe(false);

    // User A calls GET /tags
    const tagsRes = await request(app)
      .get('/tags')
      .set('Authorization', `Bearer token-for-${bulkUserA}`);

    expect(tagsRes.status).toBe(200);
    expect(tagsRes.body).toEqual([{ name: 'taga', count: 2 }]);
  });
});
