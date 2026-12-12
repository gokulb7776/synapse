/**
 * Account deletion service.
 * Deletes all user-owned Neo4j entities in batches and deletes the Firebase Auth user.
 */
import { getSession } from '../config/neo4j.js';
import { auth } from '../config/firebase.js';
import { isDemoUser } from '../config/demo.js';
import { toCount } from '../config/quotas.js';
import { cancelPendingRecompute } from './insightsService.js';
import { logRedactedError } from '../utils/errors.js';

const DEFAULT_BATCH_SIZE = 500;

/**
 * Permanently delete a user's notes, stubs, tags, User node, and Firebase Auth account.
 *
 * Order of operations (designed so every failure mode is safe & retryable):
 * 1. Delete Neo4j data first (notes/stubs, tags, User) in idempotent batches.
 *    If DB deletion fails mid-way, Firebase Auth credentials remain valid so the user
 *    stays authenticated and can safely retry DELETE /account to finish cleanup.
 * 2. Delete the Firebase Auth user via Admin SDK (ignoring `auth/user-not-found`).
 *    If Firebase deletion fails after DB cleanup, zero user notes remain in Neo4j and
 *    the user's token still allows retrying DELETE /account idempotently.
 *
 * @param {string} userId
 * @param {number} [batchSize=500]
 */
export async function deleteUserAccount(userId, batchSize = DEFAULT_BATCH_SIZE) {
  if (isDemoUser(userId)) {
    return { error: 'Demo account is read-only and cannot be deleted', status: 403, code: 'DEMO_READ_ONLY' };
  }

  cancelPendingRecompute(userId);

  const session = getSession('WRITE');
  let notesDeleted = 0;
  let tagsDeleted = 0;
  let userDeleted = 0;

  try {
    // 1. Delete user's notes (including stubs) and their relationships in batches
    while (true) {
      const res = await session.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
         WITH n LIMIT toInteger($batchSize)
         DETACH DELETE n
         RETURN count(n) AS deleted`,
        { userId, batchSize }
      );
      const count = toCount(res.records[0]?.get('deleted'));
      notesDeleted += count;
      if (count < batchSize) break;
    }

    // 2. Delete user's owned Tag nodes in batches
    while (true) {
      const res = await session.run(
        `MATCH (t:Tag {ownerId: $userId})
         WITH t LIMIT toInteger($batchSize)
         DETACH DELETE t
         RETURN count(t) AS deleted`,
        { userId, batchSize }
      );
      const count = toCount(res.records[0]?.get('deleted'));
      tagsDeleted += count;
      if (count < batchSize) break;
    }

    // 3. Delete the User node itself
    const userRes = await session.run(
      `MATCH (u:User {id: $userId})
       DETACH DELETE u
       RETURN count(u) AS deleted`,
      { userId }
    );
    userDeleted = toCount(userRes.records[0]?.get('deleted'));
  } finally {
    await session.close();
  }

  // 4. Delete Firebase Auth user via Admin SDK (skipped only under local dev-bypass)
  const isDevBypass =
    process.env.NODE_ENV !== 'production' && process.env.DEV_AUTH_BYPASS === 'true';

  if (!isDevBypass) {
    try {
      await auth.deleteUser(userId);
    } catch (err) {
      if (err?.code !== 'auth/user-not-found') {
        logRedactedError('account:firebase-delete', err);
        return {
          error: 'Account data was removed, but authentication cleanup failed temporarily. Please retry deleting your account.',
          status: 502,
          code: 'FIREBASE_DELETE_FAILED',
        };
      }
    }
  }

  return {
    deleted: true,
    notesDeleted,
    tagsDeleted,
    userDeleted,
  };
}
