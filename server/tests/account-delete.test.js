import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const {
  dbState,
  mockDeleteUser,
  mockSessionRun,
  mockSessionClose,
} = vi.hoisted(() => {
  const dbState = {
    users: new Map(),
  };

  function resetDb() {
    dbState.users = new Map([
      [
        'user-a',
        {
          notes: [
            { id: 'a-note-1', isStub: false },
            { id: 'a-stub-1', isStub: true },
            { id: 'a-note-2', isStub: false },
          ],
          tags: ['ai', 'graph'],
          userExists: true,
        },
      ],
      [
        'user-b',
        {
          notes: [
            { id: 'b-note-1', isStub: false },
            { id: 'b-stub-1', isStub: true },
          ],
          tags: ['private'],
          userExists: true,
        },
      ],
    ]);
  }
  resetDb();

  const mockDeleteUser = vi.fn(async () => {});

  const mockSessionRun = vi.fn(async (query, params = {}) => {
    const userId = params.userId;
    if (query.includes('MERGE (u:User {id: $uid})')) {
      return { records: [] };
    }

    const bucket = dbState.users.get(userId);
    if (!bucket) {
      return { records: [{ get: () => 0 }] };
    }

    if (query.includes('MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)')) {
      const limit = Number(params.batchSize || 500);
      const batch = bucket.notes.splice(0, limit);
      return {
        records: [{ get: (k) => (k === 'deleted' ? batch.length : null) }],
      };
    }

    if (query.includes('MATCH (t:Tag {ownerId: $userId})')) {
      const limit = Number(params.batchSize || 500);
      const batch = bucket.tags.splice(0, limit);
      return {
        records: [{ get: (k) => (k === 'deleted' ? batch.length : null) }],
      };
    }

    if (query.includes('MATCH (u:User {id: $userId})') && query.includes('DETACH DELETE u')) {
      const existed = bucket.userExists ? 1 : 0;
      bucket.userExists = false;
      return {
        records: [{ get: (k) => (k === 'deleted' ? existed : null) }],
      };
    }

    return { records: [] };
  });

  const mockSessionClose = vi.fn().mockResolvedValue(undefined);

  return {
    dbState,
    mockDeleteUser,
    mockSessionRun,
    mockSessionClose,
    resetDb,
  };
});

vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
      if (token === 'token-demo') {
        return { uid: 'demo-user-synapse', email: 'demo@synapse.local' };
      }
      if (token === 'token-user-a') {
        return { uid: 'user-a', email: 'a@example.com' };
      }
      if (token === 'token-user-b') {
        return { uid: 'user-b', email: 'b@example.com' };
      }
      throw new Error('Invalid token');
    }),
    deleteUser: mockDeleteUser,
    createCustomToken: vi.fn(),
  },
  default: {},
}));

vi.mock('../src/config/neo4j.js', () => ({
  verifyConnection: vi.fn(async () => true),
  closeDriver: vi.fn(async () => {}),
  getSession: vi.fn(() => ({
    run: mockSessionRun,
    close: mockSessionClose,
  })),
}));

import app from '../src/index.js';
import { deleteUserAccount } from '../src/services/accountService.js';

