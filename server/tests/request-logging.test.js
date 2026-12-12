import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const { mockSessionRun } = vi.hoisted(() => ({
  mockSessionRun: vi.fn(async (query) => {
    if (query.includes('RETURN count(n) AS total')) {
      return { records: [{ get: () => 5 }] };
    }
    if (query.includes('RETURN count(n) AS totalCount')) {
      return { records: [{ get: () => 1 }] };
    }
    if (query.includes('OPTIONAL MATCH (n)-[:LINKS_TO]->(linked:Note)')) {
      return { records: [] };
    }
    return { records: [] };
  }),
}));

vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
      if (token === 'secret-jwt-token-xyz987') {
        return { uid: 'log-user-1', email: 'sensitive-user@example.com' };
      }
      throw new Error('Invalid token');
    }),
    createCustomToken: vi.fn(),
  },
  default: {},
}));

vi.mock('../src/config/neo4j.js', () => ({
  verifyConnection: vi.fn(async () => true),
  closeDriver: vi.fn(async () => {}),
  getSession: vi.fn(() => ({
    run: mockSessionRun,
    beginTransaction: vi.fn(() => ({
      run: mockSessionRun,
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
    })),
    close: vi.fn().mockResolvedValue(undefined),
  })),
}));

import app from '../src/index.js';

describe('Structured Request Logging', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('logs one structured line with method, route pattern, status, durationMs, requestId and never logs Authorization header, token, email, or body', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const secretBodyTitle = 'TOP_SECRET_NOTE_TITLE_NEVER_LOG';
    const secretBodyContent = 'TOP_SECRET_NOTE_BODY_NEVER_LOG';

    const res = await request(app)
      .put('/notes/abc-note-id-999')
      .set('Authorization', 'Bearer secret-jwt-token-xyz987')
      .set('X-Request-Id', 'req-log-test-001')
      .set('X-Forwarded-For', '198.51.100.77')
      .send({ title: secretBodyTitle, body: secretBodyContent });

    expect(res.status).toBe(404);
    expect(infoSpy).toHaveBeenCalledTimes(1);

    const loggedRaw = String(infoSpy.mock.calls[0][0]);
    const parsed = JSON.parse(loggedRaw);

    expect(Object.keys(parsed).sort()).toEqual([
      'durationMs',
      'method',
      'requestId',
      'route',
      'status',
    ]);
    expect(parsed.method).toBe('PUT');
    expect(parsed.route).toBe('/notes/:id');
    expect(parsed.status).toBe(404);
    expect(typeof parsed.durationMs).toBe('number');
    expect(parsed.durationMs).toBeGreaterThanOrEqual(0);
    expect(parsed.requestId).toBe('req-log-test-001');

    // Combine ALL console outputs across info/log/warn/error and verify none contain sensitive values
    const allConsoleOutput = [
      ...infoSpy.mock.calls.flat(),
      ...logSpy.mock.calls.flat(),
      ...warnSpy.mock.calls.flat(),
      ...errSpy.mock.calls.flat(),
    ].join('\n');

    expect(allConsoleOutput).not.toContain('Authorization');
    expect(allConsoleOutput).not.toContain('authorization');
    expect(allConsoleOutput).not.toContain('Bearer');
    expect(allConsoleOutput).not.toContain('secret-jwt-token-xyz987');
    expect(allConsoleOutput).not.toContain('sensitive-user@example.com');
    expect(allConsoleOutput).not.toContain(secretBodyTitle);
    expect(allConsoleOutput).not.toContain(secretBodyContent);
    expect(allConsoleOutput).not.toContain('abc-note-id-999');
  });

  it('logs one structured line for public GET /health and matched GET /notes root route', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

    const healthRes = await request(app)
      .get('/health')
      .set('Authorization', 'Bearer should-never-appear-on-health')
      .set('X-Forwarded-For', '198.51.100.78');

    expect(healthRes.status).toBe(200);
    expect(infoSpy).toHaveBeenCalledTimes(1);

    const first = JSON.parse(infoSpy.mock.calls[0][0]);
    expect(first.method).toBe('GET');
    expect(first.route).toBe('/health');
    expect(first.status).toBe(200);
    expect(typeof first.requestId).toBe('string');
    expect(infoSpy.mock.calls[0][0]).not.toContain('should-never-appear-on-health');

    infoSpy.mockClear();

    const notesRes = await request(app)
      .get('/notes?limit=10')
      .set('Authorization', 'Bearer secret-jwt-token-xyz987')
      .set('X-Forwarded-For', '198.51.100.78');

    expect(notesRes.status).toBe(200);
    expect(infoSpy).toHaveBeenCalledTimes(1);

    const second = JSON.parse(infoSpy.mock.calls[0][0]);
    expect(second.method).toBe('GET');
    expect(second.route).toBe('/notes');
    expect(second.status).toBe(200);
    expect(infoSpy.mock.calls[0][0]).not.toContain('limit=10');
    expect(infoSpy.mock.calls[0][0]).not.toContain('secret-jwt-token-xyz987');
  });
});
