import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { auth } from '../config/firebase.js';
import { DEMO_UID, DEMO_EMAIL } from '../config/demo.js';
import { getSession } from '../config/neo4j.js';

const router = Router();

// Rate limit: 10 requests per 15 minutes per IP
export const demoRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: {
    error: 'Too many demo login requests from this IP. Please try again later.',
    code: 'RATE_LIMIT_EXCEEDED',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * POST /auth/demo
 * Returns a Firebase custom token for the fixed demo UID.
 * Rate limited per IP, and ignores any client-supplied UID in body or headers.
 */
router.post('/demo', demoRateLimiter, async (req, res, next) => {
  try {
    // If dev-auth bypass is active, return dev-demo-token
    if (process.env.NODE_ENV === 'development' && process.env.DEV_AUTH_BYPASS === 'true') {
      return res.status(200).json({
        token: 'dev-demo-token',
        uid: DEMO_UID,
        email: DEMO_EMAIL,
        isDemo: true,
      });
    }

    // Ensure Demo User node exists in Neo4j
    const session = getSession('WRITE');
    try {
      await session.run(
        `MERGE (u:User {id: $id})
         ON CREATE SET u.email = $email, u.createdAt = datetime()
         ON MATCH SET u.email = $email`,
        { id: DEMO_UID, email: DEMO_EMAIL }
      );
    } finally {
      await session.close();
    }

    // Mint token strictly for DEMO_UID (never allow client to mint for another uid)
    const customToken = await auth.createCustomToken(DEMO_UID, {
      isDemo: true,
      email: DEMO_EMAIL,
    });

    return res.status(200).json({
      token: customToken,
      uid: DEMO_UID,
      email: DEMO_EMAIL,
      isDemo: true,
    });
  } catch (err) {
    console.error('[auth/demo] Failed to mint demo token:', err);
    return res.status(500).json({ error: 'Failed to mint demo token' });
  }
});

export default router;
