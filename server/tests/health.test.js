import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const mockRun = vi.fn();
const mockClose = vi.fn().mockResolvedValue(undefined);

vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(),
    createCustomToken: vi.fn(),
  },
  default: {},
}));

vi.mock('../src/config/neo4j.js', () => ({
  verifyConnection: vi.fn(async () => true),
  closeDriver: vi.fn(async () => {}),
  getSession: vi.fn(() => ({
    run: mockRun,
    close: mockClose,
  })),
}));

import app from '../src/index.js';
import { getSession } from '../src/config/neo4j.js';

describe('Health Endpoints (/health & /health/db)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRun.mockResolvedValue({ records: [{ get: () => 1 }] });
  });

  it('GET /health requires no auth, touches no DB, and returns { status: "ok" }', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(getSession).not.toHaveBeenCalled();
  });

  it('GET /health/db runs RETURN 1 with 5s timeout and returns { status: "ok", db: true, latencyMs }', async () => {
    const res = await request(app)
      .get('/health/db')
      .set('X-Forwarded-For', '192.0.2.10');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.db).toBe(true);
    expect(typeof res.body.latencyMs).toBe('number');
    expect(mockRun).toHaveBeenCalledWith('RETURN 1 AS ok', {}, { timeout: 5000 });
    expect(mockClose).toHaveBeenCalled();
  });

  it('GET /health/db returns 503 with { status: "degraded", db: false, latencyMs } and no error details or versions on DB error', async () => {
    mockRun.mockRejectedValueOnce(new Error('ServiceUnavailable: Neo4j 5.26.0 Aura secret stack detail'));

    const res = await request(app)
      .get('/health/db')
      .set('X-Forwarded-For', '192.0.2.11');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      status: 'degraded',
      db: false,
      latencyMs: expect.any(Number),
    });
    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain('ServiceUnavailable');
    expect(raw).not.toContain('5.26.0');
    expect(raw).not.toContain('secret');
  });

  it('GET /health/db enforces 30 requests per minute per IP rate limit', async () => {
    const ipA = '192.0.2.50';
    const ipB = '192.0.2.51';

    for (let i = 0; i < 30; i++) {
      const res = await request(app)
        .get('/health/db')
        .set('X-Forwarded-For', ipA);
      expect(res.status).toBe(200);
    }

    const blocked = await request(app)
      .get('/health/db')
      .set('X-Forwarded-For', ipA);
    expect(blocked.status).toBe(429);

    const otherIp = await request(app)
      .get('/health/db')
      .set('X-Forwarded-For', ipB);
    expect(otherIp.status).toBe(200);
  });
});
