/**
 * Health check route.
 */
import { Router } from 'express';
import { verifyConnection } from '../config/neo4j.js';

const router = Router();

router.get('/', async (_req, res) => {
  const neo4jOk = await verifyConnection();
  res.status(neo4jOk ? 200 : 503).json({
    status: neo4jOk ? 'healthy' : 'degraded',
    neo4j: neo4jOk ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
});

export default router;
