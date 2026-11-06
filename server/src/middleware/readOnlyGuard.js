import { isDemoUser } from '../config/demo.js';

/**
 * Middleware that strictly prevents any mutations (writes, updates, deletes, imports, recomputes)
 * by the demo account, returning 403 Forbidden with a clear message.
 */
export function preventDemoWrite(req, res, next) {
  const userId = req.user?.id || req.user?.uid;
  if (isDemoUser(userId)) {
    return res.status(403).json({
      error: 'Demo account is read-only. Create your own account to add, edit, or import notes.',
      code: 'DEMO_READ_ONLY',
    });
  }
  next();
}
