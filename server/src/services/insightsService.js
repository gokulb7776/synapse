import { isDemoUser } from '../config/demo.js';
/**
 * Insights Service — PageRank and Louvain community detection using Graphology.
 * Strictly scoped through (:User {id: $userId})-[:OWNS]->(n).
 * Stubs are excluded from both the graph and the results.
 * PageRank & Louvain are computed in a worker_thread to prevent event-loop blocking.
 */
import { Worker } from 'worker_threads';
import path from 'path';
import { fileURLToPath } from 'url';
import { getSession } from '../config/neo4j.js';
import { computeGraphAlgorithms } from '../workers/insightsWorker.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const workerPath = path.resolve(__dirname, '../workers/insightsWorker.js');

const lastManualRecompute = new Map();
const debounceTimers = new Map();
const activeWorkers = new Set();
const initialComputeLocks = new Map();

function computeInitialOnce(userId) {
  if (initialComputeLocks.has(userId)) {
    return initialComputeLocks.get(userId);
  }
  const promise = computeInsights(userId).finally(() => {
    initialComputeLocks.delete(userId);
  });
  initialComputeLocks.set(userId, promise);
  return promise;
}

/**
 * Run PageRank and Louvain in a worker_thread to avoid blocking the main event loop.
 * Falls back to synchronous execution if worker instantiation fails.
 */
export function runInsightsInWorker(nodeIds, edges, seed = 42) {
  return new Promise((resolve, reject) => {
    try {
      const worker = new Worker(workerPath, {
        workerData: { nodeIds, edges, seed },
      });
      activeWorkers.add(worker);
      const cleanup = () => activeWorkers.delete(worker);

      worker.on('message', (result) => {
        cleanup();
        if (result && result.error) {
          reject(new Error(result.error));
        } else {
          resolve(result);
        }
      });
      worker.on('error', () => {
        cleanup();
        try {
          resolve(computeGraphAlgorithms(nodeIds, edges, seed));
        } catch (fallbackErr) {
          reject(fallbackErr);
        }
      });
      worker.on('exit', (code) => {
        cleanup();
        if (code !== 0) {
          try {
            resolve(computeGraphAlgorithms(nodeIds, edges, seed));
          } catch (fallbackErr) {
            reject(fallbackErr);
          }
        }
      });
    } catch {
      resolve(computeGraphAlgorithms(nodeIds, edges, seed));
    }
  });
}

export function cancelPendingRecompute(userId) {
  if (debounceTimers.has(userId)) {
    clearTimeout(debounceTimers.get(userId));
    debounceTimers.delete(userId);
  }
  lastManualRecompute.delete(userId);
}

/**
 * Cancel all pending debounce timers and terminate active worker threads (for graceful shutdown).
 */
export async function terminateActiveWorkers() {
  for (const timer of debounceTimers.values()) {
    clearTimeout(timer);
  }
  debounceTimers.clear();

  const terminations = [];
  for (const worker of activeWorkers) {
    terminations.push(worker.terminate().catch(() => {}));
  }
  activeWorkers.clear();
  await Promise.all(terminations);
}

/**
 * Schedule a background recompute debounced 5 seconds after the user's last write.
 * Note: recompute debounce and rate limits are in memory and are lost on restart.
 * @param {string} userId
 */
export function scheduleDebouncedRecompute(userId) {
  if (isDemoUser(userId)) return;
  if (debounceTimers.has(userId)) {
    clearTimeout(debounceTimers.get(userId));
  }
  const timer = setTimeout(async () => {
    debounceTimers.delete(userId);
    try {
      await computeInsights(userId);
    } catch (err) {
      console.error(`[insights] Background recompute error for user ${userId}:`, err);
    }
  }, 5000);

  if (timer.unref) timer.unref();
  debounceTimers.set(userId, timer);
}

/**
 * Cancel any pending background debounced timer (useful in tests).
 * @param {string} userId
 */
export function cancelDebouncedRecompute(userId) {
  if (debounceTimers.has(userId)) {
    clearTimeout(debounceTimers.get(userId));
    debounceTimers.delete(userId);
  }
}

/**
 * Check and enforce the 10-second manual recompute rate limit per user.
 * Note: rate limits are held in memory and lost on restart.
 * @param {string} userId
 * @returns {{ allowed: boolean, retryAfter?: number }}
 */
export function checkRecomputeRateLimit(userId) {
  const now = Date.now();
  const lastRun = lastManualRecompute.get(userId) || 0;
  const elapsed = now - lastRun;
  if (elapsed < 10000) {
    const retryAfter = Math.ceil((10000 - elapsed) / 1000);
    return { allowed: false, retryAfter };
  }
  lastManualRecompute.set(userId, now);
  return { allowed: true };
}

/**
 * Compute PageRank and Louvain communities for a user's non-stub notes.
 * Caps at 5,000 notes. Persists pageRank and communityId on Note nodes,
 * and computedAt on the User node. Offloads graph computation to worker_thread.
 *
 * @param {string} userId
 * @returns {Promise<{ topNotes: Array, communitySizes: Record<string, number>, computedAt: string, capped: boolean }>}
 */
