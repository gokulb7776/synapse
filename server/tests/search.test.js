/**
 * HTTP-Level Tests for GET /search (supertest)
 * Tests special characters, empty/whitespace queries, >200 char queries,
 * stub exclusion, snippet highlighting, and two-user isolation.
 */
import { describe, it, expect, vi, afterAll } from 'vitest';
import request from 'supertest';

// Mock Firebase Admin token verification
vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
      if (token === 'token-search-user-a') {
        return { uid: 'search-user-a', email: 'search-a@example.com' };
      }
      if (token === 'token-search-user-b') {
        return { uid: 'search-user-b', email: 'search-b@example.com' };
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

describe('GET /search validation & error handling', () => {
  it('returns 401 when Authorization header is missing', async () => {
    const res = await request(app).get('/search?q=test');
    expect(res.status).toBe(401);
  });

  it('returns 400 when q is missing', async () => {
    const res = await request(app)
      .get('/search')
      .set('Authorization', 'Bearer token-search-user-a');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/validation error/i);
  });

  it('returns 400 when q is empty or only whitespace', async () => {
    const res1 = await request(app)
      .get('/search?q=')
      .set('Authorization', 'Bearer token-search-user-a');
    expect(res1.status).toBe(400);

    const res2 = await request(app)
      .get('/search?q=%20%20%20')
      .set('Authorization', 'Bearer token-search-user-a');
    expect(res2.status).toBe(400);
  });

  it('returns 400 when q exceeds 200 characters', async () => {
    const longQuery = 'a'.repeat(201);
    const res = await request(app)
      .get(`/search?q=${longQuery}`)
      .set('Authorization', 'Bearer token-search-user-a');
    expect(res.status).toBe(400);
  });
});

describe.skipIf(!isLiveDbConfigured)('GET /search live full-text, snippets & isolation', { timeout: 25000 }, () => {
  const userA = 'search-user-a';
  const userB = 'search-user-b';

  let userANote;

  afterAll(async () => {
    if (!isLiveDbConfigured) return;
    const session = getSession('WRITE');
    try {
      await session.run(
        `MATCH (u:User) WHERE u.id IN ['search-user-a', 'search-user-b'] OR u.id STARTS WITH 'search-bulk-'
         OPTIONAL MATCH (u)-[:OWNS]->(n:Note)
         OPTIONAL MATCH (t:Tag {ownerId: u.id})
         DETACH DELETE n, t, u`
      );
    } finally {
      await session.close();
    }
  });

  it('sets up notes for User A and User B', async () => {
    // User A note with distinct keywords and a link that generates a stub note
    const resA = await createNote(userA, {
      title: 'Quantum Cryptography Fundamentals',
      body: 'Exploring entanglement protocols and key distribution algorithms. Links to [[Quantum Teleportation Stub]].',
    });
    userANote = resA.note;

    // User B note with different content
    await createNote(userB, {
      title: 'Classical Cryptography RSA',
      body: 'Standard public key systems based on prime factorization.',
    });

    // Give Neo4j full-text index a brief moment to commit the documents
    await new Promise(r => setTimeout(r, 600));
  });

  it('User A finds their note and receives id, title, highlighted snippet, and score', async () => {
    const res = await request(app)
      .get('/search?q=entanglement')
      .set('Authorization', 'Bearer token-search-user-a');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);

    const match = res.body.find(n => n.id === userANote.id);
    expect(match).toBeDefined();
    expect(match.title).toBe('Quantum Cryptography Fundamentals');
    expect(typeof match.score).toBe('number');
    expect(match.snippet).toContain('<mark>entanglement</mark>');
  });

  it('cross-user isolation: User B searching for User A private term gets 0 results', async () => {
    const res = await request(app)
      .get('/search?q=entanglement')
      .set('Authorization', 'Bearer token-search-user-b');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    const leak = res.body.find(n => n.id === userANote.id);
    expect(leak).toBeUndefined();
    expect(res.body).toHaveLength(0);
  });

  it('excludes stub notes from search results', async () => {
    // Quantum Teleportation Stub exists as a stub for user A
    const res = await request(app)
      .get('/search?q=Teleportation')
      .set('Authorization', 'Bearer token-search-user-a');

    expect(res.status).toBe(200);
    const stubResult = res.body.find(n => n.title.includes('Teleportation'));
    expect(stubResult).toBeUndefined();
  });

  it('handles every Lucene special character without throwing: (+ - && || ! ( ) { } [ ] ^ " ~ * ? : \\ /)', async () => {
    const specialChars = ['+', '-', '&&', '||', '!', '(', ')', '{', '}', '[', ']', '^', '"', '~', '*', '?', ':', '\\', '/'];

    for (const char of specialChars) {
      const res = await request(app)
        .get(`/search?q=${encodeURIComponent(char)}`)
        .set('Authorization', 'Bearer token-search-user-a');

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    }

    // Combined query containing all special characters
    const combined = '+ - && || ! ( ) { } [ ] ^ " ~ * ? : \\ /';
    const combinedRes = await request(app)
      .get(`/search?q=${encodeURIComponent(combined)}`)
      .set('Authorization', 'Bearer token-search-user-a');

    expect(combinedRes.status).toBe(200);
    expect(Array.isArray(combinedRes.body)).toBe(true);
  });

  it('limits results to at most 20', async () => {
    const bulkUser = `search-bulk-${Date.now()}`;
    for (let i = 1; i <= 25; i++) {
      await createNote(bulkUser, {
        title: `Bulk Indexable Note ${i}`,
        body: `UbiquitousSearchKeyword content for note number ${i}.`,
      });
    }

    // Wait for index
    await new Promise(r => setTimeout(r, 600));

    const res = await request(app)
      .get('/search?q=UbiquitousSearchKeyword')
      .set('Authorization', `Bearer token-for-${bulkUser}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeLessThanOrEqual(20);
  });
});
