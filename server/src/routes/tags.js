/**
 * Tags API routes.
 * Scoped through (:User {id})-[:OWNS]->(n).
 */
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { listTags } from '../services/tagService.js';

const router = Router();

// All routes require authentication
router.use(requireAuth);

/**
 * GET /tags — List tags with note counts for current user.
 */
router.get('/', async (req, res, next) => {
  try {
    const tags = await listTags(req.user.id);
    res.json(tags);
  } catch (err) {
    next(err);
  }
});

export default router;
