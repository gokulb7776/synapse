/**
 * Shared Express rate limiters (proxy-aware via app.set('trust proxy', 1)).
 */
import rateLimit from 'express-rate-limit';

export const GLOBAL_IP_RATE_LIMIT = 300; // requests per minute per IP
export const USER_WRITE_RATE_LIMIT = 120; // write requests per minute per user

/**
 * Global per-IP rate limiter: 300 requests per minute per IP.
 */
export const globalIpRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: GLOBAL_IP_RATE_LIMIT,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests from this IP. Please slow down and try again in a minute.',
    code: 'RATE_LIMIT_EXCEEDED',
  },
});

/**
 * Per-user write rate limiter: 120 write requests per minute per user.
 * Must be applied AFTER requireAuth so req.user.id is populated.
 */
export const userWriteRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: USER_WRITE_RATE_LIMIT,
  keyGenerator: (req) => req.user?.id || req.ip,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many changes in a short time (limit: 120 write requests per minute). Please wait a moment and try again.',
    code: 'WRITE_RATE_LIMIT_EXCEEDED',
  },
});
