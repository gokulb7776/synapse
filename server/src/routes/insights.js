/**
 * Insights API routes.
 * Scoped through (:User {id})-[:OWNS]->(n).
 */
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { preventDemoWrite } from '../middleware/readOnlyGuard.js';
import * as insightsService from '../services/insightsService.js';

const router = Router();

router.use(requireAuth);

/**
 * GET /insights — Retrieve top notes by PageRank, community sizes, and computedAt timestamp.
 */
router.get('/', async (req, res) => {
  try {
    const result = await insightsService.getInsights(req.user.id);
    res.json(result);
  } catch (err) {
    console.error('[insights] Fetch error:', err);
    res.status(500).json({ error: 'Failed to fetch insights' });
  }
});

/**
 * POST /insights/recompute — Trigger on-demand recompute.
 * Rate limited to 1 call per user per 10 seconds (429 otherwise).
 */
router.post('/recompute', preventDemoWrite, async (req, res) => {
  try {
    const { allowed, retryAfter } = insightsService.checkRecomputeRateLimit(req.user.id);
    if (!allowed) {
      return res.status(429).json({
        error: `Recompute is rate limited. Please wait ${retryAfter} second(s).`,
        retryAfter,
      });
    }

    const result = await insightsService.computeInsights(req.user.id);
    res.json(result);
  } catch (err) {
    console.error('[insights] Recompute error:', err);
    res.status(500).json({ error: 'Failed to recompute insights' });
  }
});

export default router;
