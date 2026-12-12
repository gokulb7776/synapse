import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const { mockState, makeTx, mockReadRun, mockReadClose } = vi.hoisted(() => {
  const mockState = {
    totalGlobalNodes: 100,
    userTotalNotes: 10,
    existingTargets: [],
    existingNorms: [],
    oldNote: {
      id: 'note-1',
      title: 'Existing Note',
      titleNorm: 'existing note',
      body: 'Original body',
      isStub: false,
      seeded: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    oldLinks: [],
    readRunCalls: 0,
  };

  const mockReadRun = vi.fn(async (query) => {
    if (query.includes('RETURN count(n) AS total')) {
      mockState.readRunCalls += 1;
      return {
        records: [
          {
            get: (key) => (key === 'total' ? mockState.totalGlobalNodes : null),
          },
        ],
      };
    }
    if (query.includes('RETURN count(n) AS totalCount')) {
      return {
        records: [
          {
            get: (key) => (key === 'totalCount' ? mockState.userTotalNotes : null),
          },
        ],
      };
    }
    if (query.includes('OPTIONAL MATCH (n)-[:LINKS_TO]->(linked:Note)')) {
      return {
        records: [
          {
            get: (key) => {
              if (key === 'note') return mockState.oldNote;
              if (key === 'oldLinks') return mockState.oldLinks;
              if (key === 'oldTags') return [];
              return null;
            },
          },
        ],
      };
    }
    return { records: [] };
  });

  const mockReadClose = vi.fn().mockResolvedValue(undefined);

  function makeTx() {
    return {
      run: vi.fn(async (query) => {
        if (query.includes('RETURN count(n) AS totalCount')) {
          return {
            records: [
              {
                get: (key) => {
                  if (key === 'totalCount') return mockState.userTotalNotes;
                  if (key === 'existingLinkTargets' || key === 'existingTargets') {
                    return mockState.existingTargets;
                  }
                  return null;
                },
              },
            ],
          };
        }
        if (query.includes('RETURN count(n) AS existingTotal')) {
          return {
            records: [
              {
                get: (key) => {
                  if (key === 'existingTotal') return mockState.userTotalNotes;
                  if (key === 'existingNorms') return mockState.existingNorms;
                  return null;
                },
              },
            ],
          };
        }
        if (query.includes('OPTIONAL MATCH (n)-[:LINKS_TO]->(linked:Note)')) {
          return {
            records: [
              {
                get: (key) => {
                  if (key === 'note') return mockState.oldNote;
                  if (key === 'oldLinks') return mockState.oldLinks;
                  if (key === 'oldTags') return [];
                  return null;
                },
              },
            ],
          };
        }
        if (query.includes('RETURN n.body AS body')) {
          return {
            records: [
              {
                get: () => mockState.oldNote.body,
              },
            ],
          };
        }
        return { records: [] };
      }),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
    };
  }

  return { mockState, makeTx, mockReadRun, mockReadClose };
});

vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
      if (token.startsWith('token-')) {
        const uid = token.slice('token-'.length);
        return { uid, email: `${uid}@example.com` };
      }
      throw new Error('Invalid token');
    }),
    createCustomToken: vi.fn(async (uid) => `custom-${uid}`),
  },
  default: {},
}));

vi.mock('../src/config/neo4j.js', () => ({
  verifyConnection: vi.fn(async () => true),
  closeDriver: vi.fn(async () => {}),
  getSession: vi.fn((mode) => {
    if (mode === 'READ') {
      return {
        run: mockReadRun,
        close: mockReadClose,
      };
    }
    return {
      run: mockReadRun,
      beginTransaction: vi.fn(() => makeTx()),
      close: mockReadClose,
    };
  }),
}));

vi.mock('../src/services/insightsService.js', async () => {
  const actual = await vi.importActual('../src/services/insightsService.js');
  return {
    ...actual,
    scheduleDebouncedRecompute: vi.fn(),
  };
});

import app from '../src/index.js';
import {
  checkGlobalCapacity,
  resetCapacityCache,
  setCapacityCacheForTest,
  MAX_NOTES_PER_USER,
  MAX_TAGS_PER_NOTE,
  MAX_LINKS_PER_NOTE,
  MAX_BODY_CHARS,
  GLOBAL_NODE_CAPACITY_LIMIT,
} from '../src/config/quotas.js';

