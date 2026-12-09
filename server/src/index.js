/**
 * Express server entry point.
 */
import 'dotenv/config';
import { validateEnvOrExit } from './config/env.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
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

const app = express();
const PORT = process.env.PORT || 3001;

// Render terminates TLS behind a single reverse proxy hop; trust 1 proxy so req.ip
// and express-rate-limit key on the real client IP from X-Forwarded-For.
app.set('trust proxy', 1);

// ─── Middleware ───────────────────────────────────────────────────

app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:5174')
  .split(',')
  .map((s) => s.trim());

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin) || origin.startsWith('http://localhost:')) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
}));

app.use(express.json({ limit: '1mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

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

// ─── Error handler ───────────────────────────────────────────────

app.use((err, _req, res, _next) => {
  console.error('[server] Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ─── Start ───────────────────────────────────────────────────────

async function start() {
  validateEnvOrExit(process.env);
  console.log(`[server] Starting in ${process.env.NODE_ENV || 'development'} mode...`);

  const connected = await verifyConnection();
  if (!connected) {
    console.warn('[server] Neo4j not available — server will start but DB operations will fail.');
  }

  app.listen(PORT, () => {
    console.log(`[server] Listening on http://localhost:${PORT}`);
  });
}

// Graceful shutdown
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    console.log(`[server] Received ${signal}, shutting down...`);
    await closeDriver();
    process.exit(0);
  });
}

// Only start listening if not running in test mode
if (process.env.NODE_ENV !== 'test') {
  start().catch(err => {
    console.error('[server] Failed to start:', err);
    process.exit(1);
  });
}

export default app;
