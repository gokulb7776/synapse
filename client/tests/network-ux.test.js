import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import esbuild from '../node_modules/esbuild/lib/main.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientSrc = path.resolve(__dirname, '../src');
const outDir = path.join(__dirname, '.tmp-network-bundle');

await esbuild.build({
  entryPoints: [path.join(clientSrc, 'services/api.js')],
  outbase: clientSrc,
  outdir: outDir,
  bundle: true,
  format: 'esm',
  platform: 'browser',
  write: true,
  define: {
    'import.meta.env.DEV': 'false',
    'import.meta.env.PROD': 'true',
    'import.meta.env.VITE_API_URL': '"https://api.example.test"',
    'import.meta.env.VITE_FIREBASE_API_KEY': '"test"',
    'import.meta.env.VITE_FIREBASE_AUTH_DOMAIN': '"test.firebaseapp.com"',
    'import.meta.env.VITE_FIREBASE_PROJECT_ID': '"test"',
    'import.meta.env.VITE_FIREBASE_STORAGE_BUCKET': '"test.appspot.com"',
    'import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID': '"123"',
    'import.meta.env.VITE_FIREBASE_APP_ID': '"1:123:web:abc"',
    'import.meta.env.VITE_USE_AUTH_EMULATOR': '"false"',
    'import.meta.env.VITE_AUTH_BYPASS': '"false"',
    'import.meta.env.VITE_DEV_BYPASS_UID': '""',
  },
});

test.after(() => {
  fs.rmSync(outDir, { recursive: true, force: true });
});

const dispatchedEvents = [];
globalThis.CustomEvent = class CustomEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.detail = init.detail;
  }
};
globalThis.window = {
  localStorage: { get length() { return 0; }, key() { return null; }, getItem() { return null; }, setItem() {}, removeItem() {} },
  sessionStorage: { get length() { return 0; }, key() { return null; }, getItem() { return null; }, setItem() {}, removeItem() {} },
  location: { pathname: '/app', assign() {} },
  dispatchEvent(evt) {
    dispatchedEvents.push(evt.type);
    return true;
  },
  addEventListener() {},
  removeEventListener() {},
};

const apiMod = await import(pathToFileURL(path.join(outDir, 'services/api.js')).href);

test('Network UX: 503 waking error retries bounded times and exposes retryable error', async () => {
  dispatchedEvents.length = 0;
  let attempts = 0;

  await assert.rejects(
    apiMod.executeApiRequest('/notes', {}, {
      apiUrl: 'https://api.example.test',
      getIdToken: async () => 'tok-1',
      backoffDelayFn: () => 1,
      fetchWithTimeout: async () => {
        attempts += 1;
        return {
          ok: false,
          status: 503,
          json: async () => ({ error: 'database_unavailable' }),
        };
      },
    }),
    (err) => err.status === 503 && err.isRetryable === true
  );

  assert.equal(attempts, 3, 'Should attempt initial call plus MAX_RETRIES (2)');
  assert.equal(
    dispatchedEvents.filter((e) => e === 'api:slow-or-waking').length,
    3,
    'Should emit waking event for each 503 attempt'
  );
});

test('Network UX: capacity_reached 503 does not trigger waking banner or retries', async () => {
  dispatchedEvents.length = 0;
  let attempts = 0;

  await assert.rejects(
    apiMod.executeApiRequest('/notes', { method: 'POST' }, {
      apiUrl: 'https://api.example.test',
      getIdToken: async () => 'tok-1',
      backoffDelayFn: () => 1,
      fetchWithTimeout: async () => {
        attempts += 1;
        return {
          ok: false,
          status: 503,
          json: async () => ({ error: 'capacity_reached' }),
        };
      },
    }),
    (err) => err.status === 503 && err.code === 'capacity_reached' && err.isRetryable === false
  );

  assert.equal(attempts, 1);
  assert.equal(dispatchedEvents.includes('api:slow-or-waking'), false);
});

test('Network UX: timeouts respect maxRetries=0 and transition immediately to retryable error', async () => {
  dispatchedEvents.length = 0;
  let attempts = 0;

  await assert.rejects(
    apiMod.executeApiRequest('/search?q=hello', { maxRetries: 0 }, {
      apiUrl: 'https://api.example.test',
      getIdToken: async () => 'tok-1',
      backoffDelayFn: () => 1,
      fetchWithTimeout: async () => {
        attempts += 1;
        const err = new Error('Request timed out');
        err.name = 'AbortError';
        throw err;
      },
    }),
    (err) => err.name === 'AbortError' && err.isRetryable === true
  );

  assert.equal(attempts, 1);
});

test('Network UX: succeeding after a retry emits api:active for banner recovery', async () => {
  dispatchedEvents.length = 0;
  let attempts = 0;

  const result = await apiMod.executeApiRequest('/notes', {}, {
    apiUrl: 'https://api.example.test',
    getIdToken: async () => 'tok-1',
    backoffDelayFn: () => 1,
    fetchWithTimeout: async () => {
      attempts += 1;
      if (attempts === 1) {
        return { ok: false, status: 503, json: async () => ({ error: 'database_unavailable' }) };
      }
      return { ok: true, status: 200, json: async () => ({ notes: [] }) };
    },
  });

  assert.deepEqual(result, { notes: [] });
  assert.equal(attempts, 2);
  assert.equal(dispatchedEvents.includes('api:slow-or-waking'), true);
  assert.equal(dispatchedEvents.includes('api:active'), true);
});
