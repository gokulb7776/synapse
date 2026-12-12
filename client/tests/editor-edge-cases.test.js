import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import esbuild from '../node_modules/esbuild/lib/main.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientSrc = path.resolve(__dirname, '../src');
const outDir = path.join(__dirname, '.tmp-editor-bundle');

await esbuild.build({
  entryPoints: [path.join(clientSrc, 'hooks/useNotes.js')],
  outbase: clientSrc,
  outdir: outDir,
  bundle: true,
  format: 'esm',
  platform: 'browser',
  external: ['react'],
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

globalThis.window = globalThis.window || {
  localStorage: { get length() { return 0; }, key() { return null; }, getItem() { return null; }, setItem() {}, removeItem() {} },
  sessionStorage: { get length() { return 0; }, key() { return null; }, getItem() { return null; }, setItem() {}, removeItem() {} },
  location: { pathname: '/app', assign() {} },
  addEventListener() {},
  removeEventListener() {},
};

const notesMod = await import(pathToFileURL(path.join(outDir, 'hooks/useNotes.js')).href);
const { createAutosaveController, MAX_TITLE_CHARS } = notesMod;

test('typing while a save is in flight queues latest text and saves sequentially without losing input', async () => {
  const saves = [];
  let releaseFirst;
  const firstPromise = new Promise((r) => { releaseFirst = r; });

  let latestState = {};
  const ctrl = createAutosaveController({
    delay: 10,
    onStateChange: (s) => { latestState = s; },
    saveFn: async (_id, data) => {
      saves.push(data);
      if (saves.length === 1) {
        await firstPromise;
        return { ...data, updatedAt: '2026-12-12T00:00:01.000Z' };
      }
      return { ...data, updatedAt: '2026-12-12T00:00:02.000Z' };
    },
  });

  ctrl.reset('n1', { title: 'Note', body: 'init', updatedAt: '2026-12-12T00:00:00.000Z' });
  ctrl.triggerSave({ title: 'Note', body: 'step 1' });

  // Wait for first save to go in flight
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(saves.length, 1);
  assert.equal(latestState.saveStatus, 'saving');

  // User continues typing while save 1 is still in flight!
  ctrl.triggerSave({ title: 'Note', body: 'step 2 typed during flight' });
  releaseFirst();
  await new Promise((r) => setTimeout(r, 40));

  assert.equal(saves.length, 2);
  assert.equal(saves[1].body, 'step 2 typed during flight');
  assert.equal(saves[1].expectedUpdatedAt, '2026-12-12T00:00:01.000Z');
  assert.equal(latestState.saveStatus, 'saved');
  assert.equal(latestState.isDirty, false);
  ctrl.dispose();
});

test('out-of-order / stale save response after note switch or reset is ignored cleanly', async () => {
  let resolveStale;
  let latestState = {};
  const ctrl = createAutosaveController({
    delay: 10,
    onStateChange: (s) => { latestState = s; },
    saveFn: () => new Promise((r) => { resolveStale = r; }),
  });

  ctrl.reset('n1', { title: 'Old Note', body: 'a', updatedAt: 't0' });
  ctrl.triggerSave({ title: 'Old Note', body: 'b' });
  await new Promise((r) => setTimeout(r, 25));

  // Switch to another note before stale save completes
  ctrl.reset('n2', { title: 'New Note', body: 'clean', updatedAt: 't1' });
  resolveStale({ title: 'Old Note', body: 'b', updatedAt: 't99' });
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(latestState.saveStatus, 'idle');
  assert.equal(latestState.isDirty, false);
  ctrl.dispose();
});

test('failed/offline save retains dirty state & input and recovers cleanly on retrySave', async () => {
  let shouldFail = true;
  let latestState = {};
  const savedPayloads = [];

  const ctrl = createAutosaveController({
    delay: 10,
    onStateChange: (s) => { latestState = s; },
    saveFn: async (_id, data) => {
      if (shouldFail) {
        const err = new Error('You appear to be offline.');
        err.isOffline = true;
        throw err;
      }
      savedPayloads.push(data);
      return { ...data, updatedAt: 't2' };
    },
  });

  ctrl.reset('n1', { title: 'Offline Note', body: 'start', updatedAt: 't0' });
  ctrl.triggerSave({ title: 'Offline Note', body: 'unsaved offline paragraph' });
  await new Promise((r) => setTimeout(r, 30));

  assert.equal(latestState.saveStatus, 'error');
  assert.equal(latestState.isDirty, true);
  assert.match(latestState.saveError, /offline/);

  // Reconnect and retry
  shouldFail = false;
  await ctrl.retrySave();

  assert.equal(savedPayloads.length, 1);
  assert.equal(savedPayloads[0].body, 'unsaved offline paragraph');
  assert.equal(latestState.saveStatus, 'saved');
  assert.equal(latestState.isDirty, false);
  ctrl.dispose();
});

test('validates empty and >200-char titles without losing input and surfaces 409 conflict with overwrite', async () => {
  let latestState = {};
  let calls = 0;

  const ctrl = createAutosaveController({
    delay: 10,
    onStateChange: (s) => { latestState = s; },
    saveFn: async (_id, data) => {
      calls += 1;
      if (!data.force) {
        const err = new Error('Changed elsewhere');
        err.status = 409;
        err.code = 'NOTE_CONFLICT';
        err.currentNote = { title: 'Note', body: 'other tab', updatedAt: 't-other' };
        throw err;
      }
      return { ...data, updatedAt: 't-forced' };
    },
  });

  ctrl.reset('n1', { title: 'Note', body: 'x', updatedAt: 't0' });

  // Empty title
  ctrl.triggerSave({ title: '   ', body: 'x' });
  assert.equal(latestState.saveStatus, 'error');
  assert.equal(latestState.saveErrorCode, 'EMPTY_TITLE');
  assert.equal(calls, 0);

  // >200 char title
  ctrl.triggerSave({ title: 'X'.repeat(MAX_TITLE_CHARS + 1), body: 'x' });
  assert.equal(latestState.saveStatus, 'error');
  assert.equal(latestState.saveErrorCode, 'TITLE_TOO_LONG');
  assert.equal(calls, 0);

  // Valid title triggers 409 conflict -> user clicks overwriteConflict -> force: true succeeds
  ctrl.triggerSave({ title: 'Valid Title', body: 'my edit' });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(latestState.saveStatus, 'error');
  assert.equal(latestState.saveErrorCode, 'NOTE_CONFLICT');
  assert.equal(latestState.conflictNote.body, 'other tab');

  await ctrl.overwriteConflict();
  assert.equal(latestState.saveStatus, 'saved');
  assert.equal(latestState.conflictNote, null);
  assert.equal(latestState.isDirty, false);
  ctrl.dispose();
});
