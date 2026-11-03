/**
 * Firebase Auth middleware.
 * Verifies the Firebase ID token from the Authorization header and
 * maps the Firebase UID to a User in Neo4j (creating one on first login).
 */
import { auth } from '../config/firebase.js';
import { getSession } from '../config/neo4j.js';

/**
 * Express middleware that:
 * 1. Extracts Bearer token from Authorization header
 * 2. Verifies it with Firebase Admin
 * 3. Ensures a User node exists in Neo4j
 * 4. Attaches req.user = { id, email }
 */
export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing or invalid authorization header' });
    }

    const token = authHeader.slice(7);
    let decoded;
    try {
      decoded = await auth.verifyIdToken(token);
    } catch (err) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    const { uid, email } = decoded;

    // Ensure User node exists (upsert on first login)
    const session = getSession('WRITE');
    try {
      await session.run(
        `MERGE (u:User {id: $id})
         ON CREATE SET u.email = $email, u.createdAt = datetime()
         ON MATCH SET u.email = $email`,
        { id: uid, email: email || '' }
      );
    } finally {
      await session.close();
    }

    req.user = { id: uid, email: email || '' };
    next();
  } catch (err) {
    console.error('[auth] Middleware error:', err);
    res.status(500).json({ error: 'Authentication error' });
  }
}
