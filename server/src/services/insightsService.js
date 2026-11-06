/**
 * Insights Service — PageRank and Louvain community detection using Graphology.
 * Strictly scoped through (:User {id: $userId})-[:OWNS]->(n).
 * Stubs are excluded from both the graph and the results.
 */
import Graph from 'graphology';
import pagerank from 'graphology-metrics/centrality/pagerank.js';
import louvain from 'graphology-communities-louvain';
import { getSession } from '../config/neo4j.js';

const lastManualRecompute = new Map();
const debounceTimers = new Map();

/**
 * Deterministic seeded pseudo-random number generator (Mulberry32).
 * Ensures Louvain community IDs and partitionings are stable between runs.
 */
function createSeededRng(seed = 42) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Schedule a background recompute debounced 5 seconds after the user's last write.
 * @param {string} userId
 */
export function scheduleDebouncedRecompute(userId) {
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
 * and computedAt on the User node.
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

    // 3. Build directed graph for PageRank
    const directedGraph = new Graph({ type: 'directed' });
    for (const id of nodeIds) {
      directedGraph.addNode(id);
    }
    for (const e of edges) {
      if (e.source !== e.target && !directedGraph.hasEdge(e.source, e.target)) {
        directedGraph.addEdge(e.source, e.target);
      }
    }

    // Compute PageRank
    let pageRanks = {};
    if (nodeIds.length === 1) {
      pageRanks[nodeIds[0]] = 1.0;
    } else {
      try {
        pageRanks = pagerank(directedGraph, { damping: 0.85, maxIterations: 100, tolerance: 1e-6 });
      } catch (err) {
        // Fallback uniform if disconnected / edge cases
        const uniform = 1 / nodeIds.length;
        for (const id of nodeIds) {
          pageRanks[id] = uniform;
        }
      }
    }

    // 4. Build undirected projection for Louvain community detection
    const undirectedGraph = new Graph({ type: 'undirected' });
    for (const id of nodeIds) {
      undirectedGraph.addNode(id);
    }
    for (const e of edges) {
      if (e.source !== e.target && !undirectedGraph.hasEdge(e.source, e.target)) {
        undirectedGraph.addEdge(e.source, e.target);
      }
    }

    // Compute Louvain with seeded RNG for stability
    const rng = createSeededRng(42);
    let rawCommunities = {};
    try {
      rawCommunities = louvain(undirectedGraph, { rng });
    } catch {
      // Fallback: single community
      for (const id of nodeIds) {
        rawCommunities[id] = 0;
      }
    }

    // 5. Relabel communities by size (0 = largest community)
    const sizeMap = new Map();
    for (const id of nodeIds) {
      const comm = rawCommunities[id] ?? 0;
      sizeMap.set(comm, (sizeMap.get(comm) || 0) + 1);
    }

    // Sort raw communities by size descending, tiebreak by raw id string
    const sortedRaw = [...sizeMap.keys()].sort((a, b) => {
      const diff = sizeMap.get(b) - sizeMap.get(a);
      return diff !== 0 ? diff : String(a).localeCompare(String(b));
    });

    const rawToRanked = new Map();
    const communitySizes = {};
    sortedRaw.forEach((rawComm, rank) => {
      rawToRanked.set(rawComm, rank);
      communitySizes[String(rank)] = sizeMap.get(rawComm);
    });

    // 6. Prepare updates to persist in Neo4j
    const updates = [];
    const notesWithScores = [];
    for (const id of nodeIds) {
      const score = Number((pageRanks[id] || 0).toFixed(6));
      const rawComm = rawCommunities[id] ?? 0;
      const communityId = rawToRanked.get(rawComm) ?? 0;

      updates.push({ id, pageRank: score, communityId });
      notesWithScores.push({
        id,
        title: noteMap.get(id).title,
        score,
        communityId,
      });
    }

    // Persist in Neo4j batch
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
    notesWithScores.sort((a, b) => b.score - a.score);
    const topNotes = notesWithScores.slice(0, 10).map(n => ({
      id: n.id,
      title: n.title,
      score: n.score,
    }));

    return {
      topNotes,
      communitySizes,
      computedAt: nowIso,
      capped: isCapped,
    };
  } finally {
    await session.close();
  }
}

/**
 * Fetch insights for a user. If insights have already been computed, reads
 * persisted values from Neo4j. If not computed yet, runs computeInsights.
 *
 * @param {string} userId
 * @returns {Promise<{ topNotes: Array, communitySizes: Record<string, number>, computedAt: string, capped: boolean }>}
 */
export async function getInsights(userId) {
  const session = getSession('READ');
  try {
    const userResult = await session.run(
      `MATCH (u:User {id: $userId})
       RETURN u.computedAt AS computedAt`,
      { userId }
    );

    const computedAt = userResult.records[0]?.get('computedAt');
    if (!computedAt) {
      // First time — compute directly
      await session.close();
      return await computeInsights(userId);
    }

    // Fetch notes with persisted pageRank & communityId
    const notesResult = await session.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
       WHERE NOT coalesce(n.isStub, false) AND n.pageRank IS NOT NULL
       RETURN n.id AS id, n.title AS title, n.pageRank AS score, n.communityId AS communityId
       ORDER BY n.pageRank DESC`,
      { userId }
    );

    const communitySizes = {};
    const topNotes = [];

    notesResult.records.forEach((r, idx) => {
      const id = r.get('id');
      const title = r.get('title');
      const rawScore = r.get('score');
      const score = typeof rawScore === 'object' && rawScore?.toNumber ? rawScore.toNumber() : Number(rawScore || 0);
      const rawComm = r.get('communityId');
      const communityId = typeof rawComm === 'object' && rawComm?.toNumber ? rawComm.toNumber() : Number(rawComm ?? 0);

      const commKey = String(communityId);
      communitySizes[commKey] = (communitySizes[commKey] || 0) + 1;

      if (idx < 10) {
        topNotes.push({ id, title, score });
      }
    });

    const computedAtStr = typeof computedAt === 'object' && computedAt?.toString ? computedAt.toString() : String(computedAt);

    return {
      topNotes,
      communitySizes,
      computedAt: computedAtStr,
      capped: false,
    };
  } finally {
    await session.close();
  }
}
