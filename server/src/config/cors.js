/**
 * CORS configuration.
 * - In production, allows ONLY exact origins listed in CORS_ORIGIN
 *   (comma-separated, trimmed, trailing slashes stripped, no wildcards).
 * - In development/test, also allows localhost origins when convenient.
 */

export const ALLOWED_CORS_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'];
export const ALLOWED_CORS_HEADERS = ['Content-Type', 'Authorization'];

/**
 * Parse CORS_ORIGIN into normalized origin strings (trimmed, no trailing slashes, no wildcards).
 *
 * @param {string | undefined} rawOrigins
 * @param {string | undefined} nodeEnv
 * @returns {string[]}
 */
export function parseAllowedOrigins(rawOrigins, nodeEnv = process.env.NODE_ENV) {
  const fallback = nodeEnv === 'production' ? '' : 'http://localhost:5173,http://localhost:5174';
  const source = rawOrigins !== undefined ? rawOrigins : fallback;

  return String(source)
    .split(',')
    .map((entry) => entry.trim().replace(/\/+$/, ''))
    .filter((entry) => entry.length > 0 && entry !== '*' && !entry.includes('*'));
}

/**
 * Create dynamic CORS options checking process.env on each request so
 * environment overrides work consistently in production and tests.
 */
export function createCorsOptions() {
  return {
    origin: (origin, callback) => {
      // Allow requests without an Origin header (e.g. curl, Render health checks, GitHub Actions keepalive)
      if (!origin) {
        return callback(null, true);
      }

      const nodeEnv = process.env.NODE_ENV || 'development';
      const allowedOrigins = parseAllowedOrigins(process.env.CORS_ORIGIN, nodeEnv);

      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      if (
        nodeEnv !== 'production' &&
        (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'))
      ) {
        return callback(null, true);
      }

      const err = new Error('Not allowed by CORS');
      err.status = 403;
      err.code = 'CORS_FORBIDDEN';
      return callback(err);
    },
    methods: ALLOWED_CORS_METHODS,
    allowedHeaders: ALLOWED_CORS_HEADERS,
    credentials: true,
    optionsSuccessStatus: 204,
  };
}
