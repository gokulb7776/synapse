import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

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
    run: vi.fn(async () => ({ records: [] })),
    close: vi.fn(async () => {}),
  })),
}));

import app from '../src/index.js';
import { parseAllowedOrigins } from '../src/config/cors.js';

describe('CORS Production Policy', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.NODE_ENV = 'production';
    process.env.CORS_ORIGIN = ' https://app.synapse.example/ , https://staging.synapse.example , * ';
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('trims origins, strips trailing slashes, and strips wildcards', () => {
    const parsed = parseAllowedOrigins(
      ' https://app.synapse.example/ , https://staging.synapse.example/// , * , https://*.evil.com ',
      'production'
    );
    expect(parsed).toEqual([
      'https://app.synapse.example',
      'https://staging.synapse.example',
    ]);
  });

  it('allows preflight OPTIONS from an allowed origin with Authorization header and app methods', async () => {
    const res = await request(app)
      .options('/notes')
      .set('Origin', 'https://app.synapse.example')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Authorization, Content-Type');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('https://app.synapse.example');
    expect(res.headers['access-control-allow-headers']).toContain('Authorization');
    expect(res.headers['access-control-allow-methods']).toContain('GET');
    expect(res.headers['access-control-allow-methods']).toContain('POST');
    expect(res.headers['access-control-allow-methods']).toContain('PUT');
    expect(res.headers['access-control-allow-methods']).toContain('DELETE');
  });

  it('rejects preflight OPTIONS from https://evil.example', async () => {
    const res = await request(app)
      .options('/notes')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Authorization');

    expect(res.status).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects localhost origins in production unless explicitly listed in CORS_ORIGIN', async () => {
    const res = await request(app)
      .options('/notes')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET');

    expect(res.status).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
