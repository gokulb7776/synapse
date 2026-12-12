/**
 * Graph Service — Queries for Cytoscape.js knowledge graph view.
 * All queries are strictly scoped through (:User {id: $userId})-[:OWNS]->(n).
 */
import { getSession } from '../config/neo4j.js';

/**
 * Fetch graph data (nodes & edges) filtered by tag, depth, center note, and orphan inclusion.
 * Enforces server-side max node cap (default 300) and returns truncated=true when hit.
 *
 * @param {string} userId - Owner ID from auth middleware
 * @param {Object} options
 * @param {string} [options.tag] - Optional tag name filter
 * @param {number|string} [options.depth=2] - Traversal depth when center is provided (1..5)
 * @param {string} [options.center] - Center note UUID
 * @param {boolean|string} [options.orphans=true] - Whether to include notes with degree = 0
 * @param {number|string} [options.limit=300] - Max node cap
 * @returns {Promise<{ nodes: Array, edges: Array, truncated: boolean, cypher: string, error?: string, status?: number }>}
 */
export async function getGraphData(userId, options = {}) {
  const {
    tag,
    depth = 2,
    center,
    orphans = true,
    limit = 300,
  } = options;

  const session = getSession('READ');
  try {
    const includeOrphans = orphans === true || orphans === 'true' || orphans === undefined;
    const maxNodes = Math.max(1, Math.min(500, parseInt(limit, 10) || 300));

    // Validate depth: default to 2 if omitted, return 400 if invalid/out-of-range
    let safeDepth = 2;
    if (depth !== undefined && depth !== null && depth !== '') {
      const num = Number(depth);
      if (!Number.isInteger(num) || num < 1 || num > 5) {
        return { error: 'Depth must be an integer between 1 and 5', status: 400 };
      }
      safeDepth = num;
    }

    // If center is specified, verify ownership first
    if (center) {
      const centerCheck = await session.run(
        `MATCH (u:User {id: $userId})-[:OWNS]->(c:Note {id: $centerId})
         RETURN c.id AS id`,
        { userId, centerId: center }
      );
      if (centerCheck.records.length === 0) {
        return { error: 'Center note not found', status: 404 };
      }
    }

    let nodesQuery;
    let queryParams = { userId, fetchLimit: maxNodes + 1 };

    if (center) {
      queryParams.centerId = center;
      if (tag) {
        queryParams.tag = tag.toLowerCase();
        nodesQuery = `
          MATCH (u:User {id: $userId})-[:OWNS]->(center:Note {id: $centerId})
          MATCH path = (center)-[:LINKS_TO*0..${safeDepth}]-(n:Note)
          WHERE (u)-[:OWNS]->(n)
          OPTIONAL MATCH (n)-[:LINKS_TO]-(other:Note)<-[:OWNS]-(u)
          WITH u, n, count(DISTINCT other) AS degree
          WHERE (n.id = $centerId OR exists { (n)-[:TAGGED]->(:Tag {name: $tag, ownerId: $userId}) })
          ${includeOrphans ? '' : 'AND degree > 0'}
          OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
          WITH n, degree, [t IN collect(DISTINCT t) WHERE t IS NOT NULL | t.name] AS tags
          RETURN DISTINCT n.id AS id, n.title AS title, n.isStub AS isStub, degree, tags, n.pageRank AS pageRank, n.communityId AS communityId
          ORDER BY degree DESC, n.title ASC
          LIMIT toInteger($fetchLimit)
        `;
      } else {
        nodesQuery = `
          MATCH (u:User {id: $userId})-[:OWNS]->(center:Note {id: $centerId})
          MATCH path = (center)-[:LINKS_TO*0..${safeDepth}]-(n:Note)
          WHERE (u)-[:OWNS]->(n)
          OPTIONAL MATCH (n)-[:LINKS_TO]-(other:Note)<-[:OWNS]-(u)
          WITH u, n, count(DISTINCT other) AS degree
          ${includeOrphans ? '' : 'WHERE degree > 0'}
          OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
          WITH n, degree, [t IN collect(DISTINCT t) WHERE t IS NOT NULL | t.name] AS tags
          RETURN DISTINCT n.id AS id, n.title AS title, n.isStub AS isStub, degree, tags, n.pageRank AS pageRank, n.communityId AS communityId
          ORDER BY degree DESC, n.title ASC
          LIMIT toInteger($fetchLimit)
        `;
      }
    } else {
      if (tag) {
        queryParams.tag = tag.toLowerCase();
        nodesQuery = `
          MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)-[:TAGGED]->(tTag:Tag {name: $tag, ownerId: $userId})
          OPTIONAL MATCH (n)-[:LINKS_TO]-(other:Note)<-[:OWNS]-(u)
          WITH u, n, count(DISTINCT other) AS degree
          ${includeOrphans ? '' : 'WHERE degree > 0'}
          OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
          WITH n, degree, [t IN collect(DISTINCT t) WHERE t IS NOT NULL | t.name] AS tags
          RETURN DISTINCT n.id AS id, n.title AS title, n.isStub AS isStub, degree, tags, n.pageRank AS pageRank, n.communityId AS communityId
          ORDER BY degree DESC, n.title ASC
          LIMIT toInteger($fetchLimit)
        `;
      } else {
        nodesQuery = `
          MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
          OPTIONAL MATCH (n)-[:LINKS_TO]-(other:Note)<-[:OWNS]-(u)
          WITH u, n, count(DISTINCT other) AS degree
          ${includeOrphans ? '' : 'WHERE degree > 0'}
          OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
          WITH n, degree, [t IN collect(DISTINCT t) WHERE t IS NOT NULL | t.name] AS tags
          RETURN DISTINCT n.id AS id, n.title AS title, n.isStub AS isStub, degree, tags, n.pageRank AS pageRank, n.communityId AS communityId
          ORDER BY degree DESC, n.title ASC
          LIMIT toInteger($fetchLimit)
        `;
      }
    }

    const nodeRes = await session.run(nodesQuery, queryParams);
    const rawNodes = nodeRes.records.map(r => ({
      id: r.get('id'),
      title: r.get('title'),
      isStub: Boolean(r.get('isStub')),
      degree: typeof r.get('degree') === 'object' && r.get('degree')?.toNumber
        ? r.get('degree').toNumber()
        : Number(r.get('degree') || 0),
      tags: r.get('tags') || [],
      pageRank: r.get('pageRank') !== null && r.get('pageRank') !== undefined ? Number(r.get('pageRank')) : null,
      communityId: r.get('communityId') !== null && r.get('communityId') !== undefined ? (typeof r.get('communityId') === 'object' && r.get('communityId')?.toNumber ? r.get('communityId').toNumber() : Number(r.get('communityId'))) : null,
    }));

    const truncated = rawNodes.length > maxNodes;
    const nodes = truncated ? rawNodes.slice(0, maxNodes) : rawNodes;

    let edges = [];
    if (nodes.length > 0) {
      const nodeIds = nodes.map(n => n.id);
      const nodeIdSet = new Set(nodeIds);
      const edgesQuery = `
        MATCH (u:User {id: $userId})-[:OWNS]->(source:Note)-[r:LINKS_TO]->(target:Note)
        WHERE (u)-[:OWNS]->(target) AND source.id IN $nodeIds AND target.id IN $nodeIds
        RETURN DISTINCT source.id AS source, target.id AS target
      `;
      const edgeRes = await session.run(edgesQuery, { userId, nodeIds });
      edges = edgeRes.records
        .map(r => {
          const s = r.get('source');
          const t = r.get('target');
          return {
            id: `${s}->${t}`,
            source: s,
            target: t,
          };
        })
        .filter(e => nodeIdSet.has(e.source) && nodeIdSet.has(e.target));
    }

    const cypher = nodesQuery.trim().replace(/\s+/g, ' ');

    return {
      nodes,
      edges,
      truncated,
      limit: maxNodes,
      maxLimit: 500,
      cypher,
    };
  } finally {
    await session.close();
  }
}
