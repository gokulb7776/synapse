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
});
