import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import esbuild from '../node_modules/esbuild/lib/main.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientSrc = path.resolve(__dirname, '../src');
const outDir = path.join(__dirname, '.tmp-session-bundle');

// Bundle api.js and sessionManager.js cleanly with import.meta.env replaced
await esbuild.build({
  entryPoints: [
    path.join(clientSrc, 'services/sessionManager.js'),
    path.join(clientSrc, 'services/api.js'),
  ],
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

function createStorageMock(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get length() { return map.size; },
    key(i) { return [...map.keys()][i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    keys() { return [...map.keys()]; },
  };
}

// Install lightweight window mock (with addEventListener/removeEventListener for Firebase SDK)
globalThis.window = {
  localStorage: createStorageMock(),
  sessionStorage: createStorageMock(),
  location: { pathname: '/app', assignCalls: [], assign(u) { this.assignCalls.push(u); } },
  dispatchEvent() {},
  addEventListener() {},
  removeEventListener() {},
};

const sessionMod = await import(pathToFileURL(path.join(outDir, 'services/sessionManager.js')).href);
const apiMod = await import(pathToFileURL(path.join(outDir, 'services/api.js')).href);

test('resetSessionState clears synapse_* storage keys, aborts in-flight requests, and notifies caches/contexts', () => {
  window.localStorage = createStorageMock({
    synapse_auth_active: 'true',
    synapse_demo_active: 'true',
    unrelated_theme: 'dark',
  });
  window.sessionStorage = createStorageMock({
    synapse_cached_query: 'foo',
    other_tab_key: 'keep',
  });

  const reg = sessionMod.registerRequestController();
  assert.equal(reg.controller.signal.aborted, false);
  assert.equal(sessionMod.getActiveRequestCount(), 1);

  let clearedNotes = false;
  let clearedGraph = false;
  const unsub1 = sessionMod.subscribeSessionReset(() => { clearedNotes = true; });
  const unsub2 = sessionMod.subscribeSessionReset(() => { clearedGraph = true; });

  sessionMod.resetSessionState();

  assert.equal(reg.controller.signal.aborted, true);
  assert.equal(reg.controller.__abortedBySession, true);
  assert.equal(sessionMod.getActiveRequestCount(), 0);
  assert.equal(window.localStorage.getItem('synapse_auth_active'), null);
  assert.equal(window.localStorage.getItem('synapse_demo_active'), null);
  assert.equal(window.localStorage.getItem('unrelated_theme'), 'dark');
  assert.equal(window.sessionStorage.getItem('synapse_cached_query'), null);
  assert.equal(window.sessionStorage.getItem('other_tab_key'), 'keep');
  assert.equal(clearedNotes, true);
  assert.equal(clearedGraph, true);

  unsub1();
  unsub2();
});

test('executeApiRequest refreshes token ONCE on 401 and succeeds on retry without signing out', async () => {
  const tokenCalls = [];
  const fetchCalls = [];
  let expiredTriggered = false;

  const res = await apiMod.executeApiRequest('/notes', {}, {
    apiUrl: 'https://api.example.test',
    getIdToken: async (forceRefresh) => {
      tokenCalls.push(forceRefresh);
      return forceRefresh ? 'fresh-token-user-b' : 'expired-token-user-a';
    },
    fetchWithTimeout: async (url, config) => {
      fetchCalls.push({ url, auth: config.headers.Authorization });
      if (config.headers.Authorization === 'Bearer expired-token-user-a') {
        return { status: 401, ok: false, json: async () => ({ error: 'Token expired' }) };
      }
      return { status: 200, ok: true, json: async () => ({ notes: [{ id: '1', title: 'OK' }] }) };
    },
    onAuthExpired: async () => { expiredTriggered = true; },
  });

  assert.deepEqual(tokenCalls, [false, true]);
  assert.equal(fetchCalls.length, 2);
  assert.equal(fetchCalls[0].auth, 'Bearer expired-token-user-a');
  assert.equal(fetchCalls[1].auth, 'Bearer fresh-token-user-b');
  assert.equal(expiredTriggered, false);
  assert.deepEqual(res, { notes: [{ id: '1', title: 'OK' }] });
});

test('executeApiRequest redirects once to /login?reason=expired when retry also returns 401, with no redirect loop on /login', async () => {
  window.location.pathname = '/app/graph';
  window.location.assignCalls = [];
  sessionMod.resetRedirectGuardForTest();

  let fetchAttempts = 0;
  await assert.rejects(
    () => apiMod.executeApiRequest('/notes', {}, {
      apiUrl: 'https://api.example.test',
      getIdToken: async (forceRefresh) => (forceRefresh ? 'still-bad-token' : 'bad-token'),
      fetchWithTimeout: async () => {
        fetchAttempts++;
        return { status: 401, ok: false, json: async () => ({ error: 'Invalid token' }) };
      },
    }),
    /Session expired/
  );

  // Token refreshed once -> retried once -> 2 total attempts -> redirected once
  assert.equal(fetchAttempts, 2);
  assert.deepEqual(window.location.assignCalls, ['/login?reason=expired']);

  // Calling handleSessionExpiredRedirect again while already on /login does NOT loop
  window.location.pathname = '/login';
  window.location.assignCalls = [];
  sessionMod.resetRedirectGuardForTest();
  await sessionMod.handleSessionExpiredRedirect();
  assert.deepEqual(window.location.assignCalls, []);
});

test('performAccountDeletion clears state, logs out, and navigates to / only after API succeeds (preserving session on failure for retry)', async () => {
  window.localStorage = createStorageMock({
    synapse_auth_active: 'true',
    synapse_demo_active: 'false',
  });
  let stateCleared = 0;
  const unsub = sessionMod.subscribeSessionReset(() => { stateCleared += 1; });
  let logoutCalls = 0;
  const navCalls = [];

  // Failure path: API fails -> session state NOT cleared, logout NOT called, no redirect (retryable!)
  await assert.rejects(
    () => sessionMod.performAccountDeletion({
      deleteAccount: async () => { throw new Error('FIREBASE_DELETE_FAILED'); },
      logout: async () => { logoutCalls += 1; },
      navigate: (to, opts) => navCalls.push({ to, opts }),
    }),
    /FIREBASE_DELETE_FAILED/
  );
  assert.equal(stateCleared, 0);
  assert.equal(logoutCalls, 0);
  assert.equal(navCalls.length, 0);
  assert.equal(window.localStorage.getItem('synapse_auth_active'), 'true');

  // Success path: clears state, signs out (even if Firebase throws), navigates to /
  await sessionMod.performAccountDeletion({
    deleteAccount: async () => ({ deleted: true }),
    logout: async () => { logoutCalls += 1; throw new Error('already invalidated'); },
    navigate: (to, opts) => navCalls.push({ to, opts }),
  });
  unsub();

  assert.equal(stateCleared, 1);
  assert.equal(logoutCalls, 1);
  assert.equal(window.localStorage.getItem('synapse_auth_active'), null);
  assert.deepEqual(navCalls, [{ to: '/', opts: { replace: true } }]);
});