export async function computeInsights(userId) {
  const session = getSession('WRITE');
  try {
    const nowIso = new Date().toISOString();

    // 1. Fetch non-stub notes for this user (up to 5001 to detect cap)
    const notesResult = await session.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
       WHERE NOT coalesce(n.isStub, false)
       RETURN n.id AS id, n.title AS title
       ORDER BY n.updatedAt DESC
       LIMIT 5001`,
      { userId }
    );

    const totalFetched = notesResult.records.length;
    const isCapped = totalFetched > 5000;
    const noteRecords = isCapped ? notesResult.records.slice(0, 5000) : notesResult.records;

    // Handle empty graph
    if (noteRecords.length === 0) {
      await session.run(
        `MATCH (u:User {id: $userId})
         SET u.computedAt = $computedAt`,
        { userId, computedAt: nowIso }
      );
      return {
        topNotes: [],
        communitySizes: {},
        computedAt: nowIso,
        capped: false,
      };
    }

    const noteMap = new Map();
    const nodeIds = [];
    for (const r of noteRecords) {
      const id = r.get('id');
      const title = r.get('title');
      nodeIds.push(id);
      noteMap.set(id, { id, title });
    }

    // 2. Fetch LINKS_TO edges between these non-stub notes
    const edgesResult = await session.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(source:Note)-[:LINKS_TO]->(target:Note)<-[:OWNS]-(u)
       WHERE NOT coalesce(source.isStub, false)
         AND NOT coalesce(target.isStub, false)
         AND source.id IN $nodeIds
         AND target.id IN $nodeIds
       RETURN DISTINCT source.id AS source, target.id AS target`,
      { userId, nodeIds }
    );

    const edges = edgesResult.records.map(r => ({
      source: r.get('source'),
      target: r.get('target'),
    }));

    // 3. Compute PageRank and Louvain in worker_thread (event loop stays free)
    const { pageRanks, communitySizes, updates } = await runInsightsInWorker(nodeIds, edges, 42);

    // 4. Persist in Neo4j batch
    await session.run(
      `UNWIND $updates AS u
       MATCH (usr:User {id: $userId})-[:OWNS]->(n:Note {id: u.id})
       SET n.pageRank = u.pageRank,
           n.communityId = u.communityId`,
      { userId, updates }
    );

    // Persist computedAt on User
    await session.run(
      `MATCH (u:User {id: $userId})
       SET u.computedAt = $computedAt`,
      { userId, computedAt: nowIso }
    );

    // Sort notes by score descending for topNotes
    const notesWithScores = [];
    for (const id of nodeIds) {
      notesWithScores.push({
        id,
        title: noteMap.get(id).title,
        score: pageRanks[id] || 0,
      });
    }
    notesWithScores.sort((a, b) => b.score - a.score);
    const topNotes = notesWithScores.slice(0, 10).map(n => ({
      id: n.id,
      title: n.title,
      score: Number(n.score.toFixed(6)),
    }));

    const nodeMetrics = {};
    for (const u of updates) {
      nodeMetrics[u.id] = {
        pageRank: u.pageRank,
        communityId: u.communityId,
      };
    }

    return {
      topNotes,
      communitySizes,
      nodeMetrics,
      computedAt: nowIso,
      capped: isCapped,
    };
  } finally {
    await session.close();
  }
}

/**
 * Fetch insights for a user. If insights have already been computed, reads
 * persisted values from Neo4j. If never computed yet (including demo user's
 * first GET /insights), computes and persists results once.
 *
 * @param {string} userId
 * @returns {Promise<{ topNotes: Array, communitySizes: Record<string, number>, computedAt: string, capped: boolean }>}
 */
export async function getInsights(userId) {
  let needsInitialCompute = false;
  let computedAtStr = null;
  const communitySizes = {};
  const topNotes = [];
  const nodeMetrics = {};

  const session = getSession('READ');
  try {
    const userResult = await session.run(
      `MATCH (u:User {id: $userId})
       RETURN u.computedAt AS computedAt`,
      { userId }
    );

    const computedAt = userResult.records[0]?.get('computedAt');
    if (!computedAt) {
      needsInitialCompute = true;
    } else {
      computedAtStr = typeof computedAt === 'object' && computedAt?.toString ? computedAt.toString() : String(computedAt);

      // Fetch notes with persisted pageRank & communityId
      const notesResult = await session.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
         WHERE NOT coalesce(n.isStub, false) AND n.pageRank IS NOT NULL
         RETURN n.id AS id, n.title AS title, n.pageRank AS score, n.communityId AS communityId
         ORDER BY n.pageRank DESC`,
        { userId }
      );

      if (notesResult.records.length === 0) {
        const uncomputedCheck = await session.run(
          `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
           WHERE NOT coalesce(n.isStub, false)
           RETURN count(n) AS realCount`,
          { userId }
        );
        const rawCount = uncomputedCheck.records[0]?.get('realCount');
        const realCount = typeof rawCount === 'object' && rawCount?.toNumber ? rawCount.toNumber() : Number(rawCount || 0);
        if (realCount > 0) {
          needsInitialCompute = true;
        }
      }

      if (!needsInitialCompute) {
        notesResult.records.forEach((r, idx) => {
          const id = r.get('id');
          const title = r.get('title');
          const rawScore = r.get('score');
          const score = typeof rawScore === 'object' && rawScore?.toNumber ? rawScore.toNumber() : Number(rawScore || 0);
          const rawComm = r.get('communityId');
          const communityId = typeof rawComm === 'object' && rawComm?.toNumber ? rawComm.toNumber() : Number(rawComm ?? 0);

          const commKey = String(communityId);
          communitySizes[commKey] = (communitySizes[commKey] || 0) + 1;
          nodeMetrics[id] = { pageRank: score, communityId };

          if (idx < 10) {
            topNotes.push({ id, title, score });
          }
        });
      }
    }
  } finally {
    await session.close();
  }

  if (needsInitialCompute) {
    return await computeInitialOnce(userId);
  }

  return {
    topNotes,
    communitySizes,
    nodeMetrics,
    computedAt: computedAtStr,
    capped: false,
  };
}
