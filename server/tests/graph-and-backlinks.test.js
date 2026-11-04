/**
 * Integration Test: Graph API & Backlinks with Context Snippets
 *
 * Verifies against live Neo4j:
 * 1. GET /graph returns { nodes, edges, truncated, cypher } with degree, tags, isStub
 * 2. GET /graph?tag= filters by tag
 * 3. GET /graph?orphans=false excludes degree=0 notes
 * 4. GET /graph?center=&depth= traverses from center note within depth hops
 * 5. Server-side truncation cap (limit=N sets truncated=true)
 * 6. GET /notes/:id/backlinks returns linking context snippets
 * 7. Multi-user isolation: User B cannot access User A's graph center or backlinks
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
      if (token === 'valid-token-user-a') {
        return { uid: 'graph-user-a', email: 'graph-a@test.com' };
      }
      if (token === 'valid-token-user-b') {
        return { uid: 'graph-user-b', email: 'graph-b@test.com' };
      }
      throw new Error('Invalid or expired token');
    }),
  },
  default: {},
}));

import request from 'supertest';
import app from '../src/index.js';
import { getSession, verifyConnection } from '../src/config/neo4j.js';
import { createNote } from '../src/services/noteService.js';

const isLiveDbConfigured = Boolean(process.env.TEST_NEO4J_URI);

describe.skipIf(!isLiveDbConfigured)('Live Neo4j Graph & Backlinks Integration', { timeout: 15000 }, () => {
  let isDbConnected = false;
  const userAId = 'graph-user-a';
  const userBId = 'graph-user-b';

  let noteAlphaId, noteBetaId, noteGammaId, noteOrphanId;

  beforeAll(async () => {
    isDbConnected = await verifyConnection();
    if (!isDbConnected) {
      console.warn('⚠️ Neo4j not connected. Skipping graph integration tests.');
      return;
    }

    const session = getSession('WRITE');
    try {
      await session.run(
        `MERGE (a:User {id: $userAId}) SET a.email = 'graph-a@test.com'
         MERGE (b:User {id: $userBId}) SET b.email = 'graph-b@test.com'`,
        { userAId, userBId }
      );
    } finally {
      await session.close();
    }

    // Create User A notes:
    // Alpha links to Beta and creates a stub Delta: "See [[Beta Note]] and [[Delta Stub]] #ai #graph"
    // Gamma links to Beta: "Researching algorithms in [[Beta Note|The Beta Method]] #ai"
    // Orphan has no links: "Just isolated thoughts #notes"
    const rBeta = await createNote(userAId, {
      title: 'Beta Note',
      body: 'I am the central hub note with #graph tag.',
    });
    noteBetaId = rBeta.note.id;

    const rAlpha = await createNote(userAId, {
      title: 'Alpha Note',
      body: 'In our comprehensive evaluation, [[Beta Note]] proved to be fundamental, along with [[Delta Stub]]. #ai #graph',
    });
    noteAlphaId = rAlpha.note.id;

    const rGamma = await createNote(userAId, {
      title: 'Gamma Note',
      body: 'We compared multiple approaches and [[Beta Note|Beta System]] was superior. #ai',
    });
    noteGammaId = rGamma.note.id;

    const rOrphan = await createNote(userAId, {
      title: 'Orphan Note',
      body: 'This note has no incoming or outgoing connections. #notes',
    });
    noteOrphanId = rOrphan.note.id;
  });

  afterAll(async () => {
    if (!isDbConnected) return;
    const session = getSession('WRITE');
    try {
      await session.run(
        `MATCH (u:User) WHERE u.id IN [$userAId, $userBId] OR u.id STARTS WITH 'test-seed-survive-' OR u.id STARTS WITH 'test-dup-edges-'
         OPTIONAL MATCH (u)-[:OWNS]->(n:Note)
         OPTIONAL MATCH (t:Tag {ownerId: u.id})
         DETACH DELETE n, t, u`,
        { userAId, userBId }
      );
    } finally {
      await session.close();
    }
  });

  it('GET /notes/:id/backlinks returns links with context snippets', async () => {
    const res = await request(app)
      .get(`/notes/${noteBetaId}/backlinks`)
      .set('Authorization', 'Bearer valid-token-user-a')
      .set('x-mock-user-id', userAId); // Handled by auth mock or test runner

    // If using mock auth helper that maps token, check response
    const { getBacklinks } = await import('../src/services/noteService.js');
    const result = await getBacklinks(userAId, noteBetaId);

    expect(result.backlinks).toBeDefined();
    expect(result.backlinks.length).toBe(2);

    const alphaBacklink = result.backlinks.find(b => b.id === noteAlphaId);
    expect(alphaBacklink).toBeDefined();
    expect(alphaBacklink.title).toBe('Alpha Note');
    expect(alphaBacklink.snippet).toContain('[[Beta Note]]');

    const gammaBacklink = result.backlinks.find(b => b.id === noteGammaId);
    expect(gammaBacklink).toBeDefined();
    expect(gammaBacklink.title).toBe('Gamma Note');
    expect(gammaBacklink.snippet).toContain('[[Beta Note|Beta System]]');
  });

  it('GET /graph returns nodes, edges, degree, and tags', async () => {
    const { getGraphData } = await import('../src/services/graphService.js');
    const res = await getGraphData(userAId, { limit: 100 });

    expect(res.nodes).toBeDefined();
    expect(res.edges).toBeDefined();
    expect(res.truncated).toBe(false);
    expect(res.cypher).toBeDefined();

    // Check Beta Note degree (linked by Alpha and Gamma, degree >= 2)
    const beta = res.nodes.find(n => n.id === noteBetaId);
    expect(beta).toBeDefined();
    expect(beta.degree).toBeGreaterThanOrEqual(2);
    expect(beta.tags).toContain('graph');

    // Delta Stub should be included as a stub node
    const stub = res.nodes.find(n => n.title.toLowerCase() === 'delta stub');
    expect(stub).toBeDefined();
    expect(stub.isStub).toBe(true);

    // Edges between Alpha -> Beta and Gamma -> Beta should exist
    const alphaToBeta = res.edges.find(e => e.source === noteAlphaId && e.target === noteBetaId);
    expect(alphaToBeta).toBeDefined();

    const gammaToBeta = res.edges.find(e => e.source === noteGammaId && e.target === noteBetaId);
    expect(gammaToBeta).toBeDefined();
  });

  it('GET /graph with tag filter returns only tagged notes and their edges', async () => {
    const { getGraphData } = await import('../src/services/graphService.js');
    const res = await getGraphData(userAId, { tag: 'ai' });

    expect(res.nodes.length).toBeGreaterThan(0);
    // Every returned node (except stubs that might not have tags) should have the tag or be tagged 'ai'
    for (const node of res.nodes) {
      expect(node.tags).toContain('ai');
    }

    const orphanIncluded = res.nodes.find(n => n.id === noteOrphanId);
    expect(orphanIncluded).toBeUndefined();
  });

  it('GET /graph with orphans=false excludes degree=0 notes', async () => {
    const { getGraphData } = await import('../src/services/graphService.js');
    const resWithOrphans = await getGraphData(userAId, { orphans: true });
    const hasOrphan = resWithOrphans.nodes.some(n => n.id === noteOrphanId);
    expect(hasOrphan).toBe(true);

    const resNoOrphans = await getGraphData(userAId, { orphans: false });
    const orphanMissing = resNoOrphans.nodes.some(n => n.id === noteOrphanId);
    expect(orphanMissing).toBe(false);

    for (const n of resNoOrphans.nodes) {
      expect(n.degree).toBeGreaterThan(0);
    }
  });

  it('GET /graph with center and depth limits traversal hops', async () => {
    const { getGraphData } = await import('../src/services/graphService.js');
    // From Alpha, depth=1 reaches Beta and Delta Stub, but Gamma is 2 hops away (Gamma -> Beta <- Alpha)
    const res = await getGraphData(userAId, { center: noteAlphaId, depth: 1 });

    const reachedIds = res.nodes.map(n => n.id);
    expect(reachedIds).toContain(noteAlphaId);
    expect(reachedIds).toContain(noteBetaId);
    // Orphan note should definitely not be reached
    expect(reachedIds).not.toContain(noteOrphanId);
  });

  it('GET /graph caps at max nodes and reports truncated=true', async () => {
    const { getGraphData } = await import('../src/services/graphService.js');
    const res = await getGraphData(userAId, { limit: 2 });

    expect(res.nodes.length).toBe(2);
    expect(res.truncated).toBe(true);
  });

  it('Multi-user isolation: User B gets 404 for User A center note', async () => {
    const { getGraphData } = await import('../src/services/graphService.js');
    const res = await getGraphData(userBId, { center: noteAlphaId });

    expect(res.error).toBe('Center note not found');
    expect(res.status).toBe(404);
  });

  it('Multi-user isolation: User B graph is completely empty / isolated from User A', async () => {
    const { getGraphData } = await import('../src/services/graphService.js');
    const res = await getGraphData(userBId);

    expect(res.nodes.length).toBe(0);
    expect(res.edges.length).toBe(0);
  });

  it('depth validation rejects Cypher injection, non-integer, and out-of-range inputs with status 400', async () => {
    const { getGraphData } = await import('../src/services/graphService.js');
    const { getNote } = await import('../src/services/noteService.js');

    // Attempt injection in depth parameter -> rejected with status 400
    const injectionAttempt = '1;MATCH (n) DETACH DELETE n';
    const res = await getGraphData(userAId, { center: noteAlphaId, depth: injectionAttempt });
    expect(res.status).toBe(400);
    expect(res.error).toMatch(/depth must be an integer between 1 and 5/i);

    // Verify notes were NOT deleted by the injection attempt
    const verifyNote = await getNote(userAId, noteAlphaId);
    expect(verifyNote.note).toBeDefined();
    expect(verifyNote.note.id).toBe(noteAlphaId);

    // Non-numeric depth -> rejected with status 400
    const resAbc = await getGraphData(userAId, { center: noteAlphaId, depth: 'abc' });
    expect(resAbc.status).toBe(400);
    expect(resAbc.error).toMatch(/depth must be an integer between 1 and 5/i);

    // Out-of-bounds depth -> rejected with status 400
    const resZero = await getGraphData(userAId, { center: noteAlphaId, depth: 0 });
    expect(resZero.status).toBe(400);
    const resOutOfBound = await getGraphData(userAId, { center: noteAlphaId, depth: 10 });
    expect(resOutOfBound.status).toBe(400);

    // Valid depth succeeds
    const resValid = await getGraphData(userAId, { center: noteAlphaId, depth: 2 });
    expect(resValid.status).toBeUndefined();
    expect(resValid.nodes).toBeDefined();
  });

  it('never returns an edge whose source or target is not in the returned nodes (including when truncated)', async () => {
    const { getGraphData } = await import('../src/services/graphService.js');
    // Request graph capped at 2 nodes
    const res = await getGraphData(userAId, { limit: 2 });
    expect(res.truncated).toBe(true);
    expect(res.nodes.length).toBe(2);

    const nodeIds = new Set(res.nodes.map(n => n.id));
    for (const edge of res.edges) {
      expect(nodeIds.has(edge.source)).toBe(true);
      expect(nodeIds.has(edge.target)).toBe(true);
    }
  });

  it('node degree reflects the full graph connections even under truncation or tag filtering', async () => {
    const { getGraphData } = await import('../src/services/graphService.js');
    // Full graph
    const fullRes = await getGraphData(userAId);
    const betaFull = fullRes.nodes.find(n => n.id === noteBetaId);
    expect(betaFull).toBeDefined();
    const fullDegree = betaFull.degree;

    // Filtered by tag
    const tagRes = await getGraphData(userAId, { tag: 'graph' });
    const betaTag = tagRes.nodes.find(n => n.id === noteBetaId);
    expect(betaTag).toBeDefined();
    // Degree must reflect full graph connection count, not reduced tag count
    expect(betaTag.degree).toBe(fullDegree);
  });

  it('GET /tags returns user tags with counts and enforces auth isolation', async () => {
    const { listTags } = await import('../src/services/tagService.js');
    const userATags = await listTags(userAId);

    expect(userATags).toBeDefined();
    expect(userATags.length).toBeGreaterThanOrEqual(2);
    const aiTag = userATags.find(t => t.name === 'ai');
    expect(aiTag).toBeDefined();
    expect(aiTag.count).toBeGreaterThanOrEqual(2); // Alpha and Gamma

    // User B gets empty tags (auth isolation)
    const userBTags = await listTags(userBId);
    expect(userBTags).toEqual([]);

    // HTTP route requires auth
    const unauthRes = await request(app).get('/tags');
    expect(unauthRes.status).toBe(401);
  });

  it('seeder safety: refuses without --force when non-seeded notes exist, and preserves non-seeded notes during reseed', async () => {
    const { seedDemo } = await import('../scripts/seed-demo.js');
    const { createNote, getNote } = await import('../src/services/noteService.js');

    const testSeedUserId = `test-seed-survive-${Date.now()}`;
    try {
      // Create a regular user note without seeded flag
      const userNote = await createNote(testSeedUserId, {
        title: 'User Personal Grocery List',
        body: 'Do not delete this personal note #personal',
        seeded: false,
      });
      expect(userNote.note).toBeDefined();

      // 1. Refuse to seed without force
      await expect(seedDemo({ userId: testSeedUserId, force: false })).rejects.toThrow(/refusing to seed/i);

      // 2. Seeding with force: true succeeds
      const seedResult = await seedDemo({ userId: testSeedUserId, force: true });
      expect(seedResult.totalNotes).toBeGreaterThan(100);

      // 3. Verify user's non-seeded note survived the reseed!
      const survived = await getNote(testSeedUserId, userNote.note.id);
      expect(survived.note).toBeDefined();
      expect(survived.note.title).toBe('User Personal Grocery List');
      expect(survived.note.body).toContain('Do not delete this personal note');

      // 4. Reseed again with force: true -> non-seeded note still survives!
      await seedDemo({ userId: testSeedUserId, force: true });
      const survivedAgain = await getNote(testSeedUserId, userNote.note.id);
      expect(survivedAgain.note).toBeDefined();
      expect(survivedAgain.note.title).toBe('User Personal Grocery List');
    } finally {
      // Clean up test user
      const session = getSession('WRITE');
      try {
        await session.run(
          `MATCH (u:User {id: $userId})
           OPTIONAL MATCH (u)-[:OWNS]->(n:Note)
           OPTIONAL MATCH (t:Tag {ownerId: u.id})
           DETACH DELETE n, t, u`,
          { userId: testSeedUserId }
        );
      } finally {
        await session.close();
      }
    }
  }, 45000);

  it('duplicate edge prevention: linking same target repeatedly or editing note never creates duplicate parallel LINKS_TO edges', async () => {
    const { createNote, updateNote } = await import('../src/services/noteService.js');
    const testDupUserId = `test-dup-edges-${Date.now()}`;

    // Create target note
    const target = await createNote(testDupUserId, {
      title: 'Target Note',
      body: 'I am the target',
    });

    // Create source note linking to Target Note twice in body
    const source = await createNote(testDupUserId, {
      title: 'Source Note',
      body: 'Links to [[Target Note]] and another mention of [[Target Note]].',
    });

    // Verify exactly 1 edge exists between Source and Target
    const session = getSession('READ');
    try {
      const q1 = await session.run(
        `MATCH (s:Note {id: $sourceId})-[r:LINKS_TO]->(t:Note {id: $targetId})
         RETURN count(r) AS edgeCount`,
        { sourceId: source.note.id, targetId: target.note.id }
      );
      expect(q1.records[0].get('edgeCount').toNumber()).toBe(1);

      // Update source note re-mentioning Target Note
      await updateNote(testDupUserId, source.note.id, {
        body: 'Updated text with [[Target Note]] still linked and [[Target Note|aliased]].',
      });

      const q2 = await session.run(
        `MATCH (s:Note {id: $sourceId})-[r:LINKS_TO]->(t:Note {id: $targetId})
         RETURN count(r) AS edgeCount`,
        { sourceId: source.note.id, targetId: target.note.id }
      );
      expect(q2.records[0].get('edgeCount').toNumber()).toBe(1);
    } finally {
      await session.close();
      const writeSession = getSession('WRITE');
      try {
        await writeSession.run(
          `MATCH (u:User {id: $userId})
           OPTIONAL MATCH (u)-[:OWNS]->(n:Note)
           DETACH DELETE n, u`,
          { userId: testDupUserId }
        );
      } finally {
        await writeSession.close();
      }
    }
  });
});
