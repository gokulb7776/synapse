/**
 * Graph API routes.
 * Scoped through (:User {id})-[:OWNS]->(n).
 */
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as graphService from '../services/graphService.js';

const router = Router();

// All routes require authentication
router.use(requireAuth);

/**
 * GET /graph — Fetch knowledge graph nodes & edges.
 * Query params: tag, depth, center, orphans, limit
 */
router.get('/', async (req, res) => {
  try {
    const { tag, depth, center, orphans, limit } = req.query;
    const result = await graphService.getGraphData(req.user.id, {
      tag,
      depth,
      center,
      orphans,
      limit,
    });

    if (result.error) {
      return res.status(result.status || 500).json({ error: result.error });
    }

    res.json(result);
  } catch (err) {
    console.error('[graph] Query error:', err);
    res.status(500).json({ error: 'Failed to fetch graph data' });
  }
});

export default router;
