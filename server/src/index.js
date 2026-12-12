/**
 * Express server entry point.
 */
import 'dotenv/config';
import { validateEnvOrExit } from './config/env.js';
import { createCorsOptions } from './config/cors.js';
import { requestIdMiddleware, errorHandler, logRedactedError } from './utils/errors.js';
import { requestLoggerMiddleware } from './middleware/requestLogger.js';
import { terminateActiveWorkers } from './services/insightsService.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { globalIpRateLimiter } from './middleware/rateLimiters.js';
import { verifyConnection, closeDriver } from './config/neo4j.js';
import authRouter from './routes/auth.js';
import notesRouter from './routes/notes.js';
import healthRouter from './routes/health.js';
import graphRouter from './routes/graph.js';
import tagsRouter from './routes/tags.js';
import pathRouter from './routes/path.js';
import searchRouter from './routes/search.js';
import insightsRouter from './routes/insights.js';
import importRouter from './routes/import.js';
import exportRouter from './routes/export.js';
import accountRouter from './routes/account.js';

const app = express();
const PORT = process.env.PORT || 3001;

// Render terminates TLS behind a single reverse proxy hop; trust 1 proxy so req.ip
// and express-rate-limit key on the real client IP from X-Forwarded-For.
app.set('trust proxy', 1);

// ─── Middleware ───────────────────────────────────────────────────

app.use(requestIdMiddleware);
app.use(requestLoggerMiddleware);

app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

app.use(cors(createCorsOptions()));

app.use(express.json({ limit: '1mb' }));

// Global per-IP rate limiting (300 requests/min/IP behind 1-hop Render proxy)
app.use(globalIpRateLimiter);

// ─── Routes ──────────────────────────────────────────────────────

app.use('/health', healthRouter);
app.use('/auth', authRouter);
app.use('/notes', notesRouter);
app.use('/graph', graphRouter);
app.use('/tags', tagsRouter);
app.use('/path', pathRouter);
app.use('/search', searchRouter);
app.use('/insights', insightsRouter);
app.use('/import', importRouter);
app.use('/export', exportRouter);
app.use('/account', accountRouter);

// ─── Error handler ───────────────────────────────────────────────

app.use(errorHandler);

// ─── Start & Graceful Shutdown ───────────────────────────────────

let httpServer = null;
let isShuttingDown = false;

export async function gracefulShutdown(signal, options = {}) {
  const srv = options.server !== undefined ? options.server : httpServer;
  const exitFn = options.exitFn || ((code) => process.exit(code));
  const exitCode = options.exitCode ?? 0;

  if (isShuttingDown && !options.force) return;
  isShuttingDown = true;

  console.log(`[server] Received ${signal}, shutting down gracefully...`);

  const forceTimer = setTimeout(() => {
    console.error('[server] Graceful shutdown timed out, forcing exit.');
    exitFn(1);
  }, 10000);
  if (forceTimer.unref) forceTimer.unref();

  try {
    if (srv && typeof srv.close === 'function') {
      await new Promise((resolve) => {
        srv.close(() => resolve());
      });
    }
    await terminateActiveWorkers();
    await closeDriver();
    clearTimeout(forceTimer);
    exitFn(exitCode);
  } catch (err) {
    clearTimeout(forceTimer);
    logRedactedError('server:shutdown', err);
    exitFn(1);
  } finally {
    if (options.resetFlag) {
      isShuttingDown = false;
    }
  }
}

async function start() {
  validateEnvOrExit(process.env);
  console.log(`[server] Starting in ${process.env.NODE_ENV || 'development'} mode...`);

  const connected = await verifyConnection();
  if (!connected) {
    console.warn('[server] Neo4j not available — server will start but DB operations will fail.');
  }

  httpServer = app.listen(PORT, () => {
    console.log(`[server] Listening on http://localhost:${PORT}`);
  });
}

if (process.env.NODE_ENV !== 'test') {
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      gracefulShutdown(signal);
    });
  }

  process.on('unhandledRejection', (reason) => {
    logRedactedError('process:unhandledRejection', reason instanceof Error ? reason : new Error(String(reason)));
  });

  process.on('uncaughtException', (err) => {
    logRedactedError('process:uncaughtException', err);
    gracefulShutdown('uncaughtException', { exitCode: 1 });
  });

  start().catch(err => {
    logRedactedError('server:startup', err);
    process.exit(1);
  });
}

export default app;
