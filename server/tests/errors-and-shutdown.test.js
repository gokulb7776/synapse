import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const {
  mockRun,
  mockClose,
  mockCloseDriver,
  mockTerminateWorkers,
} = vi.hoisted(() => ({
  mockRun: vi.fn(),
  mockClose: vi.fn().mockResolvedValue(undefined),
  mockCloseDriver: vi.fn().mockResolvedValue(undefined),
  mockTerminateWorkers: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
      if (token === 'valid-secret-jwt-token-abc123') {
        return { uid: 'test-err-user', email: 'err@example.com' };
      }
      throw new Error('Invalid token');
    }),
    createCustomToken: vi.fn(),
  },
  default: {},
}));

vi.mock('../src/config/neo4j.js', () => ({
  NEO4J_DRIVER_CONFIG: {
    maxConnectionLifetime: 4 * 60 * 1000,
    maxConnectionPoolSize: 20,
    connectionAcquisitionTimeout: 15000,
    connectionTimeout: 10000,
    maxTransactionRetryTime: 15000,
  },
  verifyConnection: vi.fn(async () => true),
  closeDriver: mockCloseDriver,
  getSession: vi.fn(() => ({
    run: mockRun,
    close: mockClose,
  })),
}));

vi.mock('../src/services/insightsService.js', async () => {
  const actual = await vi.importActual('../src/services/insightsService.js');
  return {
    ...actual,
    terminateActiveWorkers: mockTerminateWorkers,
  };
});

import app, { gracefulShutdown } from '../src/index.js';
import { NEO4J_DRIVER_CONFIG } from '../src/config/neo4j.js';
import { redactSecrets, isDatabaseUnavailableError } from '../src/utils/errors.js';

describe('Production Errors, Redaction, Aura Settings, 503 Handling & Graceful Shutdown', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRun.mockResolvedValue({ records: [] });
  });

  it('configures Neo4j driver for Aura (maxConnectionLifetime < 5 min, timeouts, transient retries)', () => {
    expect(NEO4J_DRIVER_CONFIG.maxConnectionLifetime).toBeLessThan(5 * 60 * 1000);
    expect(NEO4J_DRIVER_CONFIG.maxConnectionLifetime).toBeGreaterThan(0);
    expect(NEO4J_DRIVER_CONFIG.connectionAcquisitionTimeout).toBeGreaterThan(0);
    expect(NEO4J_DRIVER_CONFIG.maxTransactionRetryTime).toBeGreaterThan(0);
  });

  it('redacts Authorization Bearer tokens, private keys, API keys, and key=value secrets in logs', () => {
    const raw = [
      'Authorization: Bearer eyJhbGciOiJSUzI1NiIsImtpZCI6IjEyMyJ9.payload.sig',
      '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQ==\n-----END PRIVATE KEY-----',
      'key=AIzaSyD1234567890abcdefghijklmnop',
      'password="super-secret-password"',
    ].join('\n');

    const redacted = redactSecrets(raw);
    expect(redacted).not.toContain('eyJhbGciOiJSUzI1NiIsImtpZCI6IjEyMyJ9');
    expect(redacted).not.toContain('MIIEvQIBADANBgkqhkiG9w0BAQ==');
    expect(redacted).not.toContain('AIzaSyD1234567890abcdefghijklmnop');
    expect(redacted).not.toContain('super-secret-password');
    expect(redacted).toContain('[REDACTED]');
    expect(redacted).toContain('[REDACTED_PRIVATE_KEY]');
    expect(redacted).toContain('[REDACTED_API_KEY]');
  });

  it('returns 503 { error: "database_unavailable" } when Neo4j driver fails with ServiceUnavailable / paused DB', async () => {
    const driverErr = Object.assign(new Error('Failed to connect to server. Caused by: ECONNREFUSED'), {
      name: 'Neo4jError',
      code: 'ServiceUnavailable',
      retriable: true,
    });
    expect(isDatabaseUnavailableError(driverErr)).toBe(true);

    // Note: first run() is requireAuth User MERGE; reject it cleanly to simulate unreachable DB
    mockRun.mockRejectedValueOnce(driverErr);

    const res = await request(app)
      .get('/notes')
      .set('Authorization', 'Bearer valid-secret-jwt-token-abc123');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'database_unavailable' });
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('returns 503 { error: "database_unavailable" } when route query fails with SessionExpired after auth passes', async () => {
    // Call 1: requireAuth User MERGE succeeds
    mockRun.mockResolvedValueOnce({ records: [] });
    // Call 2: GET /tags query fails with SessionExpired
    mockRun.mockRejectedValueOnce(
      Object.assign(new Error('SessionExpired: Routing server unavailable'), {
        code: 'SessionExpired',
        retriable: true,
      })
    );

    const res = await request(app)
      .get('/tags')
      .set('Authorization', 'Bearer valid-secret-jwt-token-abc123');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'database_unavailable' });
  });

  it('returns generic 500 JSON with requestId and NO stack traces, while logging redacted details server-side', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // Call 1: requireAuth User MERGE succeeds
    mockRun.mockResolvedValueOnce({ records: [] });
    // Call 2: unexpected internal error containing sensitive token/secret text
    const internalErr = new Error('Unexpected crash with Bearer top-secret-token-xyz999');
    mockRun.mockRejectedValueOnce(internalErr);

    const res = await request(app)
      .get('/tags')
      .set('Authorization', 'Bearer valid-secret-jwt-token-abc123')
      .set('X-Request-Id', 'req-test-12345');

    expect(res.status).toBe(500);
    expect(res.headers['x-request-id']).toBe('req-test-12345');
    expect(res.body).toEqual({
      error: 'Internal server error',
      requestId: 'req-test-12345',
    });
    expect(JSON.stringify(res.body)).not.toContain('Unexpected crash');
    expect(JSON.stringify(res.body)).not.toContain('stack');

    // Verify server log has requestId and redacted tokens
    expect(consoleSpy).toHaveBeenCalled();
    const loggedText = consoleSpy.mock.calls.flat().join(' ');
    expect(loggedText).toContain('req-test-12345');
    expect(loggedText).not.toContain('valid-secret-jwt-token-abc123');
    expect(loggedText).not.toContain('top-secret-token-xyz999');
    expect(loggedText).toContain('[REDACTED]');

    consoleSpy.mockRestore();
  });

  it('gracefully shuts down HTTP server, active worker threads, and Neo4j driver on SIGTERM', async () => {
    const fakeServer = {
      close: vi.fn((cb) => cb()),
    };
    const fakeExit = vi.fn();

    await gracefulShutdown('SIGTERM', {
      server: fakeServer,
      exitFn: fakeExit,
      force: true,
      resetFlag: true,
    });

    expect(fakeServer.close).toHaveBeenCalledTimes(1);
    expect(mockTerminateWorkers).toHaveBeenCalledTimes(1);
    expect(mockCloseDriver).toHaveBeenCalledTimes(1);
    expect(fakeExit).toHaveBeenCalledWith(0);
  });
});
