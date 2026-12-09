/**
 * Production error handling, secret redaction, request ID middleware,
 * and Neo4j database availability detection.
 */
import { v4 as uuidv4 } from 'uuid';

const REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{1,64}$/;

const DB_UNAVAILABLE_CODES = new Set([
  'ServiceUnavailable',
  'SessionExpired',
  'ConnectionAcquisitionTimedOut',
  'ProtocolError',
  'ECONNREFUSED',
  'ENOTFOUND',
  'ECONNRESET',
  'ETIMEDOUT',
  'EHOSTUNREACH',
]);

/**
 * Redact Authorization headers, private keys, API keys, passwords, and tokens from log strings.
 *
 * @param {unknown} input
 * @returns {string}
 */
export function redactSecrets(input) {
  if (input === null || input === undefined) return '';
  let text = typeof input === 'string' ? input : String(input);

  // Redact PEM private keys
  text = text.replace(
    /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    '[REDACTED_PRIVATE_KEY]'
  );

  // Redact Authorization headers & Bearer/Basic credentials
  text = text.replace(
    /(authorization\s*[:=]\s*["']?)(?:bearer|basic)\s+[^\s"',;]+(["']?)/gi,
    '$1[REDACTED]$2'
  );
  text = text.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9\-._~+/]+=*/gi, '$1 [REDACTED]');

  // Redact Google / Firebase API keys (AIza...)
  text = text.replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[REDACTED_API_KEY]');

  // Redact key=value / "key": "value" style secrets
  text = text.replace(
    /((?:password|passwd|pwd|secret|token|apikey|api_key|privatekey|private_key|client_secret|access_token|refresh_token|id_token)\s*[:=]\s*["']?)[^\s"',}]+(["']?)/gi,
    '$1[REDACTED]$2'
  );

  return text;
}

/**
 * Determine whether an error represents an unreachable, paused, or timed-out Neo4j database.
 *
 * @param {any} err
 * @returns {boolean}
 */
export function isDatabaseUnavailableError(err) {
  if (!err || typeof err !== 'object') return false;

  if (err.code && DB_UNAVAILABLE_CODES.has(String(err.code))) {
    return true;
  }

  if (err.retriable === true && err.name === 'Neo4jError') {
    return true;
  }

  const msg = String(err.message || '');
  return /failed to connect to server|connection was closed|pool is closed|timed out waiting|database.*unavailable|no routing servers available|unable to retrieve routing|econnrefused|serviceunavailable/i.test(
    msg
  );
}

/**
 * Attach a unique X-Request-Id to every incoming request and outgoing response.
 */
export function requestIdMiddleware(req, res, next) {
  const incoming = req.headers?.['x-request-id'];
  const id =
    typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming)
      ? incoming
      : uuidv4();

  req.id = id;
  res.setHeader('X-Request-Id', id);
  next();
}

/**
 * Log an error server-side with full stack trace and redacted secrets/Authorization headers.
 */
export function logRedactedError(context, err, req = null) {
  const reqId = req?.id ? ` requestId=${req.id}` : '';
  const routeInfo = req ? ` ${req.method} ${req.originalUrl || req.url}` : '';
  const authHeader = req?.headers?.authorization
    ? ` authorization=${redactSecrets(req.headers.authorization)}`
    : '';
  const rawDetails = err?.stack || err?.message || String(err);
  const redactedDetails = redactSecrets(rawDetails);

  console.error(`[${context}]${reqId}${routeInfo}${authHeader}\n${redactedDetails}`);
}

/**
 * Express global error handler.
 * - CORS rejections -> 403
 * - Unreachable / paused Neo4j -> 503 { error: "database_unavailable" }
 * - All other unhandled errors -> generic 500 JSON with requestId and zero stack traces
 */
export function errorHandler(err, req, res, _next) {
  if (err && (err.code === 'CORS_FORBIDDEN' || err.status === 403)) {
    return res.status(403).json({ error: 'Not allowed by CORS' });
  }

  if (isDatabaseUnavailableError(err)) {
    logRedactedError('db:unavailable', err, req);
    return res.status(503).json({ error: 'database_unavailable' });
  }

  logRedactedError('server:error', err, req);

  const requestId = req?.id || uuidv4();
  return res.status(500).json({
    error: 'Internal server error',
    requestId,
  });
}
