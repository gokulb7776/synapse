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
        `MATCH (u:User) WHERE u.id IN ['http-test-user-a', 'http-test-user-b']
         OPTIONAL MATCH (u)-[:OWNS]->(n:Note)
         OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
         DETACH DELETE n, u`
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
});
