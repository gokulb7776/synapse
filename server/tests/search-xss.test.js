import { describe, it, expect } from 'vitest';
import { buildSearchSnippet, escapeHtml } from '../src/utils/lucene.js';

describe('Server Search Snippet XSS Escaping (lucene.js)', () => {
  it('HTML-escapes <img src=x onerror=alert(1)>, <script>alert(1)</script>, and "><svg onload=alert(1)> before wrapping matches in <mark>', () => {
    const body = 'Test <script>alert(1)</script> and <img src=x onerror=alert(1)> and "><svg onload=alert(1)> payload.';
    const snippet = buildSearchSnippet(body, 'Evil Note', 'script alert svg', 200);

    expect(snippet).not.toContain('<script>');
    expect(snippet).not.toContain('<img');
    expect(snippet).not.toContain('<svg');
    expect(snippet).toContain('&lt;<mark>script</mark>&gt;');
    expect(snippet).toContain('<mark>alert</mark>(1)');
    expect(snippet).toContain('&quot;&gt;&lt;<mark>svg</mark> onload=<mark>alert</mark>(1)&gt;');
  });

  it('never breaks HTML entities when searching for "lt", "gt", "amp", or "quot"', () => {
    const body = '<script>foo & "bar"</script> lt gt amp quot';
    const snippet = buildSearchSnippet(body, 'Entities', 'lt amp quot', 200);

    // Escaped <script> must stay intact (&lt;script&gt;), NOT become &<mark>lt</mark>;
    expect(snippet).toContain('&lt;script&gt;');
    expect(snippet).toContain('&amp;');
    expect(snippet).toContain('&quot;');
    expect(snippet).not.toContain('&<mark>');
    // Real standalone words still highlighted
    expect(snippet).toContain('<mark>lt</mark>');
    expect(snippet).toContain('<mark>amp</mark>');
    expect(snippet).toContain('<mark>quot</mark>');
  });

  it('escapes title fallback safely when body is empty', () => {
    const snippet = buildSearchSnippet('', '"><svg onload=alert(1)>', 'svg', 100);
    expect(snippet).toBe(escapeHtml('"><') + '<mark>svg</mark>' + escapeHtml(' onload=alert(1)>'));
  });
});
