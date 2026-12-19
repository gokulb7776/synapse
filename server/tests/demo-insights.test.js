/**
 * Unit & HTTP-level tests for demo user insights behavior:
 * - GET /insights computes & persists once for DEMO_UID when never computed
 * - Subsequent GET /insights returns persisted values without recomputing
 * - POST /insights/recompute stays 403 for DEMO_UID
 * - scheduleDebouncedRecompute is a no-op for DEMO_UID
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { DEMO_UID } from '../src/config/demo.js';

// In-memory state simulating Neo4j persistence for DEMO_UID
const dbState = {
  computedAt: null,
  notes: [
    { id: 'n1', title: 'Alpha Note', isStub: false, pageRank: null, communityId: null },
    { id: 'n2', title: 'Beta Note', isStub: false, pageRank: null, communityId: null },
  ],
  edges: [{ source: 'n1', target: 'n2' }],
  writeCalls: 0,
};

const neo4jInt = (n) => ({ toNumber: () => n });

vi.mock('../src/config/neo4j.js', () => ({
  getSession: vi.fn((mode) => {
    const run = vi.fn(async (cypher, params = {}) => {
      if (cypher.includes('RETURN u.computedAt AS computedAt')) {
        return {
          records: dbState.computedAt
            ? [{ get: () => dbState.computedAt }]
            : [{ get: () => null }],
        };
      }
      if (cypher.includes('WHERE NOT coalesce(n.isStub, false) AND n.pageRank IS NOT NULL')) {
        const persisted = dbState.notes
          .filter((n) => !n.isStub && n.pageRank !== null)
          .sort((a, b) => b.pageRank - a.pageRank);
        return {
          records: persisted.map((n) => ({
            get: (k) => {
              if (k === 'id') return n.id;
              if (k === 'title') return n.title;
              if (k === 'score') return n.pageRank;
              if (k === 'communityId') return neo4jInt(n.communityId);
              return null;
            },
          })),
        };
      }
      if (cypher.includes('RETURN count(n) AS realCount')) {
        return {
          records: [{ get: () => neo4jInt(dbState.notes.filter((n) => !n.isStub).length) }],
        };
      }
      if (cypher.includes('RETURN n.id AS id, n.title AS title') && cypher.includes('LIMIT 5001')) {
        dbState.writeCalls += 1;
        return {
          records: dbState.notes.map((n) => ({
            get: (k) => (k === 'id' ? n.id : n.title),
          })),
        };
      }
      if (cypher.includes('RETURN DISTINCT source.id AS source, target.id AS target')) {
        return {
          records: dbState.edges.map((e) => ({
            get: (k) => (k === 'source' ? e.source : e.target),
          })),
        };
      }
      if (cypher.includes('UNWIND $updates AS u')) {
        for (const u of params.updates || []) {
          const target = dbState.notes.find((n) => n.id === u.id);
          if (target) {
            target.pageRank = u.pageRank;
            target.communityId = u.communityId;
          }
        }
        return { records: [] };
      }
      if (cypher.includes('SET u.computedAt = $computedAt')) {
        dbState.computedAt = params.computedAt;
        return { records: [] };
      }
      return { records: [] };
    });
    return { run, close: vi.fn(async () => {}) };
  }),
  verifyConnection: vi.fn(async () => true),
  closeDriver: vi.fn(async () => {}),
}));

vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
      if (token === 'demo-token') {
        return { uid: DEMO_UID, email: 'demo@synapse.local' };
      }
      throw new Error('Unauthorized');
    }),
  },
  default: {},
}));

import app from '../src/index.js';
import * as insightsService from '../src/services/insightsService.js';

describe('Demo User Insights (One-time lazy compute + read-only protections)', () => {
  beforeEach(() => {
    dbState.computedAt = null;
    dbState.writeCalls = 0;
    dbState.notes.forEach((n) => {
      n.pageRank = null;
      n.communityId = null;
    });
  });

  it('GET /insights computes and persists once when never computed for demo user, then reads cached values', async () => {
    const res1 = await request(app)
      .get('/insights')
      .set('Authorization', 'Bearer demo-token');

    expect(res1.status).toBe(200);
    expect(res1.body.computedAt).toBeTruthy();
    expect(res1.body.topNotes.length).toBe(2);
    expect(Object.keys(res1.body.communitySizes).length).toBeGreaterThanOrEqual(1);
    expect(dbState.writeCalls).toBe(1);
    expect(dbState.notes.every((n) => typeof n.pageRank === 'number')).toBe(true);

    // Second GET /insights must read persisted values without running compute again
    const res2 = await request(app)
      .get('/insights')
      .set('Authorization', 'Bearer demo-token');

    expect(res2.status).toBe(200);
    expect(res2.body.computedAt).toBe(res1.body.computedAt);
    expect(res2.body.topNotes.length).toBe(2);
    expect(dbState.writeCalls).toBe(1);
  });

  it('deduplicates concurrent GET /insights calls when uncomputed so compute runs once', async () => {
    const [r1, r2] = await Promise.all([
      request(app).get('/insights').set('Authorization', 'Bearer demo-token'),
      request(app).get('/insights').set('Authorization', 'Bearer demo-token'),
    ]);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(dbState.writeCalls).toBe(1);
  });

  it('keeps POST /insights/recompute returning 403 for the demo user', async () => {
    const res = await request(app)
      .post('/insights/recompute')
      .set('Authorization', 'Bearer demo-token');

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('DEMO_READ_ONLY');
  });

  it('never schedules background debounced recompute for DEMO_UID', async () => {
    vi.useFakeTimers();
    try {
      insightsService.scheduleDebouncedRecompute(DEMO_UID);
      await vi.advanceTimersByTimeAsync(10000);
      expect(dbState.writeCalls).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
