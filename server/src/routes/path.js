/**
 * Path API routes.
 * Scoped through (:User {id})-[:OWNS]->(n).
 */
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validate, pathQuerySchema } from '../validation/schemas.js';
import * as pathService from '../services/pathService.js';

const router = Router();

router.use(requireAuth);

/**
 * GET /path?from=&to=
 * Shortest path over LINKS_TO treated as undirected, max 10 hops.
 */
router.get('/', validate(pathQuerySchema, 'query'), async (req, res) => {
  try {
    const { from, to } = req.validated;
    const result = await pathService.findShortestPath(req.user.id, from, to);

    if (result.error) {
      return res.status(result.status || 500).json({ error: result.error });
    }

    res.json(result);
  } catch (err) {
    console.error('[path] Query error:', err);
    res.status(500).json({ error: 'Failed to find path' });
  }
});

export default router;
