/**
 * HTTP-Level Tests for Insights (PageRank & Louvain)
 * Tests rankings, two-cluster communities, stub exclusion, rate limiting, and two-user isolation.
 */
import { describe, it, expect, vi, afterAll } from 'vitest';
import request from 'supertest';

// Mock Firebase Admin token verification
vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
      if (token === 'token-insights-user-a') {
        return { uid: 'insights-user-a', email: 'insights-a@example.com' };
      }
      if (token === 'token-insights-user-b') {
        return { uid: 'insights-user-b', email: 'insights-b@example.com' };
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
import { cancelDebouncedRecompute } from '../src/services/insightsService.js';
import { seedDemo } from '../scripts/seed-demo.js';

const isLiveDbConfigured = Boolean(process.env.TEST_NEO4J_URI);

describe('GET & POST /insights route auth', () => {
  it('returns 401 when Authorization header is missing on GET /insights', async () => {
    const res = await request(app).get('/insights');
    expect(res.status).toBe(401);
  });

  it('returns 401 when Authorization header is missing on POST /insights/recompute', async () => {
    const res = await request(app).post('/insights/recompute');
    expect(res.status).toBe(401);
  });
});

describe.skipIf(!isLiveDbConfigured)('Insights live algorithms & isolation', { timeout: 30000 }, () => {
  const userA = 'insights-user-a';
  const userB = 'insights-user-b';

  afterAll(async () => {
    cancelDebouncedRecompute(userA);
    cancelDebouncedRecompute(userB);

    if (!isLiveDbConfigured) return;
    const session = getSession('WRITE');
    try {
      await session.run(
        `MATCH (u:User) WHERE u.id IN ['insights-user-a', 'insights-user-b'] OR u.id STARTS WITH 'insights-empty-' OR u.id STARTS WITH 'insights-star-' OR u.id STARTS WITH 'insights-cluster-'
         OPTIONAL MATCH (u)-[:OWNS]->(n:Note)
         OPTIONAL MATCH (t:Tag {ownerId: u.id})
         DETACH DELETE n, t, u`
      );
    } finally {
      await session.close();
    }
  });

  it('handles empty graphs gracefully', async () => {
    const emptyUser = `insights-empty-${Date.now()}`;
    const res = await request(app)
      .get('/insights')
      .set('Authorization', `Bearer token-for-${emptyUser}`);

    expect(res.status).toBe(200);
    expect(res.body.topNotes).toEqual([]);
    expect(res.body.communitySizes).toEqual({});
    expect(res.body.capped).toBe(false);
    expect(res.body.computedAt).toBeDefined();
  });

  it('computes expected rankings on a known star graph (hub receives highest PageRank)', async () => {
    const starUser = `insights-star-${Date.now()}`;

    // Target Hub node
    const hub = await createNote(starUser, {
      title: 'Central Hub Architecture',
      body: 'I am the central hub of this system.',
    });

    // 3 Spoke nodes all pointing to Hub
    await createNote(starUser, {
      title: 'Spoke Node 1',
      body: 'Links to [[Central Hub Architecture]].',
    });
    await createNote(starUser, {
      title: 'Spoke Node 2',
      body: 'Links to [[Central Hub Architecture]].',
    });
    await createNote(starUser, {
      title: 'Spoke Node 3',
      body: 'Links to [[Central Hub Architecture]].',
    });

    const res = await request(app)
      .post('/insights/recompute')
      .set('Authorization', `Bearer token-for-${starUser}`);

    expect(res.status).toBe(200);
    expect(res.body.topNotes.length).toBe(4);
    // Hub should have the highest score (rank #1)
    expect(res.body.topNotes[0].id).toBe(hub.note.id);
    expect(res.body.topNotes[0].title).toBe('Central Hub Architecture');
    expect(res.body.topNotes[0].score).toBeGreaterThan(res.body.topNotes[1].score);

    // Verify persistence in Neo4j
    const session = getSession('READ');
    try {
      const q = await session.run(
        `MATCH (u:User {id: $starUser})-[:OWNS]->(n:Note {id: $hubId})
         RETURN n.pageRank AS pageRank, n.communityId AS communityId, u.computedAt AS computedAt`,
        { starUser, hubId: hub.note.id }
      );
      expect(q.records.length).toBe(1);
      expect(q.records[0].get('pageRank')).toBeGreaterThan(0);
      expect(q.records[0].get('communityId')).toBeDefined();
      expect(q.records[0].get('computedAt')).toBeDefined();
    } finally {
      await session.close();
    }
  });

  it('two-cluster graph yields two communities with 0 as largest', async () => {
    const clusterUser = `insights-cluster-${Date.now()}`;

    // Cluster 1: 4 nodes
    await createNote(clusterUser, {
      title: 'Alpha 1',
      body: 'Links to [[Alpha 2]] and [[Alpha 3]].',
    });
    await createNote(clusterUser, {
      title: 'Alpha 2',
      body: 'Links to [[Alpha 1]] and [[Alpha 3]].',
    });
    await createNote(clusterUser, {
      title: 'Alpha 3',
      body: 'Links to [[Alpha 1]] and [[Alpha 2]] and [[Alpha 4]].',
    });
    await createNote(clusterUser, {
      title: 'Alpha 4',
      body: 'Links to [[Alpha 3]].',
    });

    // Cluster 2: 2 nodes
    await createNote(clusterUser, {
      title: 'Beta 1',
      body: 'Links to [[Beta 2]].',
    });
    await createNote(clusterUser, {
      title: 'Beta 2',
      body: 'Links to [[Beta 1]].',
    });

    const res = await request(app)
      .post('/insights/recompute')
      .set('Authorization', `Bearer token-for-${clusterUser}`);

    expect(res.status).toBe(200);
    const commKeys = Object.keys(res.body.communitySizes);
    expect(commKeys.length).toBe(2);
    // Community 0 must be largest
    expect(res.body.communitySizes['0']).toBeGreaterThanOrEqual(res.body.communitySizes['1']);
  });

  it('excludes stubs from both graph and results', async () => {
    const stubUser = `insights-stub-${Date.now()}`;
    await createNote(stubUser, {
      title: 'Real Note With Stub',
      body: 'Links to [[Ghost Note Stub]].',
    });

    const res = await request(app)
      .post('/insights/recompute')
      .set('Authorization', `Bearer token-for-${stubUser}`);

    expect(res.status).toBe(200);
    expect(res.body.topNotes.length).toBe(1);
    expect(res.body.topNotes[0].title).toBe('Real Note With Stub');

    // Ghost Note Stub must not be present
    const stubPresent = res.body.topNotes.some(n => n.title.includes('Ghost Note Stub'));
    expect(stubPresent).toBe(false);
  });

  it('enforces 10-second rate limit on POST /insights/recompute', async () => {
    const rateUser = `insights-rate-${Date.now()}`;
    await createNote(rateUser, {
      title: 'Rate Limit Note',
      body: 'Testing recompute rate limit.',
    });

    // First call: succeeds (200)
    const res1 = await request(app)
      .post('/insights/recompute')
      .set('Authorization', `Bearer token-for-${rateUser}`);
    expect(res1.status).toBe(200);

    // Immediate second call: rejected with 429
    const res2 = await request(app)
      .post('/insights/recompute')
      .set('Authorization', `Bearer token-for-${rateUser}`);
    expect(res2.status).toBe(429);
    expect(res2.body.error).toMatch(/rate limited/i);
    expect(res2.body.retryAfter).toBeGreaterThanOrEqual(1);
  });

  it('cross-user isolation: User B never sees User A notes in GET /insights', async () => {
    // User A creates notes
    await createNote(userA, {
      title: 'User A Secret Strategy',
      body: 'Proprietary note for user A.',
    });

    // User A recomputes
    await request(app)
      .post('/insights/recompute')
      .set('Authorization', 'Bearer token-insights-user-a');

    // User B checks insights
    const resB = await request(app)
      .get('/insights')
      .set('Authorization', 'Bearer token-insights-user-b');

    expect(resB.status).toBe(200);
    const leaked = resB.body.topNotes.some(n => n.title.includes('User A Secret Strategy'));
    expect(leaked).toBe(false);
  });

  it('seedDemo computes & persists insights and prints community count and top 3 notes', async () => {
    const seedTestUid = `seed-insights-${Date.now()}`;
    const logs = [];
    const origLog = console.log;
    console.log = (...args) => {
      logs.push(args.join(' '));
    };

    try {
      const seedRes = await seedDemo({ userId: seedTestUid, force: true });
      expect(seedRes.insights).toBeDefined();
      expect(seedRes.insights.computedAt).toBeTruthy();
      expect(seedRes.insights.topNotes.length).toBeGreaterThanOrEqual(3);
      const commCount = Object.keys(seedRes.insights.communitySizes).length;
      expect(commCount).toBeGreaterThanOrEqual(2);

      const logOutput = logs.join('\n');
      expect(logOutput).toContain(`Louvain Communities:`);
      expect(logOutput).toContain(`Top 3 Notes by PageRank`);

      // Reading via GET /insights reads persisted insights directly
      const getRes = await request(app)
        .get('/insights')
        .set('Authorization', `Bearer token-for-${seedTestUid}`);
      expect(getRes.status).toBe(200);
      expect(getRes.body.computedAt).toBe(seedRes.insights.computedAt);
      expect(getRes.body.topNotes.length).toBeGreaterThanOrEqual(3);
    } finally {
      console.log = origLog;
      const cleanupSession = getSession('WRITE');
      try {
        await cleanupSession.run(
          `MATCH (u:User {id: $uid})
           OPTIONAL MATCH (u)-[:OWNS]->(n:Note)
           DETACH DELETE n, u`,
          { uid: seedTestUid }
        );
      } finally {
        await cleanupSession.close();
      }
    }
  }, 30000);
});
