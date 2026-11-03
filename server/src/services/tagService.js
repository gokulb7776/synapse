/**
 * Tag Service — Query user tags and note counts.
 * Scoped through (:User {id: $userId})-[:OWNS]->(n).
 */
import { getSession } from '../config/neo4j.js';

/**
 * List all tags for a user along with the count of tagged notes.
 * @param {string} userId - Authenticated user ID
 * @returns {Promise<Array<{ name: string, count: number }>>}
 */
export async function listTags(userId) {
  const session = getSession('READ');
  try {
    const result = await session.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)-[:TAGGED]->(t:Tag {ownerId: $userId})
       RETURN t.name AS name, count(DISTINCT n) AS count
       ORDER BY count DESC, name ASC`,
      { userId }
    );

    return result.records.map(r => ({
      name: r.get('name'),
      count: typeof r.get('count') === 'object' && r.get('count')?.toNumber
        ? r.get('count').toNumber()
        : Number(r.get('count') || 0),
    }));
  } finally {
    await session.close();
  }
}