describe('Account Deletion (DELETE /account)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbState.users = new Map([
      [
        'user-a',
        {
          notes: [
            { id: 'a-note-1', isStub: false },
            { id: 'a-stub-1', isStub: true },
            { id: 'a-note-2', isStub: false },
          ],
          tags: ['ai', 'graph'],
          userExists: true,
        },
      ],
      [
        'user-b',
        {
          notes: [
            { id: 'b-note-1', isStub: false },
            { id: 'b-stub-1', isStub: true },
          ],
          tags: ['private'],
          userExists: true,
        },
      ],
    ]);
  });

  it('requires authentication (401 without token)', async () => {
    const res = await request(app).delete('/account');
    expect(res.status).toBe(401);
    expect(mockDeleteUser).not.toHaveBeenCalled();
  });

  it('forbids deleting the read-only demo account (403)', async () => {
    const res = await request(app)
      .delete('/account')
      .set('Authorization', 'Bearer token-demo')
      .set('X-Forwarded-For', '198.51.100.41');

    expect(res.status).toBe(403);
    expect(mockDeleteUser).not.toHaveBeenCalled();
    // Only the auth MERGE call may run; no note/tag/user delete query runs for demo user
    const deleteCalls = mockSessionRun.mock.calls.filter(([q]) => q.includes('DETACH DELETE'));
    expect(deleteCalls).toHaveLength(0);
  });

  it('deletes only caller data (notes, stubs, tags, user node) and Firebase Auth user, leaving User B untouched', async () => {
    const res = await request(app)
      .delete('/account')
      .set('Authorization', 'Bearer token-user-a')
      .set('X-Forwarded-For', '198.51.100.42');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      deleted: true,
      notesDeleted: 3,
      tagsDeleted: 2,
      userDeleted: 1,
    });

    // Firebase Auth user deleted with exact caller UID
    expect(mockDeleteUser).toHaveBeenCalledTimes(1);
    expect(mockDeleteUser).toHaveBeenCalledWith('user-a');

    // User A completely wiped
    expect(dbState.users.get('user-a')).toEqual({
      notes: [],
      tags: [],
      userExists: false,
    });

    // User B completely untouched
    expect(dbState.users.get('user-b')).toEqual({
      notes: [
        { id: 'b-note-1', isStub: false },
        { id: 'b-stub-1', isStub: true },
      ],
      tags: ['private'],
      userExists: true,
    });
  });

  it('loops in batches when notes/tags exceed batchSize and ignores auth/user-not-found', async () => {
    dbState.users.get('user-a').notes = Array.from({ length: 5 }, (_, i) => ({
      id: `n-${i}`,
      isStub: i % 2 === 0,
    }));
    dbState.users.get('user-a').tags = ['t1', 't2', 't3'];

    mockDeleteUser.mockRejectedValueOnce(
      Object.assign(new Error('User not found'), { code: 'auth/user-not-found' })
    );

    const result = await deleteUserAccount('user-a', 2);
    expect(result).toEqual({
      deleted: true,
      notesDeleted: 5,
      tagsDeleted: 3,
      userDeleted: 1,
    });

    // Notes: 5 items with batchSize 2 => 2 + 2 + 1 = 3 queries
    const noteBatchCalls = mockSessionRun.mock.calls.filter(([q]) =>
      q.includes('MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)')
    );
    expect(noteBatchCalls).toHaveLength(3);

    // Tags: 3 items with batchSize 2 => 2 + 1 = 2 queries
    const tagBatchCalls = mockSessionRun.mock.calls.filter(([q]) =>
      q.includes('MATCH (t:Tag {ownerId: $userId})')
    );
    expect(tagBatchCalls).toHaveLength(2);
  });

  it('derives UID strictly from verified token, ignoring body, query, and path params', async () => {
    const bodyAndQueryRes = await request(app)
      .delete('/account?uid=user-b&userId=user-b')
      .set('Authorization', 'Bearer token-user-a')
      .set('X-Forwarded-For', '198.51.100.43')
      .send({ uid: 'user-b', userId: 'user-b' });

    expect(bodyAndQueryRes.status).toBe(200);
    expect(mockDeleteUser).toHaveBeenCalledTimes(1);
    expect(mockDeleteUser).toHaveBeenCalledWith('user-a');
    expect(dbState.users.get('user-a').userExists).toBe(false);
    expect(dbState.users.get('user-b').notes).toHaveLength(2);

    const paramRouteRes = await request(app)
      .delete('/account/user-b')
      .set('Authorization', 'Bearer token-user-a')
      .set('X-Forwarded-For', '198.51.100.43');
    expect(paramRouteRes.status).toBe(404);
  });

  it('is safe and retryable when database deletion fails mid-way (leaves Firebase intact until retry)', async () => {
    dbState.users.get('user-a').notes = Array.from({ length: 4 }, (_, i) => ({
      id: `n-${i}`,
      isStub: false,
    }));

    // Fail on Tag deletion after notes succeeded
    mockSessionRun.mockImplementationOnce(async (q, p) => {
      // Allow auth MERGE
      return { records: [] };
    });

    // Inject transient Neo4j failure when deleting tags on first attempt
    const origImpl = mockSessionRun.getMockImplementation();
    mockSessionRun.mockImplementation(async (query, params = {}) => {
      if (query.includes('MATCH (t:Tag {ownerId: $userId})')) {
        throw Object.assign(new Error('ServiceUnavailable: transient connection reset'), {
          code: 'ServiceUnavailable',
        });
      }
      return origImpl(query, params);
    });

    const failedRes = await request(app)
      .delete('/account')
      .set('Authorization', 'Bearer token-user-a')
      .set('X-Forwarded-For', '198.51.100.44');

    expect(failedRes.status).toBe(503);
    expect(failedRes.body).toEqual({ error: 'database_unavailable' });
    // Firebase user MUST NOT have been deleted so caller can retry!
    expect(mockDeleteUser).not.toHaveBeenCalled();
    expect(dbState.users.get('user-a').notes).toHaveLength(0);
    expect(dbState.users.get('user-a').tags).toEqual(['ai', 'graph']);
    expect(dbState.users.get('user-a').userExists).toBe(true);

    // Retry once DB recovers: completes remaining tags/User cleanup and deletes Firebase Auth user
    mockSessionRun.mockImplementation(origImpl);

    const retryRes = await request(app)
      .delete('/account')
      .set('Authorization', 'Bearer token-user-a')
      .set('X-Forwarded-For', '198.51.100.44');

    expect(retryRes.status).toBe(200);
    expect(retryRes.body).toEqual({
      deleted: true,
      notesDeleted: 0,
      tagsDeleted: 2,
      userDeleted: 1,
    });
    expect(mockDeleteUser).toHaveBeenCalledTimes(1);
    expect(mockDeleteUser).toHaveBeenCalledWith('user-a');
    expect(dbState.users.get('user-a').tags).toEqual([]);
    expect(dbState.users.get('user-a').userExists).toBe(false);
  });

  it('is safe and retryable when Firebase deleteUser fails after DB cleanup (and handles sequential DB then Firebase failures)', async () => {
    const origImpl = mockSessionRun.getMockImplementation();
    let tagChecks = 0;
    mockSessionRun.mockImplementation(async (query, params = {}) => {
      if (query.includes('MATCH (t:Tag {ownerId: $userId})')) {
        tagChecks += 1;
        if (tagChecks === 1) {
          throw new Error('Unexpected transient Neo4j failure');
        }
      }
      return origImpl(query, params);
    });

    // Attempt 1: DB fails before Firebase is reached -> 500
    const firstAttempt = await request(app)
      .delete('/account')
      .set('Authorization', 'Bearer token-user-a')
      .set('X-Forwarded-For', '198.51.100.45');
    expect(firstAttempt.status).toBe(500);
    expect(mockDeleteUser).not.toHaveBeenCalled();

    // Attempt 2: DB succeeds, Firebase auth.deleteUser fails -> 502 FIREBASE_DELETE_FAILED
    mockDeleteUser.mockRejectedValueOnce(new Error('Firebase network timeout'));
    const secondAttempt = await request(app)
      .delete('/account')
      .set('Authorization', 'Bearer token-user-a')
      .set('X-Forwarded-For', '198.51.100.45');

    expect(secondAttempt.status).toBe(502);
    expect(secondAttempt.body.code).toBe('FIREBASE_DELETE_FAILED');
    // DB data is completely wiped already
    expect(dbState.users.get('user-a')).toEqual({
      notes: [],
      tags: [],
      userExists: false,
    });

    // Attempt 3: Retry completes Firebase user deletion idempotently (even after requireAuth MERGE)
    const thirdAttempt = await request(app)
      .delete('/account')
      .set('Authorization', 'Bearer token-user-a')
      .set('X-Forwarded-For', '198.51.100.45');

    expect(thirdAttempt.status).toBe(200);
    expect(thirdAttempt.body.deleted).toBe(true);
    expect(mockDeleteUser).toHaveBeenCalledTimes(2);
    expect(dbState.users.get('user-a').userExists).toBe(false);
  });
});
