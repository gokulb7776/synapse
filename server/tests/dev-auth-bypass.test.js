import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { requireAuth } from '../src/middleware/auth.js';

// Mock Firebase Admin so verifyIdToken rejects any non-Firebase tokens
vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
      if (token === 'legit-firebase-token') {
        return { uid: 'real-user-123', email: 'real@example.com' };
      }
      throw new Error('Firebase verifyIdToken: Invalid token');
    }),
  },
  default: {},
}));

vi.mock('../src/config/neo4j.js', () => ({
  getSession: vi.fn(() => ({
    run: vi.fn().mockResolvedValue({}),
    close: vi.fn().mockResolvedValue({}),
  })),
}));

describe('Dev Auth Bypass Guard & Isolation Tests', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('CANNOT activate when NODE_ENV=production, even if DEV_AUTH_BYPASS=true', async () => {
    process.env.NODE_ENV = 'production';
    process.env.DEV_AUTH_BYPASS = 'true';

    const req = {
      headers: {
        authorization: 'Bearer dev-bypass-token',
      },
    };
    let statusCode = null;
    let jsonResponse = null;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(data) {
        jsonResponse = data;
        return this;
      },
    };
    const next = vi.fn();

    await requireAuth(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(statusCode).toBe(401);
    expect(jsonResponse).toEqual({ error: 'Invalid or expired token' });
    expect(req.user).toBeUndefined();
  });

  it('CANNOT activate when NODE_ENV=development but DEV_AUTH_BYPASS is false or unset', async () => {
    process.env.NODE_ENV = 'development';
    delete process.env.DEV_AUTH_BYPASS;

    const req = {
      headers: {
        authorization: 'Bearer dev-bypass-token',
      },
    };
    let statusCode = null;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(data) {
        return this;
      },
    };
    const next = vi.fn();

    await requireAuth(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(statusCode).toBe(401);
    expect(req.user).toBeUndefined();
  });

  it('activates ONLY when NODE_ENV=development AND DEV_AUTH_BYPASS=true', async () => {
    process.env.NODE_ENV = 'development';
    process.env.DEV_AUTH_BYPASS = 'true';

    const req = {
      headers: {
        authorization: 'Bearer dev-bypass-token',
      },
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };
    const next = vi.fn();

    await requireAuth(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toEqual({
      id: 'dev-user-bypass',
      email: 'dev@synapse.local',
    });
  });
});

  it('uses DEV_BYPASS_UID from env var and never trusts request headers/params', async () => {
    process.env.NODE_ENV = 'development';
    process.env.DEV_AUTH_BYPASS = 'true';
    process.env.DEV_BYPASS_UID = 'custom-env-uid-999';
    process.env.DEV_BYPASS_EMAIL = 'custom@env.local';

    const req = {
      headers: {
        authorization: 'Bearer dev-bypass-token',
        'x-user-id': 'attacker-spoofed-uid',
      },
      query: { id: 'spoofed-id' },
      body: { id: 'spoofed-id' },
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };
    const next = vi.fn();

    await requireAuth(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toEqual({
      id: 'custom-env-uid-999',
      email: 'custom@env.local',
    });
  });