describe('Free-Tier Quotas, Global Capacity Guard & Rate Limits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetCapacityCache();
    mockState.totalGlobalNodes = 100;
    mockState.userTotalNotes = 10;
    mockState.existingTargets = [];
    mockState.existingNorms = [];
    mockState.oldLinks = [];
    mockState.readRunCalls = 0;
  });

  it('enforces 50,000-character body limit on note create and update (400)', async () => {
    const oversizedBody = 'a'.repeat(MAX_BODY_CHARS + 1);

    const createRes = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-quota-user-body')
      .set('X-Forwarded-For', '198.51.100.1')
      .send({ title: 'Too Big', body: oversizedBody });
    expect(createRes.status).toBe(400);

    const updateRes = await request(app)
      .put('/notes/note-1')
      .set('Authorization', 'Bearer token-quota-user-body')
      .set('X-Forwarded-For', '198.51.100.1')
      .send({ body: oversizedBody });
    expect(updateRes.status).toBe(400);
  });

  it('enforces max 20 tags per note on create and update (400)', async () => {
    const tooManyTags = Array.from({ length: MAX_TAGS_PER_NOTE + 1 }, (_, i) => `#tag${i}`).join(' ');
    const exactTags = Array.from({ length: MAX_TAGS_PER_NOTE }, (_, i) => `#tag${i}`).join(' ');

    const badCreate = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-quota-user-tags')
      .set('X-Forwarded-For', '198.51.100.2')
      .send({ title: '21 Tags', body: tooManyTags });
    expect(badCreate.status).toBe(400);
    expect(badCreate.body.code).toBe('QUOTA_TAGS_EXCEEDED');

    const badUpdate = await request(app)
      .put('/notes/note-1')
      .set('Authorization', 'Bearer token-quota-user-tags')
      .set('X-Forwarded-For', '198.51.100.2')
      .send({ body: tooManyTags });
    expect(badUpdate.status).toBe(400);
    expect(badUpdate.body.code).toBe('QUOTA_TAGS_EXCEEDED');

    const okCreate = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-quota-user-tags')
      .set('X-Forwarded-For', '198.51.100.2')
      .send({ title: '20 Tags OK', body: exactTags });
    expect(okCreate.status).toBe(201);
  });

  it('enforces max 200 outgoing links per note on create and update (400)', async () => {
    const tooManyLinks = Array.from({ length: MAX_LINKS_PER_NOTE + 1 }, (_, i) => `[[Link ${i}]]`).join(' ');
    const exactLinks = Array.from({ length: MAX_LINKS_PER_NOTE }, (_, i) => `[[Link ${i}]]`).join(' ');

    const badCreate = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-quota-user-links')
      .set('X-Forwarded-For', '198.51.100.3')
      .send({ title: '201 Links', body: tooManyLinks });
    expect(badCreate.status).toBe(400);
    expect(badCreate.body.code).toBe('QUOTA_LINKS_EXCEEDED');

    const badUpdate = await request(app)
      .put('/notes/note-1')
      .set('Authorization', 'Bearer token-quota-user-links')
      .set('X-Forwarded-For', '198.51.100.3')
      .send({ body: tooManyLinks });
    expect(badUpdate.status).toBe(400);
    expect(badUpdate.body.code).toBe('QUOTA_LINKS_EXCEEDED');

    const okCreate = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-quota-user-links')
      .set('X-Forwarded-For', '198.51.100.3')
      .send({ title: '200 Links OK', body: exactLinks });
    expect(okCreate.status).toBe(201);
  });

  it('enforces max 1,000 notes (including stubs) per user on create, update, and import', async () => {
    mockState.userTotalNotes = MAX_NOTES_PER_USER;

    const createAtCap = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-quota-user-cap')
      .set('X-Forwarded-For', '198.51.100.4')
      .send({ title: 'Over 1000', body: 'Hello' });
    expect(createAtCap.status).toBe(403);
    expect(createAtCap.body.code).toBe('QUOTA_NOTES_EXCEEDED');

    // At 999 existing notes/stubs, creating a note with [[Brand New Stub]] adds 2 nodes -> rejected
    mockState.userTotalNotes = MAX_NOTES_PER_USER - 1;
    const createPlusStub = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-quota-user-cap')
      .set('X-Forwarded-For', '198.51.100.4')
      .send({ title: 'Note 1000', body: 'Links to [[Brand New Stub]]' });
    expect(createPlusStub.status).toBe(403);
    expect(createPlusStub.body.code).toBe('QUOTA_NOTES_EXCEEDED');

    // Updating an existing note to add a new stub when already at 1000 notes is rejected
    mockState.userTotalNotes = MAX_NOTES_PER_USER;
    const updateAddsStub = await request(app)
      .put('/notes/note-1')
      .set('Authorization', 'Bearer token-quota-user-cap')
      .set('X-Forwarded-For', '198.51.100.4')
      .send({ body: 'Links to [[Another Stub]]' });
    expect(updateAddsStub.status).toBe(403);
    expect(updateAddsStub.body.code).toBe('QUOTA_NOTES_EXCEEDED');

    // Importing when total + new > 1000 is rejected cleanly
    const importRes = await request(app)
      .post('/import')
      .set('Authorization', 'Bearer token-quota-user-cap')
      .set('X-Forwarded-For', '198.51.100.4')
      .attach('files', Buffer.from('# Imported Note\n\nBody text'), 'imported.md');
    expect(importRes.status).toBe(403);
    expect(importRes.body.code).toBe('QUOTA_NOTES_EXCEEDED');
  });

  it('caches global node count for 60s and returns 503 capacity_reached above 150k while keeping reads working', async () => {
    mockState.totalGlobalNodes = 42000;
    const first = await checkGlobalCapacity();
    const second = await checkGlobalCapacity();
    expect(first).toEqual({ totalNodes: 42000, exceeded: false });
    expect(second).toEqual({ totalNodes: 42000, exceeded: false });
    expect(mockState.readRunCalls).toBe(1);

    // Seed cache above 150,000 nodes
    setCapacityCacheForTest(GLOBAL_NODE_CAPACITY_LIMIT + 1);

    // Note creation returns 503 { error: 'capacity_reached' }
    const postRes = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-capacity-user')
      .set('X-Forwarded-For', '198.51.100.5')
      .send({ title: 'Blocked Write', body: 'Hello' });
    expect(postRes.status).toBe(503);
    expect(postRes.body).toEqual({ error: 'capacity_reached' });

    // Import returns 503 { error: 'capacity_reached' }
    const importRes = await request(app)
      .post('/import')
      .set('Authorization', 'Bearer token-capacity-user')
      .set('X-Forwarded-For', '198.51.100.5')
      .attach('files', Buffer.from('# Hi\n\nTest'), 'hi.md');
    expect(importRes.status).toBe(503);
    expect(importRes.body).toEqual({ error: 'capacity_reached' });

    // Reads keep working (200)
    const getNotesRes = await request(app)
      .get('/notes')
      .set('Authorization', 'Bearer token-capacity-user')
      .set('X-Forwarded-For', '198.51.100.5');
    expect(getNotesRes.status).toBe(200);

    const getGraphRes = await request(app)
      .get('/graph')
      .set('Authorization', 'Bearer token-capacity-user')
      .set('X-Forwarded-For', '198.51.100.5');
    expect(getGraphRes.status).toBe(200);
  });

  it('enforces per-user write rate limit (120 write req/min/user)', async () => {
    const uid = 'rate-write-user-a';
    const ip = '198.51.100.6';

    for (let i = 0; i < 120; i++) {
      const res = await request(app)
        .post('/notes')
        .set('Authorization', `Bearer token-${uid}`)
        .set('X-Forwarded-For', ip)
        .send({ title: `Note ${i}`, body: 'ok' });
      expect(res.status).toBe(201);
    }

    const blocked = await request(app)
      .post('/notes')
      .set('Authorization', `Bearer token-${uid}`)
      .set('X-Forwarded-For', ip)
      .send({ title: 'Note 121', body: 'blocked' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('WRITE_RATE_LIMIT_EXCEEDED');

    // Different user on another IP still succeeds
    const otherUser = await request(app)
      .post('/notes')
      .set('Authorization', 'Bearer token-rate-write-user-b')
      .set('X-Forwarded-For', '198.51.100.7')
      .send({ title: 'User B Note', body: 'ok' });
    expect(otherUser.status).toBe(201);
  });

  it('enforces global per-IP rate limit (300 req/min/IP behind trust proxy)', async () => {
    const ip = '198.51.100.99';

    for (let i = 0; i < 300; i++) {
      const res = await request(app)
        .get('/health')
        .set('X-Forwarded-For', ip);
      expect(res.status).toBe(200);
    }

    const limited = await request(app)
      .get('/health')
      .set('X-Forwarded-For', ip);
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('RATE_LIMIT_EXCEEDED');

    const otherIp = await request(app)
      .get('/health')
      .set('X-Forwarded-For', '198.51.100.100');
    expect(otherIp.status).toBe(200);
  });
});
