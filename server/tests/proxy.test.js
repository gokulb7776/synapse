import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(),
    createCustomToken: vi.fn(async (uid) => `custom-token-for-${uid}`),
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

describe('Proxy Awareness (trust proxy = 1)', () => {
  it('configures Express trust proxy to 1 hop', () => {
    expect(app.get('trust proxy')).toBe(1);
  });

  it('keys rate limiters on the real client IP from X-Forwarded-For, not the proxy IP', async () => {
    const clientA = '198.51.100.10';
    const clientB = '198.51.100.20';

    // Exhaust POST /auth/demo limit (10 requests / 15 min) for Client A via simulated proxy XFF
    for (let i = 0; i < 10; i++) {
      const res = await request(app)
        .post('/auth/demo')
        .set('X-Forwarded-For', clientA);
      expect(res.status).toBe(200);
    }

    // 11th request from Client A must be rate limited (429)
    const limitedRes = await request(app)
      .post('/auth/demo')
      .set('X-Forwarded-For', clientA);
    expect(limitedRes.status).toBe(429);

    // Client B behind the same test socket/proxy must still succeed (200)
    const clientBRes = await request(app)
      .post('/auth/demo')
      .set('X-Forwarded-For', clientB);
    expect(clientBRes.status).toBe(200);

    // With 1 trusted hop, rightmost IP in multi-hop XFF (spoofed, realClient) is used
    const multiHopRes = await request(app)
      .post('/auth/demo')
      .set('X-Forwarded-For', `${clientB}, ${clientA}`);
    expect(multiHopRes.status).toBe(429);
  });
});
