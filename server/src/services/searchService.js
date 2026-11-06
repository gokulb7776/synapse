/**
 * Search Service — Full-text search over Note title and body.
 * Strictly scoped through (:User {id: $userId})-[:OWNS]->(node).
 * Excludes stub notes.
 */
import { getSession } from '../config/neo4j.js';
import { escapeLuceneQuery, buildSearchSnippet } from '../utils/lucene.js';

/**
 * Perform full-text search for notes belonging to the caller.
 *
 * @param {string} userId - Caller user ID
 * @param {string} query - Raw search query string
 * @param {number} [limit=20] - Max results (capped at 20)
 * @returns {Promise<Array<{ id: string, title: string, snippet: string, score: number }>>}
 */
export async function searchNotes(userId, query, limit = 20) {
  if (!query || typeof query !== 'string' || query.trim().length === 0) {
    return { error: 'Search query cannot be empty', status: 400 };
  }

  const trimmed = query.trim();
  if (trimmed.length > 200) {
    return { error: 'Search query must be at most 200 characters', status: 400 };
  }

  const safeLimit = Math.max(1, Math.min(20, parseInt(limit, 10) || 20));
  const escapedQuery = escapeLuceneQuery(trimmed);

  const session = getSession('READ');
  try {
    const result = await session.run(
      `CALL db.index.fulltext.queryNodes('fulltext_note_search', $escapedQuery) YIELD node, score
       MATCH (u:User {id: $userId})-[:OWNS]->(node)
       WHERE NOT coalesce(node.isStub, false)
       RETURN node.id AS id,
              node.title AS title,
              node.body AS body,
              score
       ORDER BY score DESC
       LIMIT toInteger($limit)`,
      { userId, escapedQuery, limit: safeLimit }
    );

    const results = result.records.map(r => {
      const id = r.get('id');
      const title = r.get('title');
      const body = r.get('body') || '';
      const rawScore = r.get('score');
      const score = typeof rawScore === 'object' && rawScore?.toNumber
        ? rawScore.toNumber()
        : Number(rawScore || 0);

      const snippet = buildSearchSnippet(body, title, trimmed);

      return {
        id,
        title,
        snippet,
        score,
      };
    });

    return results;
  } finally {
    await session.close();
  }
}
