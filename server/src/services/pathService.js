/**
 * Path Service — Shortest path over LINKS_TO (undirected).
 * Scoped strictly through (:User {id: $userId})-[:OWNS]->(n).
 */
import { getSession } from '../config/neo4j.js';

/**
 * Find shortest path between two notes owned by the caller.
 * Traverses LINKS_TO as undirected, max 10 hops.
 *
 * @param {string} userId - Caller's user ID
 * @param {string} fromId - Source note ID
 * @param {string} toId - Target note ID
 * @returns {Promise<{ found: boolean, nodes?: Array, edges?: Array, error?: string, status?: number }>}
 */
export async function findShortestPath(userId, fromId, toId) {
  const session = getSession('READ');
  try {
    // 1. Verify existence & ownership of both endpoints
    const checkResult = await session.run(
      `MATCH (u:User {id: $userId})
       OPTIONAL MATCH (u)-[:OWNS]->(fromNote:Note {id: $fromId})
       OPTIONAL MATCH (u)-[:OWNS]->(toNote:Note {id: $toId})
       RETURN fromNote IS NOT NULL AS fromFound,
              toNote IS NOT NULL AS toFound,
              fromNote.id AS fromId,
              fromNote.title AS fromTitle,
              coalesce(fromNote.isStub, false) AS fromIsStub,
              toNote.id AS toId,
              toNote.title AS toTitle,
              coalesce(toNote.isStub, false) AS toIsStub`,
      { userId, fromId, toId }
    );

    if (checkResult.records.length === 0) {
      return { error: 'Note not found', status: 404 };
    }

    const rec = checkResult.records[0];
    const fromFound = rec.get('fromFound');
    const toFound = rec.get('toFound');

    if (!fromFound || !toFound) {
      return { error: 'Note not found', status: 404 };
    }

    // 2. Handle from === to
    if (fromId === toId) {
      return {
        found: true,
        nodes: [
          {
            id: rec.get('fromId'),
            title: rec.get('fromTitle'),
            isStub: rec.get('fromIsStub'),
          },
        ],
        edges: [],
      };
    }

    // 3. Shortest path over LINKS_TO (undirected, max 10 hops)
    // Strictly constrained so all nodes along the path belong to the caller
    const pathResult = await session.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(from:Note {id: $fromId})
       MATCH (u)-[:OWNS]->(to:Note {id: $toId})
       MATCH p = shortestPath((from)-[:LINKS_TO*..10]-(to))
       WHERE all(n IN nodes(p) WHERE exists { MATCH (u)-[:OWNS]->(n) })
       RETURN [n IN nodes(p) | { id: n.id, title: n.title, isStub: coalesce(n.isStub, false) }] AS nodes,
              [r IN relationships(p) | { id: startNode(r).id + '->' + endNode(r).id, source: startNode(r).id, target: endNode(r).id }] AS edges`,
      { userId, fromId, toId }
    );

    if (pathResult.records.length === 0) {
      return { found: false };
    }

    const pathRec = pathResult.records[0];
    const rawNodes = pathRec.get('nodes');
    const rawEdges = pathRec.get('edges');

    if (!rawNodes || rawNodes.length === 0) {
      return { found: false };
    }

    return {
      found: true,
      nodes: rawNodes.map(n => ({
        id: n.id,
        title: n.title,
        isStub: Boolean(n.isStub),
      })),
      edges: rawEdges.map(e => ({
        id: e.id,
        source: e.source,
        target: e.target,
      })),
    };
  } finally {
    await session.close();
  }
}
