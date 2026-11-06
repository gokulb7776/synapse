/**
 * Search API routes.
 * Scoped through (:User {id})-[:OWNS]->(n).
 */
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validate, searchQuerySchema } from '../validation/schemas.js';
import * as searchService from '../services/searchService.js';

const router = Router();

router.use(requireAuth);

/**
 * GET /search?q=&limit=
 * Full-text search over title and body using existing Lucene index.
 */
router.get('/', validate(searchQuerySchema, 'query'), async (req, res) => {
  try {
    const { q, limit } = req.validated;
    const results = await searchService.searchNotes(req.user.id, q, limit);

    if (results.error) {
      return res.status(results.status || 500).json({ error: results.error });
    }

    res.json(results);
  } catch (err) {
    console.error('[search] Query error:', err);
    res.status(500).json({ error: 'Search failed' });
  }
});

export default router;
