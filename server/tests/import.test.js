import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';

// Mock Firebase Admin token verification
vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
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
import { resetImportRateLimit } from '../src/services/importService.js';

describe('POST /import integration & multi-user isolation', () => {
  const userA = `user-import-a-${Date.now()}`;
  const userB = `user-import-b-${Date.now()}`;
  const tokenA = `token-for-${userA}`;
  const tokenB = `token-for-${userB}`;

  beforeAll(async () => {
    // Ensure clean state for test users
    const session = getSession('WRITE');
    try {
      await session.run(
        `MATCH (u:User) WHERE u.id IN [$userA, $userB]
         OPTIONAL MATCH (u)-[:OWNS]->(n:Note)
         OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
         DETACH DELETE n, t, u`,
        { userA, userB }
      );
    } finally {
      await session.close();
    }
  });

  afterAll(async () => {
    const session = getSession('WRITE');
    try {
      await session.run(
        `MATCH (u:User) WHERE u.id IN [$userA, $userB]
         OPTIONAL MATCH (u)-[:OWNS]->(n:Note)
         OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
         DETACH DELETE n, t, u`,
        { userA, userB }
      );
    } finally {
      await session.close();
    }
  });

  beforeEach(() => {
    resetImportRateLimit();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app)
      .post('/import')
      .attach('files', Buffer.from('# Hello'), 'hello.md');

    expect(res.status).toBe(401);
  });

  it('rejects requests with no files attached with 400', async () => {
    const res = await request(app)
      .post('/import')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('NO_FILES');
  });

  it('rejects non-.md files with 400 and clear message', async () => {
    const res = await request(app)
      .post('/import')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('files', Buffer.from('some data'), 'document.pdf');

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_FILE_TYPE');
    expect(res.body.error).toContain('.md');
  });

  it('rejects files larger than 1 MB with 400', async () => {
    // 1 MB + 10 bytes
    const largeBuffer = Buffer.alloc(1024 * 1024 + 10, 'a');

    const res = await request(app)
      .post('/import')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('files', largeBuffer, 'huge.md');

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('FILE_TOO_LARGE');
  });

  it('correctly handles frontmatter variants, BOM, and resolves titles', async () => {
    // 1. Frontmatter with title:
    const file1 = Buffer.from(
      `---\ntitle: "Explicit Frontmatter Title"\nauthor: Jane\n---\n\n# Body Heading\n\nContent here #tag1`,
      'utf8'
    );

    // 2. Frontmatter without title: -> falls back to first H1
    const file2 = Buffer.from(
      `---\ndate: 2026-11-06\n---\n\n# Fallback to H1 Title\n\nBody text #tag2`,
      'utf8'
    );

    // 3. No frontmatter with UTF-8 BOM -> H1 title
    const file3 = Buffer.from(
      `\uFEFF# BOM Title\n\nBody with BOM and #tag3`,
      'utf8'
    );

    // 4. No frontmatter, no H1 -> falls back to filename without extension
    const file4 = Buffer.from(
      `Just paragraph text without any heading. #tag4`,
      'utf8'
    );

    const res = await request(app)
      .post('/import')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('files', file1, 'file1.md')
      .attach('files', file2, 'file2.md')
      .attach('files', file3, 'file3.md')
      .attach('files', file4, 'fallback-filename.md');

    expect(res.status).toBe(200);
    expect(res.body.created).toBe(4);
    expect(res.body.skipped).toHaveLength(0);

    // Verify in database
    const session = getSession('READ');
    try {
      const dbRes = await session.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
         RETURN n.title AS title, n.body AS body ORDER BY n.title`,
        { userId: userA }
      );
      const titles = dbRes.records.map(r => r.get('title'));
      expect(titles).toContain('Explicit Frontmatter Title');
      expect(titles).toContain('Fallback to H1 Title');
      expect(titles).toContain('BOM Title');
      expect(titles).toContain('fallback-filename');

      // Verify frontmatter was stripped from body
      const note1 = dbRes.records.find(r => r.get('title') === 'Explicit Frontmatter Title');
      expect(note1.get('body')).not.toContain('author: Jane');
      expect(note1.get('body')).toContain('# Body Heading');
    } finally {
      await session.close();
    }
  });

  it('resolves forward links within the same import to real notes (0 stubs created)', async () => {
    // Note Alpha links to Note Beta. Note Beta appears AFTER Note Alpha in the import.
    const noteAlpha = Buffer.from(
      `# Alpha Note\n\nThis note links to [[Beta Note]] and [[Gamma Note]].`,
      'utf8'
    );
    const noteBeta = Buffer.from(
      `# Beta Note\n\nBeta links to [[Delta Stub]].`,
      'utf8'
    );
    const noteGamma = Buffer.from(
      `# Gamma Note\n\nGamma content.`,
      'utf8'
    );

    const res = await request(app)
      .post('/import')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('files', noteAlpha, 'alpha.md')
      .attach('files', noteBeta, 'beta.md')
      .attach('files', noteGamma, 'gamma.md');

    expect(res.status).toBe(200);
    expect(res.body.created).toBe(3);
    // Only Delta Stub was missing, so stubsCreated must be exactly 1!
    expect(res.body.stubsCreated).toBe(1);

    // Verify in DB that Alpha -> Beta is connected to Beta as a REAL note (isStub = false)
    const session = getSession('READ');
    try {
      const linkCheck = await session.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(alpha:Note {title: "Alpha Note"})
         MATCH (alpha)-[:LINKS_TO]->(target:Note)
         RETURN target.title AS targetTitle, target.isStub AS isStub`,
        { userId: userA }
      );
      const targets = linkCheck.records.map(r => ({
        title: r.get('targetTitle'),
        isStub: r.get('isStub'),
      }));

      const beta = targets.find(t => t.title === 'Beta Note');
      expect(beta).toBeDefined();
      expect(beta.isStub).toBe(false);

      const gamma = targets.find(t => t.title === 'Gamma Note');
      expect(gamma).toBeDefined();
      expect(gamma.isStub).toBe(false);

      // Check delta stub
      const stubCheck = await session.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(stub:Note {title: "Delta Stub"})
         RETURN stub.isStub AS isStub`,
        { userId: userA }
      );
      expect(stubCheck.records[0].get('isStub')).toBe(true);
    } finally {
      await session.close();
    }
  });

  it('skips duplicate titles (both within batch and against existing notes) without overwriting', async () => {
    // "Alpha Note" already exists in DB for User A from previous test!
    const existingAttempt = Buffer.from(
      `# Alpha Note\n\nAttempting to overwrite existing Alpha note with new content!`,
      'utf8'
    );
    // Within same batch: two files with same title "New Batch Item"
    const batchDup1 = Buffer.from(
      `# New Batch Item\n\nFirst version`,
      'utf8'
    );
    const batchDup2 = Buffer.from(
      `# new batch item\n\nSecond version (case-insensitive duplicate)`,
      'utf8'
    );

    const res = await request(app)
      .post('/import')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('files', existingAttempt, 'alpha_dup.md')
      .attach('files', batchDup1, 'dup1.md')
      .attach('files', batchDup2, 'dup2.md');

    expect(res.status).toBe(200);
    expect(res.body.created).toBe(1); // Only batchDup1 created
    expect(res.body.skipped).toHaveLength(2);

    const skipExisting = res.body.skipped.find(s => s.filename === 'alpha_dup.md');
    expect(skipExisting).toBeDefined();
    expect(skipExisting.reason).toContain('already exists');

    const skipBatch = res.body.skipped.find(s => s.filename === 'dup2.md');
    expect(skipBatch).toBeDefined();
    expect(skipBatch.reason).toContain('Duplicate title in import batch');

    // Confirm existing Alpha note was NOT overwritten
    const session = getSession('READ');
    try {
      const alphaRes = await session.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {title: "Alpha Note"})
         RETURN n.body AS body`,
        { userId: userA }
      );
      expect(alphaRes.records[0].get('body')).not.toContain('Attempting to overwrite');
      expect(alphaRes.records[0].get('body')).toContain('This note links to [[Beta Note]]');
    } finally {
      await session.close();
    }
  });

  it('enforces two-user HTTP-level isolation (User B importing same titles has isolated graph)', async () => {
    const userBNote = Buffer.from(
      `# Alpha Note\n\nUser B's private Alpha note linking to [[Beta Note]] #privateTag`,
      'utf8'
    );
    const userBBeta = Buffer.from(
      `# Beta Note\n\nUser B's Beta note.`,
      'utf8'
    );

    const res = await request(app)
      .post('/import')
      .set('Authorization', `Bearer ${tokenB}`)
      .attach('files', userBNote, 'b_alpha.md')
      .attach('files', userBBeta, 'b_beta.md');

    expect(res.status).toBe(200);
    expect(res.body.created).toBe(2);
    expect(res.body.skipped).toHaveLength(0);

    // Verify User B's graph has no links to User A
    const session = getSession('READ');
    try {
      const isolationRes = await session.run(
        `MATCH (uA:User {id: $userA})-[:OWNS]->(nA:Note)
         MATCH (uB:User {id: $userB})-[:OWNS]->(nB:Note)
         OPTIONAL MATCH (nA)-[r1:LINKS_TO]->(nB)
         OPTIONAL MATCH (nB)-[r2:LINKS_TO]->(nA)
         RETURN count(r1) AS crossAtoB, count(r2) AS crossBtoA`,
        { userA, userB }
      );
      expect(isolationRes.records[0].get('crossAtoB').toNumber()).toBe(0);
      expect(isolationRes.records[0].get('crossBtoA').toNumber()).toBe(0);
    } finally {
      await session.close();
    }
  });

  it('enforces rate limit: 5 imports per user per hour (6th attempt returns 429)', async () => {
    const dummyFile = Buffer.from('# Rate Limit Test', 'utf8');

    // Make 5 successful imports
    for (let i = 1; i <= 5; i++) {
      const res = await request(app)
        .post('/import')
        .set('Authorization', `Bearer ${tokenA}`)
        .attach('files', Buffer.from(`# Rate Limit Test Note ${i}`), `rl_${i}.md`);

      expect(res.status).toBe(200);
    }

    // 6th attempt must be rejected with 429
    const res6 = await request(app)
      .post('/import')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('files', dummyFile, 'rl_fail.md');

    expect(res6.status).toBe(429);
    expect(res6.body.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(res6.body.error).toContain('limit exceeded');
  });
});
