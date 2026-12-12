/**
 * Account routes (/account)
 */
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { preventDemoWrite } from '../middleware/readOnlyGuard.js';
import { userWriteRateLimiter } from '../middleware/rateLimiters.js';
import { deleteUserAccount } from '../services/accountService.js';

const router = Router();

router.use(requireAuth);

/**
 * DELETE /account — Permanently delete caller's graph data and Firebase Auth user.
 */
router.delete('/', preventDemoWrite, userWriteRateLimiter, async (req, res, next) => {
  try {
    const result = await deleteUserAccount(req.user.id);
    if (result?.error) {
      return res.status(result.status || 403).json({
        error: result.error,
        ...(result.code ? { code: result.code } : {}),
      });
    }
    return res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
