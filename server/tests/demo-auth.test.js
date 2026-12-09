import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { DEMO_UID } from '../src/config/demo.js';

// Mock Firebase Admin
vi.mock('../src/config/firebase.js', () => ({
  auth: {
    verifyIdToken: vi.fn(async (token) => {
      if (token === 'demo-token' || token === 'dev-demo-token') {
        return { uid: DEMO_UID, email: 'demo@synapse.local' };
      }
      if (token && token.startsWith('token-for-')) {
        const uid = token.replace('token-for-', '');
        return { uid, email: `${uid}@example.com` };
      }
      throw new Error('Invalid or expired token');
    }),
    createCustomToken: vi.fn(async (uid, claims) => {
      // Must be called with DEMO_UID
      return `custom-token-for-${uid}`;
    }),
  },
  default: {},
}));

import app from '../src/index.js';
import { auth } from '../src/config/firebase.js';

describe('Demo Read-Only Enforcement & POST /auth/demo', () => {
  const demoToken = 'demo-token';

  describe('POST /auth/demo endpoint', () => {
    it('mints a custom token strictly for DEMO_UID and ignores client-supplied UID', async () => {
      const res = await request(app)
        .post('/auth/demo')
        .send({ uid: 'attacker-chosen-uid', role: 'admin' });

      expect(res.status).toBe(200);
      expect(res.body.uid).toBe(DEMO_UID);
      expect(res.body.isDemo).toBe(true);
      expect(res.body.token).toBeDefined();

      // Confirm Firebase Admin createCustomToken was called with DEMO_UID, never attacker uid
      expect(auth.createCustomToken).toHaveBeenCalledWith(
        DEMO_UID,
        expect.objectContaining({ isDemo: true })
      );
    });
  });

  describe('Read-only enforcement on write routes (HTTP 403)', () => {
    it('POST /notes returns 403 Forbidden for demo user', async () => {
      const res = await request(app)
        .post('/notes')
        .set('Authorization', `Bearer ${demoToken}`)
        .send({ title: 'Illegal Note', body: 'Demo writing note' });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('DEMO_READ_ONLY');
      expect(res.body.error).toContain('Demo account is read-only');
    });

    it('PUT /notes/:id returns 403 Forbidden for demo user', async () => {
      const res = await request(app)
        .put('/notes/any-note-id')
        .set('Authorization', `Bearer ${demoToken}`)
        .send({ title: 'Updated Title' });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('DEMO_READ_ONLY');
      expect(res.body.error).toContain('Demo account is read-only');
    });

    it('DELETE /notes/:id returns 403 Forbidden for demo user', async () => {
      const res = await request(app)
        .delete('/notes/any-note-id')
        .set('Authorization', `Bearer ${demoToken}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('DEMO_READ_ONLY');
      expect(res.body.error).toContain('Demo account is read-only');
    });

    it('POST /import returns 403 Forbidden for demo user', async () => {
      const res = await request(app)
        .post('/import')
        .set('Authorization', `Bearer ${demoToken}`)
        .attach('files', Buffer.from('# Imported Note'), 'test.md');

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('DEMO_READ_ONLY');
      expect(res.body.error).toContain('Demo account is read-only');
    });

    it('POST /insights/recompute returns 403 Forbidden for demo user', async () => {
      const res = await request(app)
        .post('/insights/recompute')
        .set('Authorization', `Bearer ${demoToken}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('DEMO_READ_ONLY');
      expect(res.body.error).toContain('Demo account is read-only');
    });
  });

  describe('Read routes succeed for demo user (HTTP 200)', () => {
    it('GET /notes returns 200 for demo user', async () => {
      const res = await request(app)
        .get('/notes')
        .set('Authorization', `Bearer ${demoToken}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('notes');
    });

    it('GET /graph returns 200 for demo user', async () => {
      const res = await request(app)
        .get('/graph')
        .set('Authorization', `Bearer ${demoToken}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('nodes');
      expect(res.body).toHaveProperty('edges');
    });

    it('GET /export returns 200 for demo user', async () => {
      const res = await request(app)
        .get('/export')
        .set('Authorization', `Bearer ${demoToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/zip');
    });
  });
});
