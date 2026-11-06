import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { execSync } from 'child_process';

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
import { createNote } from '../src/services/noteService.js';
import { sanitizeFilename, getUniqueFilename } from '../src/services/exportService.js';

/**
 * Extract a zip buffer into an array of { originalname, buffer } using standard unzip.
 */
function unzipBuffer(zipBuf) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-test-unzip-'));
  const zipPath = path.join(tmpDir, 'export.zip');
  fs.writeFileSync(zipPath, zipBuf);

  execSync(`unzip -q "${zipPath}" -d "${tmpDir}"`);
  fs.unlinkSync(zipPath);

  const files = [];
  const entries = fs.readdirSync(tmpDir);
  for (const name of entries) {
    const fullPath = path.join(tmpDir, name);
    if (fs.statSync(fullPath).isFile()) {
      files.push({
        originalname: name,
        buffer: fs.readFileSync(fullPath),
      });
      fs.unlinkSync(fullPath);
    }
  }
  fs.rmdirSync(tmpDir);
  return files;
}

describe('GET /export & Round-Trip Integration', () => {
  const userA = `user-exp-a-${Date.now()}`;
  const userB = `user-exp-b-${Date.now()}`;
  const tokenA = `token-for-${userA}`;
  const tokenB = `token-for-${userB}`;

  beforeAll(async () => {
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

  describe('Filename sanitization & uniqueness units', () => {
    it('sanitizes illegal filesystem characters, path traversal, and reserved names', () => {
      expect(sanitizeFilename('Normal Note')).toBe('Normal Note');
      expect(sanitizeFilename('Path/Traversal/Test')).toBe('Path_Traversal_Test');
      expect(sanitizeFilename('../../etc/passwd')).toBe('etc_passwd');
      expect(sanitizeFilename('Special: * ? " < > | chars')).toBe('Special_chars');
      expect(sanitizeFilename('CON')).toBe('CON_note');
      expect(sanitizeFilename('prn')).toBe('prn_note');
      expect(sanitizeFilename('aux')).toBe('aux_note');
      expect(sanitizeFilename('com1')).toBe('com1_note');
    });

    it('generates unique filenames with incrementing suffixes on collision', () => {
      const map = new Map();
      expect(getUniqueFilename('My Note', map)).toBe('My Note.md');
      expect(getUniqueFilename('My Note', map)).toBe('My Note (1).md');
      expect(getUniqueFilename('my note', map)).toBe('my note (2).md');
    });
  });

  describe('HTTP GET /export & round-trip to User B', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app).get('/export');
      expect(res.status).toBe(401);
    });

    it('round trip: export user A, import into user B, and note count, link count and tag count match', async () => {
      // 1. Create a rich note graph for User A
      // Note 1: Neural Networks linking to [[Deep Learning]] and [[Backpropagation]] with #ai #ml
      await createNote(userA, {
        title: 'Neural Networks',
        body: '# Neural Networks\n\nFoundational architecture for [[Deep Learning]] and trained with [[Backpropagation]]. #ai #ml',
      });

      // Note 2: Deep Learning linking to [[Neural Networks]] with #ai #research
      await createNote(userA, {
        title: 'Deep Learning',
        body: '# Deep Learning\n\nAdvanced models extending [[Neural Networks]]. Links to [[Transformer Models]]. #ai #research',
      });

      // Note 3: Transformer Models (resolves the stub) with #nlp
      await createNote(userA, {
        title: 'Transformer Models',
        body: '# Transformer Models\n\nAttention-based architecture. #nlp',
      });

      // Notice: Backpropagation was NOT created as a full note, so it exists as a STUB in User A's graph!

      // Count User A's non-stub notes, links, and tags
      const session = getSession('READ');
      let userANotesCount = 0;
      let userALinksCount = 0;
      let userATagsCount = 0;

      try {
        const aStats = await session.run(
          `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
           WHERE n.isStub = false
           OPTIONAL MATCH (n)-[r:LINKS_TO]->(target:Note)
           OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
           RETURN count(DISTINCT n) AS notesCount,
                  count(DISTINCT r) AS linksCount,
                  count(DISTINCT t) AS tagsCount`,
          { userId: userA }
        );
        userANotesCount = aStats.records[0].get('notesCount').toNumber();
        userALinksCount = aStats.records[0].get('linksCount').toNumber();
        userATagsCount = aStats.records[0].get('tagsCount').toNumber();
      } finally {
        await session.close();
      }

      expect(userANotesCount).toBe(3); // Neural Networks, Deep Learning, Transformer Models (Backprop is a stub)
      expect(userALinksCount).toBeGreaterThanOrEqual(3);
      expect(userATagsCount).toBeGreaterThanOrEqual(3);

      // 2. Export User A's notes via GET /export
      const exportRes = await request(app)
        .get('/export')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect('Content-Type', /application\/zip/)
        .expect('Content-Disposition', /attachment; filename="synapse-export.zip"/)
        .buffer(true)
        .parse((res, callback) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => callback(null, Buffer.concat(chunks)));
        });

      expect(exportRes.status).toBe(200);
      expect(exportRes.body.length).toBeGreaterThan(0);

      // 3. Unzip the exported archive
      const extractedFiles = unzipBuffer(exportRes.body);
      // The export should contain exactly the 3 non-stub notes (Backpropagation stub is excluded)
      expect(extractedFiles).toHaveLength(3);

      const filenames = extractedFiles.map(f => f.originalname);
      expect(filenames).toContain('Neural Networks.md');
      expect(filenames).toContain('Deep Learning.md');
      expect(filenames).toContain('Transformer Models.md');
      expect(filenames).not.toContain('Backpropagation.md');

      // 4. Import the extracted files into User B
      let reqB = request(app)
        .post('/import')
        .set('Authorization', `Bearer ${tokenB}`);

      for (const file of extractedFiles) {
        reqB = reqB.attach('files', file.buffer, file.originalname);
      }

      const importRes = await reqB;
      expect(importRes.status).toBe(200);
      expect(importRes.body.created).toBe(3);
      // Backpropagation is linked in Neural Networks body, so it becomes a stub for User B!
      expect(importRes.body.stubsCreated).toBe(1);

      // 5. Verify User B's graph matches User A's non-stub note count, link count, and tag count
      const sessionB = getSession('READ');
      try {
        const bStats = await sessionB.run(
          `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
           WHERE n.isStub = false
           OPTIONAL MATCH (n)-[r:LINKS_TO]->(target:Note)
           OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
           RETURN count(DISTINCT n) AS notesCount,
                  count(DISTINCT r) AS linksCount,
                  count(DISTINCT t) AS tagsCount`,
          { userId: userB }
        );

        const userBNotesCount = bStats.records[0].get('notesCount').toNumber();
        const userBLinksCount = bStats.records[0].get('linksCount').toNumber();
        const userBTagsCount = bStats.records[0].get('tagsCount').toNumber();

        expect(userBNotesCount).toBe(userANotesCount);
        expect(userBLinksCount).toBe(userALinksCount);
        expect(userBTagsCount).toBe(userATagsCount);
      } finally {
        await sessionB.close();
      }
    });

    it('enforces cross-user isolation: User B export contains 0 notes from User A', async () => {
      // User B exports their notes
      const exportRes = await request(app)
        .get('/export')
        .set('Authorization', `Bearer ${tokenB}`)
        .buffer(true)
        .parse((res, callback) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => callback(null, Buffer.concat(chunks)));
        });

      expect(exportRes.status).toBe(200);
      const userBFiles = unzipBuffer(exportRes.body);

      // Verify that no User A IDs or leakage exists
      for (const f of userBFiles) {
        const text = f.buffer.toString('utf8');
        expect(text).not.toContain(userA);
      }
    });
  });
});
