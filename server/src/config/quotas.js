/**
 * Free-tier Quotas & Global Aura Capacity Guard.
 * Protects shared Neo4j Aura Free (200k node cap) across all users.
 */
import { getSession } from './neo4j.js';

export const MAX_NOTES_PER_USER = 1000;
export const MAX_TAGS_PER_NOTE = 20;
export const MAX_LINKS_PER_NOTE = 200;
export const MAX_BODY_CHARS = 50000;
export const GLOBAL_NODE_CAPACITY_LIMIT = 150000;
export const GLOBAL_CAPACITY_CACHE_TTL_MS = 60 * 1000;

/**
 * Safely convert a Neo4j Integer or JS number to a finite number.
 */
export function toCount(val) {
  if (typeof val === 'object' && val !== null && typeof val.toNumber === 'function') {
    return val.toNumber();
  }
  return Number(val || 0);
}

let cachedTotalNodes = null;
let cachedAtMs = 0;

/**
 * Reset the 60-second global node count cache (used in tests).
 */
export function resetCapacityCache() {
  cachedTotalNodes = null;
  cachedAtMs = 0;
}

/**
 * Seed the global node count cache directly (useful in unit/HTTP tests).
 */
export function setCapacityCacheForTest(totalNodes, timestampMs = Date.now()) {
  cachedTotalNodes = totalNodes;
  cachedAtMs = timestampMs;
}

/**
 * Return current total node count in Neo4j (cached for 60 seconds).
 * @returns {Promise<{ totalNodes: number, exceeded: boolean }>}
 */
export async function checkGlobalCapacity() {
  const now = Date.now();
  if (cachedTotalNodes !== null && now - cachedAtMs < GLOBAL_CAPACITY_CACHE_TTL_MS) {
    return {
      totalNodes: cachedTotalNodes,
      exceeded: cachedTotalNodes > GLOBAL_NODE_CAPACITY_LIMIT,
    };
  }

  const session = getSession('READ');
  try {
    const result = await session.run('MATCH (n) RETURN count(n) AS total');
    const totalNodes = toCount(result.records[0]?.get('total'));

    cachedTotalNodes = totalNodes;
    cachedAtMs = Date.now();

    return {
      totalNodes,
      exceeded: totalNodes > GLOBAL_NODE_CAPACITY_LIMIT,
    };
  } finally {
    await session.close();
  }
}
