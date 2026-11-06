import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { streamExport } from '../services/exportService.js';

const router = express.Router();

/**
 * GET /export
 * Streams a ZIP containing one .md file per non-stub note owned by the user.
 */
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?.uid;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    await streamExport(userId, res);
  } catch (err) {
    next(err);
  }
});

export default router;
