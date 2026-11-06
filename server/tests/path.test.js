/**
 * HTTP-Level Tests for GET /path (supertest)
 * Tests shortest path, from==to, unknown ids (404), >10 hops, and two-user isolation.
 */
import { describe, it, expect, vi, afterAll } from 'vitest';
import request from 'supertest';

// Mock Firebase Admin token verification
vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
      if (token === 'token-path-user-a') {
        return { uid: 'path-user-a', email: 'path-a@example.com' };
      }
      if (token === 'token-path-user-b') {
        return { uid: 'path-user-b', email: 'path-b@example.com' };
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
import { createNote } from '../src/services/noteService.js';

const isLiveDbConfigured = Boolean(process.env.TEST_NEO4J_URI);

describe('GET /path route validation & auth', () => {
  it('returns 401 without auth header', async () => {
    const res = await request(app).get('/path?from=abc&to=def');
    expect(res.status).toBe(401);
  });

  it('returns 400 when from or to is missing', async () => {
    const res1 = await request(app)
      .get('/path?from=abc')
      .set('Authorization', 'Bearer token-path-user-a');
    expect(res1.status).toBe(400);

    const res2 = await request(app)
      .get('/path?to=def')
      .set('Authorization', 'Bearer token-path-user-a');
    expect(res2.status).toBe(400);
  });

  it('returns 400 when from or to is whitespace/empty', async () => {
    const res = await request(app)
      .get('/path?from=%20&to=def')
      .set('Authorization', 'Bearer token-path-user-a');
    expect(res.status).toBe(400);
  });
});

describe.skipIf(!isLiveDbConfigured)('GET /path live shortest path & isolation', { timeout: 25000 }, () => {
  const userA = 'path-user-a';
  const userB = 'path-user-b';

  let noteA1, noteA2, noteA3;
  let isolatedNoteA;
  let userBNote;

  afterAll(async () => {
    if (!isLiveDbConfigured) return;
    const session = getSession('WRITE');
    try {
      await session.run(
        `MATCH (u:User) WHERE u.id IN ['path-user-a', 'path-user-b'] OR u.id STARTS WITH 'path-long-'
         OPTIONAL MATCH (u)-[:OWNS]->(n:Note)
         OPTIONAL MATCH (t:Tag {ownerId: u.id})
         DETACH DELETE n, t, u`
      );
    } finally {
      await session.close();
    }
  });

  it('setup notes for User A and User B', async () => {
    // User A notes: A1 -> A2 -> A3
    const resA3 = await createNote(userA, {
      title: 'Path Target Note',
      body: 'Endpoint of user A path with [[Stub Destination]].',
    });
    noteA3 = resA3.note;

    const resA2 = await createNote(userA, {
      title: 'Path Intermediate Note',
      body: 'Middle step linking to [[Path Target Note]].',
    });
    noteA2 = resA2.note;

    const resA1 = await createNote(userA, {
      title: 'Path Source Note',
      body: 'Start step linking to [[Path Intermediate Note]].',
    });
    noteA1 = resA1.note;

    // User A isolated note (no links)
    const resIso = await createNote(userA, {
      title: 'Isolated Note A',
      body: 'No links anywhere.',
    });
    isolatedNoteA = resIso.note;

    // User B note
    const resB = await createNote(userB, {
      title: 'User B Secret Note',
      body: 'Private to user B.',
    });
    userBNote = resB.note;
  });

  it('returns 404 for unknown note IDs', async () => {
    const res = await request(app)
      .get(`/path?from=00000000-0000-0000-0000-000000000000&to=${noteA1.id}`)
      .set('Authorization', 'Bearer token-path-user-a');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });

  it('returns 404 when User B queries User A notes (cannot discover existence)', async () => {
    const res = await request(app)
      .get(`/path?from=${noteA1.id}&to=${userBNote.id}`)
      .set('Authorization', 'Bearer token-path-user-b');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);

    const resReverse = await request(app)
      .get(`/path?from=${userBNote.id}&to=${noteA1.id}`)
      .set('Authorization', 'Bearer token-path-user-b');
    expect(resReverse.status).toBe(404);
    expect(resReverse.body.error).toMatch(/not found/i);
  });

  it('handles from === to when note exists', async () => {
    const res = await request(app)
      .get(`/path?from=${noteA1.id}&to=${noteA1.id}`)
      .set('Authorization', 'Bearer token-path-user-a');

    expect(res.status).toBe(200);
    expect(res.body.found).toBe(true);
    expect(res.body.nodes).toHaveLength(1);
    expect(res.body.nodes[0].id).toBe(noteA1.id);
    expect(res.body.nodes[0].title).toBe('Path Source Note');
    expect(res.body.nodes[0].isStub).toBe(false);
    expect(res.body.edges).toEqual([]);
  });

  it('returns 404 when from === to for non-existent or other user note', async () => {
    const res = await request(app)
      .get(`/path?from=${noteA1.id}&to=${noteA1.id}`)
      .set('Authorization', 'Bearer token-path-user-b');

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });

  it('finds forward path (A1 -> A2 -> A3) with ordered nodes and edges', async () => {
    const res = await request(app)
      .get(`/path?from=${noteA1.id}&to=${noteA3.id}`)
      .set('Authorization', 'Bearer token-path-user-a');

    expect(res.status).toBe(200);
    expect(res.body.found).toBe(true);
    expect(res.body.nodes).toHaveLength(3);
    expect(res.body.nodes[0].id).toBe(noteA1.id);
    expect(res.body.nodes[1].id).toBe(noteA2.id);
    expect(res.body.nodes[2].id).toBe(noteA3.id);
    expect(res.body.edges).toHaveLength(2);
  });

  it('finds reverse path over undirected LINKS_TO (A3 -> A1)', async () => {
    const res = await request(app)
      .get(`/path?from=${noteA3.id}&to=${noteA1.id}`)
      .set('Authorization', 'Bearer token-path-user-a');

    expect(res.status).toBe(200);
    expect(res.body.found).toBe(true);
    expect(res.body.nodes).toHaveLength(3);
    expect(res.body.nodes[0].id).toBe(noteA3.id);
    expect(res.body.nodes[1].id).toBe(noteA2.id);
    expect(res.body.nodes[2].id).toBe(noteA1.id);
    expect(res.body.edges).toHaveLength(2);
  });

  it('includes stub note in path and marks isStub: true', async () => {
    // Find the stub note created for [[Stub Destination]]
    const session = getSession('READ');
    let stubId;
    try {
      const q = await session.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(s:Note {title: 'Stub Destination'})
         RETURN s.id AS id, s.isStub AS isStub`,
        { userId: userA }
      );
      stubId = q.records[0].get('id');
      expect(q.records[0].get('isStub')).toBe(true);
    } finally {
      await session.close();
    }

    const res = await request(app)
      .get(`/path?from=${noteA1.id}&to=${stubId}`)
      .set('Authorization', 'Bearer token-path-user-a');

    expect(res.status).toBe(200);
    expect(res.body.found).toBe(true);
    expect(res.body.nodes).toHaveLength(4);
    expect(res.body.nodes[3].id).toBe(stubId);
    expect(res.body.nodes[3].isStub).toBe(true);
  });

  it('returns { found: false } when no path exists between disconnected notes', async () => {
    const res = await request(app)
      .get(`/path?from=${noteA1.id}&to=${isolatedNoteA.id}`)
      .set('Authorization', 'Bearer token-path-user-a');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ found: false });
  });

  it('returns { found: false } when path is longer than 10 hops', async () => {
    const longUser = `path-long-${Date.now()}`;
    // Create chain of 12 notes (11 hops: 0 -> 1 -> 2 -> ... -> 11)
    const notes = [];
    for (let i = 0; i < 12; i++) {
      const link = i < 11 ? ` Links to [[Chain Node ${i + 1}]].` : '';
      const r = await createNote(longUser, {
        title: `Chain Node ${i}`,
        body: `Chain note ${i}.${link}`,
      });
      notes.push(r.note);
    }

    // 10 hops: 0 to 10 -> should be found (11 nodes, 10 edges)
    const res10 = await request(app)
      .get(`/path?from=${notes[0].id}&to=${notes[10].id}`)
      .set('Authorization', `Bearer token-for-${longUser}`);
    expect(res10.status).toBe(200);
    expect(res10.body.found).toBe(true);
    expect(res10.body.nodes).toHaveLength(11);

    // 11 hops: 0 to 11 -> exceeds max 10 hops, must return { found: false }
    const res11 = await request(app)
      .get(`/path?from=${notes[0].id}&to=${notes[11].id}`)
      .set('Authorization', `Bearer token-for-${longUser}`);
    expect(res11.status).toBe(200);
    expect(res11.body).toEqual({ found: false });
  });
});
