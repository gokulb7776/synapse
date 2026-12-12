import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { getSession, closeDriver } from '../src/config/neo4j.js';
import { parseNote, normalizeTitle, extractSnippet } from '../src/utils/parser.js';

vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
      if (token === 'token-editor-user') {
        return { uid: 'test-editor-edge-user', email: 'editor-test@example.com' };
      }
      throw new Error('Invalid token');
    }),
    createCustomToken: vi.fn(),
  },
  default: {},
}));

import app from '../src/index.js';

const USER_ID = 'test-editor-edge-user';

async function clearTestUser() {
  const session = getSession('WRITE');
  try {
    await session.run(
      `MATCH (u:User {id: $uid})-[:OWNS]->(n:Note) DETACH DELETE n`,
      { uid: USER_ID }
    );
    await session.run(`MATCH (t:Tag {ownerId: $uid}) DETACH DELETE t`, { uid: USER_ID });
    await session.run(`MATCH (u:User {id: $uid}) DETACH DELETE u`, { uid: USER_ID });
  } finally {
    await session.close();
  }
}

describe('Editor Edge Cases (Live Neo4j)', () => {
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

  it('enforces 200-char title limit, empty title rejection, and duplicate title 409', async () => {
    const tooLong = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-editor-user')
      .send({ title: 'A'.repeat(201), body: 'test' });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.details?.title?.[0]).toContain('200');

    const empty = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-editor-user')
      .send({ title: '   ', body: 'test' });
    expect(empty.status).toBe(400);
    expect(empty.body.details?.title?.[0]).toContain('Title is required');

    const exact200 = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-editor-user')
      .send({ title: 'B'.repeat(200), body: 'valid' });
    expect(exact200.status).toBe(201);

    const dup = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-editor-user')
      .send({ title: 'b'.repeat(200), body: 'dup' });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('DUPLICATE_TITLE');
  });

  it('detects stale expectedUpdatedAt and returns 409 NOTE_CONFLICT unless force=true', async () => {
    const created = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-editor-user')
      .send({ title: 'Concurrent Note', body: 'v1' });
    expect(created.status).toBe(201);
    const id = created.body.id;
    const t1 = created.body.updatedAt;

    // Tab 1 saves v2 cleanly
    const tab1Save = await request(app)
      .put(`/notes/${id}`)
      .set('Authorization', 'Bearer token-editor-user')
      .send({ title: 'Concurrent Note', body: 'v2 from tab 1', expectedUpdatedAt: t1 });
    expect(tab1Save.status).toBe(200);
    expect(tab1Save.body.body).toBe('v2 from tab 1');

    // Tab 2 still holds stale timestamp t1 -> rejected with 409 NOTE_CONFLICT
    const tab2Conflict = await request(app)
      .put(`/notes/${id}`)
      .set('Authorization', 'Bearer token-editor-user')
      .send({ title: 'Concurrent Note', body: 'v2 from tab 2', expectedUpdatedAt: t1 });
    expect(tab2Conflict.status).toBe(409);
    expect(tab2Conflict.body.code).toBe('NOTE_CONFLICT');
    expect(tab2Conflict.body.currentNote?.body).toBe('v2 from tab 1');

    // Tab 2 explicitly clicks Overwrite anyway -> force: true succeeds
    const tab2Force = await request(app)
      .put(`/notes/${id}`)
      .set('Authorization', 'Bearer token-editor-user')
      .send({ title: 'Concurrent Note', body: 'v2 forced', expectedUpdatedAt: t1, force: true });
    expect(tab2Force.status).toBe(200);
    expect(tab2Force.body.body).toBe('v2 forced');
  });

  it('handles emoji, unicode, RTL, and titles with [ ] # | / \\ and trailing spaces cleanly', async () => {
    const specialTitle = 'Project [v2] #1 / \\ Café 🚀 مرحبا   ';
    const expectedTrimmed = 'Project [v2] #1 / \\ Café 🚀 مرحبا';

    const parsed = parseNote(`Linking to [[${specialTitle}|alias text]] and [[Other [a] \\ b]]`);
    expect(parsed.links).toContain(normalizeTitle(expectedTrimmed));
    expect(parsed.links).toContain('other [a] \\ b');

    const target = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-editor-user')
      .send({ title: specialTitle, body: 'Unicode 🚀 שלום مرحبا' });
    expect(target.status).toBe(201);
    expect(target.body.title).toBe(expectedTrimmed);

    const linker = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-editor-user')
      .send({ title: 'RTL & Symbols Linker', body: `Check [[${expectedTrimmed}]] inside context.` });
    expect(linker.status).toBe(201);

    const backlinks = await request(app)
      .get(`/notes/${target.body.id}/backlinks`)
      .set('Authorization', 'Bearer token-editor-user');
    expect(backlinks.status).toBe(200);
    expect(backlinks.body).toHaveLength(1);
    expect(backlinks.body[0].title).toBe('RTL & Symbols Linker');
    expect(extractSnippet(linker.body.body, expectedTrimmed)).toContain(expectedTrimmed);
  });

  it('converts deleted note with incoming links into a stub and fully deletes isolated note', async () => {
    const target = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-editor-user')
      .send({ title: 'Target Note', body: 'Real body #topic' });
    expect(target.status).toBe(201);

    const source = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-editor-user')
      .send({ title: 'Source Note', body: 'Points to [[Target Note]]' });
    expect(source.status).toBe(201);

    // Delete Target Note while Source Note still links to it -> becomes a stub!
    const delWithIncoming = await request(app)
      .delete(`/notes/${target.body.id}`)
      .set('Authorization', 'Bearer token-editor-user');
    expect(delWithIncoming.status).toBe(204);

    const afterDelete = await request(app)
      .get(`/notes/${target.body.id}`)
      .set('Authorization', 'Bearer token-editor-user');
    expect(afterDelete.status).toBe(200);
    expect(afterDelete.body.isStub).toBe(true);
    expect(afterDelete.body.body).toBe('');

    // Delete Source Note (which has 0 incoming links) -> fully deleted + orphan stub cleaned up!
    const delSource = await request(app)
      .delete(`/notes/${source.body.id}`)
      .set('Authorization', 'Bearer token-editor-user');
    expect(delSource.status).toBe(204);

    const checkStub = await request(app)
      .get(`/notes/${target.body.id}`)
      .set('Authorization', 'Bearer token-editor-user');
    expect(checkStub.status).toBe(404);
  });
});
