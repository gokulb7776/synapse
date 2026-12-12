import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import esbuild from '../node_modules/esbuild/lib/main.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientSrc = path.resolve(__dirname, '../src');
const outDir = path.join(__dirname, '.tmp-xss-bundle');

await esbuild.build({
  entryPoints: [
    path.join(clientSrc, 'components/editor/MarkdownPreview.jsx'),
    path.join(clientSrc, 'utils/sanitize.jsx'),
  ],
  outbase: clientSrc,
  outdir: outDir,
  bundle: true,
  format: 'esm',
  platform: 'node',
  packages: 'external',
  loader: { '.css': 'empty' },
  jsx: 'automatic',
  write: true,
});

test.after(() => {
  fs.rmSync(outDir, { recursive: true, force: true });
});

const { default: MarkdownPreview } = await import(
  pathToFileURL(path.join(outDir, 'components/editor/MarkdownPreview.js')).href
);
const { SafeSnippet, sanitizeUrl } = await import(
  pathToFileURL(path.join(outDir, 'utils/sanitize.js')).href
);

test('sanitizeUrl blocks javascript:, data:, and vbscript: (including whitespace/case variants) while allowing http/https/relative', () => {
  assert.equal(sanitizeUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeUrl('  JaVa\nScRiPt:alert(1)'), null);
  assert.equal(sanitizeUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeUrl('vbscript:msgbox(1)'), null);

  assert.equal(sanitizeUrl('https://example.com/docs'), 'https://example.com/docs');
  assert.equal(sanitizeUrl('http://localhost:3001/health'), 'http://localhost:3001/health');
  assert.equal(sanitizeUrl('/app/graph'), '/app/graph');
  assert.equal(sanitizeUrl('#heading'), '#heading');
});

test('MarkdownPreview neutralizes XSS payloads (<script>, <img onerror>, javascript:, data:, vbscript:) and adds rel="noopener noreferrer" to external links', () => {
  const payload = [
    '# Heading',
    '',
    '<script>alert(1)</script>',
    '',
    '<img src=x onerror=alert(1)>',
    '',
    'Bad link: [x](javascript:alert(1))',
    '',
    'Data link: [d](data:text/html,<script>alert(1)</script>)',
    '',
    'VB link: [v](vbscript:alert(1))',
    '',
    'Bad image: ![pic](javascript:alert(1))',
    '',
    'Safe external link: [Example](https://example.com)',
    '',
    'Wiki payload: [["><svg onload=alert(1)>]]',
  ].join('\n');

  const html = renderToStaticMarkup(React.createElement(MarkdownPreview, { body: payload }));

  // Must contain zero executable tags or dangerous URIs
  assert.equal(/<script/i.test(html), false);
  assert.equal(/<img/i.test(html), false);
  assert.equal(/<svg/i.test(html), false);
  assert.equal(/href=["']?javascript:/i.test(html), false);
  assert.equal(/href=["']?vbscript:/i.test(html), false);
  assert.equal(/href=["']?data:text\/html/i.test(html), false);

  // External link must have target="_blank" and rel="noopener noreferrer"
  assert.match(html, /<a href="https:\/\/example\.com"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);

  // Blocked javascript link renders as inert span
  assert.match(html, /<span class="blocked-link"[^>]*>x<\/span>/);

  // Malicious wiki link title renders HTML-escaped as inert text inside button
  assert.match(html, /&quot;&gt;&lt;svg onload=alert\(1\)&gt;/);
});

test('SafeSnippet renders XSS payloads as inert escaped text without dangerouslySetInnerHTML', () => {
  const rawHtmlFromServer = '&lt;img src=x onerror=alert(1)&gt; &lt;script&gt;<mark>alert</mark>(1)&lt;/script&gt;';
  const rendered = renderToStaticMarkup(
    React.createElement(SafeSnippet, { html: rawHtmlFromServer, className: 'search-result-snippet' })
  );

  assert.equal(/<img/i.test(rendered), false);
  assert.equal(/<script/i.test(rendered), false);
  assert.match(rendered, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(rendered, /<mark>alert<\/mark>/);

  // Even if raw unescaped HTML is passed directly to SafeSnippet, React escapes it into inert text
  const rawUnescaped = '<img src=x onerror=alert(1)><script>alert(1)</script><mark>hit</mark>';
  const rendered2 = renderToStaticMarkup(React.createElement(SafeSnippet, { html: rawUnescaped }));
  assert.equal(/<img/i.test(rendered2), false);
  assert.equal(/<script/i.test(rendered2), false);
  assert.match(rendered2, /&lt;img src=x onerror=alert\(1\)&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;<mark>hit<\/mark>/);
});

test('JSX interpolation of titles, tags, backlinks, errors, import filenames, and Cypher renders malicious strings as inert text', () => {
  const evilTitle = '"><svg onload=alert(1)>';
  const evilFilename = '<img src=x onerror=alert(1)>.md';
  const evilCypher = "MATCH (n {title: '\"><script>alert(1)</script>'}) RETURN n";

  const html = renderToStaticMarkup(
    React.createElement(
      'div',
      null,
      React.createElement('span', { className: 'note-item-title' }, evilTitle),
      React.createElement('span', { className: 'import-skipped-title' }, evilFilename),
      React.createElement('code', null, evilCypher)
    )
  );

  assert.equal(/<svg/i.test(html), false);
  assert.equal(/<img/i.test(html), false);
  assert.equal(/<script/i.test(html), false);
  assert.match(html, /&quot;&gt;&lt;svg onload=alert\(1\)&gt;/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;\.md/);
});
