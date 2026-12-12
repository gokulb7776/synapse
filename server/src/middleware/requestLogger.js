/**
 * Structured single-line request logger.
 * Logs ONLY method, route pattern, status, durationMs, and requestId.
 * Never logs request/response bodies, Authorization headers, tokens, or user emails.
 */

/**
 * Resolve the matched Express route pattern (falling back to path without query string).
 *
 * @param {import('express').Request} req
 * @returns {string}
 */
export function resolveRoutePattern(req) {
  if (req.route && req.route.path) {
    const base = req.baseUrl || '';
    const sub = req.route.path === '/' && base ? '' : String(req.route.path);
    return `${base}${sub}` || '/';
  }
  if (req.baseUrl) {
    const sub = req.path === '/' ? '' : (req.path || '');
    return `${req.baseUrl}${sub}` || '/';
  }
  const rawPath = req.path || (req.originalUrl ? req.originalUrl.split('?')[0] : '/');
  return rawPath || '/';
}

/**
 * Emit one structured JSON log line per HTTP request when the response finishes.
 */
export function requestLoggerMiddleware(req, res, next) {
  const startNs = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number((process.hrtime.bigint() - startNs) / 1000000n);
    const logLine = {
      method: req.method,
      route: resolveRoutePattern(req),
      status: res.statusCode,
      durationMs,
      requestId: req.id || null,
    };
    console.info(JSON.stringify(logLine));
  });

  next();
}
