/**
 * Health check routes.
 * - GET /health: shallow liveness probe (no database query, no auth).
 * - GET /health/db: database readiness probe running `RETURN 1` with 5s timeout, rate-limited 30/min/IP.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { getSession } from '../config/neo4j.js';

const router = Router();
const DB_HEALTH_TIMEOUT_MS = 5000;

export const healthDbRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many database health requests. Please try again later.',
    code: 'RATE_LIMIT_EXCEEDED',
  },
});

router.get('/', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

router.get('/db', healthDbRateLimiter, async (_req, res) => {
  const start = Date.now();
  let session = null;
  let timerId = null;

  try {
    session = getSession('READ');

    const queryPromise = session.run('RETURN 1 AS ok', {}, { timeout: DB_HEALTH_TIMEOUT_MS });
    const timeoutPromise = new Promise((_, reject) => {
      timerId = setTimeout(() => reject(new Error('Database health check timed out')), DB_HEALTH_TIMEOUT_MS);
    });

    await Promise.race([queryPromise, timeoutPromise]);

    const latencyMs = Math.max(0, Date.now() - start);
    return res.status(200).json({
      status: 'ok',
      db: true,
      latencyMs,
    });
  } catch {
    const latencyMs = Math.max(0, Date.now() - start);
    return res.status(503).json({
      status: 'degraded',
      db: false,
      latencyMs,
    });
  } finally {
    if (timerId) clearTimeout(timerId);
    if (session) {
      await session.close().catch(() => {});
    }
  }
});

export default router;
