import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { getSession, closeDriver } from '../src/config/neo4j.js';

vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
      if (token === 'token-graph-edge-user') {
        return { uid: 'test-graph-edge-user', email: 'graph-edge@example.com' };
      }
      throw new Error('Invalid token');
    }),
    createCustomToken: vi.fn(),
  },
  default: {},
}));

import app from '../src/index.js';

const USER_ID = 'test-graph-edge-user';

async function clearTestUser() {
  const session = getSession('WRITE');
  try {
    await session.run(
      `MATCH (u:User {id: $uid})-[:OWNS]->(n:Note)
       WITH n LIMIT 2000
       DETACH DELETE n`,
      { uid: USER_ID }
    );
    // Repeat delete loop in case >2000 nodes (e.g., 5,000-note test)
    while (true) {
      const res = await session.run(
        `MATCH (u:User {id: $uid})-[:OWNS]->(n:Note)
         WITH n LIMIT 2000
         DETACH DELETE n
         RETURN count(n) AS deleted`,
        { uid: USER_ID }
      );
      const count = res.records[0]?.get('deleted')?.toNumber?.() ?? 0;
      if (count < 2000) break;
    }
    await session.run(`MATCH (t:Tag {ownerId: $uid}) DETACH DELETE t`, { uid: USER_ID });
    await session.run(`MATCH (u:User {id: $uid}) DETACH DELETE u`, { uid: USER_ID });
  } finally {
    await session.close();
  }
}

describe('Graph Edge Cases (Live Neo4j)', () => {
  beforeAll(async () => {
    await clearTestUser();
  });

  beforeEach(async () => {
    await clearTestUser();
  });

  afterAll(async () => {
    await clearTestUser();
    await closeDriver();
  });

  it('handles 0 notes and 1 note cleanly', async () => {
    const empty = await request(app)
      .get('/graph')
      .set('Authorization', 'Bearer token-graph-edge-user');
    expect(empty.status).toBe(200);
    expect(empty.body.nodes).toEqual([]);
    expect(empty.body.edges).toEqual([]);
    expect(empty.body.truncated).toBe(false);

    const created = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-graph-edge-user')
      .send({ title: 'Lone Note', body: 'Solo content' });
    expect(created.status).toBe(201);

    const single = await request(app)
      .get('/graph')
      .set('Authorization', 'Bearer token-graph-edge-user');
    expect(single.status).toBe(200);
    expect(single.body.nodes).toHaveLength(1);
    expect(single.body.nodes[0].title).toBe('Lone Note');
    expect(single.body.edges).toEqual([]);
    expect(single.body.truncated).toBe(false);
  });

  it('handles only stubs, disconnected components, and self-links', async () => {
    const session = getSession('WRITE');
    try {
      // Seed stub-only nodes first, verify only-stubs graph
      await session.run(
        `MERGE (u:User {id: $uid})
         CREATE (s1:Note {id: 'stub-only-1', title: 'Stub One', titleNorm: 'stub one', body: '', isStub: true, updatedAt: datetime()})
         CREATE (s2:Note {id: 'stub-only-2', title: 'Stub Two', titleNorm: 'stub two', body: '', isStub: true, updatedAt: datetime()})
         CREATE (u)-[:OWNS]->(s1)
         CREATE (u)-[:OWNS]->(s2)`,
        { uid: USER_ID }
      );
    } finally {
      await session.close();
    }

    const stubsRes = await request(app)
      .get('/graph')
      .set('Authorization', 'Bearer token-graph-edge-user');
    expect(stubsRes.status).toBe(200);
    expect(stubsRes.body.nodes).toHaveLength(2);
    expect(stubsRes.body.nodes.every((n) => n.isStub === true)).toBe(true);

    // Add two disconnected components + a self-linking note
    await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-graph-edge-user')
      .send({ title: 'Self Referential', body: 'Links to [[Self Referential]]' });

    await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-graph-edge-user')
      .send({ title: 'Comp A1', body: 'See [[Comp A2]]' });

    await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-graph-edge-user')
      .send({ title: 'Comp B1', body: 'See [[Comp B2]]' });

    const graphNoOrphans = await request(app)
      .get('/graph?orphans=false')
      .set('Authorization', 'Bearer token-graph-edge-user');
    expect(graphNoOrphans.status).toBe(200);

    const selfNode = graphNoOrphans.body.nodes.find((n) => n.title === 'Self Referential');
    expect(selfNode).toBeDefined();
    expect(selfNode.degree).toBeGreaterThanOrEqual(1);
    const selfEdge = graphNoOrphans.body.edges.find(
      (e) => e.source === selfNode.id && e.target === selfNode.id
    );
    expect(selfEdge).toBeDefined();
  });

  it('handles huge-degree hub node and caps 5,000-note graph at 300/500 with truncated=true', async () => {
    const session = getSession('WRITE');
    try {
      // Batch create 5,000 nodes (1 hub + 4,999 notes, with 250 connected leaves to hub)
      const batch = Array.from({ length: 4999 }, (_, i) => ({
        id: `n5k-${i}`,
        title: `Bulk Note ${i}`,
        titleNorm: `bulk note ${i}`,
        isLeaf: i < 250,
      }));
      await session.run(
        `MERGE (u:User {id: $uid})
         CREATE (hub:Note {id: 'n5k-hub', title: 'Mega Hub', titleNorm: 'mega hub', body: 'Hub', isStub: false, updatedAt: datetime()})
         CREATE (u)-[:OWNS]->(hub)
         WITH u, hub
         UNWIND $batch AS row
         CREATE (n:Note {id: row.id, title: row.title, titleNorm: row.titleNorm, body: '', isStub: false, updatedAt: datetime()})
         CREATE (u)-[:OWNS]->(n)
         FOREACH (_ IN CASE WHEN row.isLeaf THEN [1] ELSE [] END |
           CREATE (hub)-[:LINKS_TO]->(n)
         )`,
        { uid: USER_ID, batch }
      );
    } finally {
      await session.close();
    }

    const defaultCap = await request(app)
      .get('/graph')
      .set('Authorization', 'Bearer token-graph-edge-user');
    expect(defaultCap.status).toBe(200);
    expect(defaultCap.body.nodes).toHaveLength(300);
    expect(defaultCap.body.truncated).toBe(true);
    expect(defaultCap.body.limit).toBe(300);
    expect(defaultCap.body.nodes[0].title).toBe('Mega Hub');
    expect(defaultCap.body.nodes[0].degree).toBe(250);

    const maxCapRes = await request(app)
      .get('/graph?limit=5000')
      .set('Authorization', 'Bearer token-graph-edge-user');
    expect(maxCapRes.status).toBe(200);
    expect(maxCapRes.body.nodes).toHaveLength(500);
    expect(maxCapRes.body.truncated).toBe(true);
    expect(maxCapRes.body.limit).toBe(500);
    expect(maxCapRes.body.maxLimit).toBe(500);
  }, 20000);
});
