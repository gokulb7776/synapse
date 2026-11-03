import { describe, it, expect } from 'vitest';
import { parseNote, normalizeTitle, rewriteWikiLinks, extractSnippet } from '../src/utils/parser.js';

// ─── normalizeTitle ──────────────────────────────────────────────

describe('normalizeTitle', () => {
  it('trims whitespace', () => {
    expect(normalizeTitle('  Hello  ')).toBe('hello');
  });

  it('collapses multiple spaces', () => {
    expect(normalizeTitle('Hello   World')).toBe('hello world');
  });

  it('lowercases', () => {
    expect(normalizeTitle('Hello World')).toBe('hello world');
  });

  it('handles empty string', () => {
    expect(normalizeTitle('')).toBe('');
  });

  it('handles null/undefined', () => {
    expect(normalizeTitle(null)).toBe('');
    expect(normalizeTitle(undefined)).toBe('');
  });

  it('handles tabs and newlines', () => {
    expect(normalizeTitle("Hello\t\nWorld")).toBe('hello world');
  });
});

// ─── Basic link extraction ───────────────────────────────────────

describe('parseNote — link extraction', () => {
  it('extracts a single link', () => {
    const { links } = parseNote('Check out [[My Note]]');
    expect(links).toEqual(['my note']);
  });

  it('extracts multiple links', () => {
    const { links } = parseNote('See [[Note A]] and [[Note B]]');
    expect(links).toEqual(['note a', 'note b']);
  });

  it('extracts link with alias (pipe syntax)', () => {
    const { links } = parseNote('Read [[Real Title|display text]]');
    expect(links).toEqual(['real title']);
  });

  it('extracts link target before pipe, ignoring alias', () => {
    const { links } = parseNote('[[Target Title|Click here for more]]');
    expect(links).toEqual(['target title']);
  });

  it('trims whitespace inside brackets', () => {
    const { links } = parseNote('See [[ Spaced Title ]]');
    expect(links).toEqual(['spaced title']);
  });

  it('ignores empty link targets [[]]', () => {
    const { links } = parseNote('Empty [[]] link');
    expect(links).toEqual([]);
  });

  it('extracts links at start and end of line', () => {
    const { links } = parseNote('[[Start]] middle [[End]]');
    expect(links).toEqual(['start', 'end']);
  });

  it('handles links on multiple lines', () => {
    const { links } = parseNote('Line 1 [[A]]\nLine 2 [[B]]\nLine 3 [[C]]');
    expect(links).toEqual(['a', 'b', 'c']);
  });
});

// ─── Basic tag extraction ────────────────────────────────────────

describe('parseNote — tag extraction', () => {
  it('extracts a single tag', () => {
    const { tags } = parseNote('This is #important');
    expect(tags).toEqual(['important']);
  });

  it('extracts multiple tags', () => {
    const { tags } = parseNote('#hello #world');
    expect(tags).toEqual(['hello', 'world']);
  });

  it('extracts tags with hyphens and underscores', () => {
    const { tags } = parseNote('#my-tag #another_tag #mixed-tag_2');
    expect(tags).toEqual(['my-tag', 'another_tag', 'mixed-tag_2']);
  });

  it('tags must start with a letter', () => {
    const { tags } = parseNote('#123 is not a tag but #abc is');
    expect(tags).toEqual(['abc']);
  });

  it('extracts tag at start of line', () => {
    const { tags } = parseNote('#first word');
    expect(tags).toEqual(['first']);
  });

  it('normalizes tags to lowercase', () => {
    const { tags } = parseNote('#MyTag #UPPER');
    expect(tags).toEqual(['mytag', 'upper']);
  });
});

// ─── Code block exclusion ────────────────────────────────────────

describe('parseNote — code block exclusion', () => {
  it('ignores links inside fenced code blocks', () => {
    const body = `Before [[real]]
\`\`\`
[[not a link]]
#not-a-tag
\`\`\`
After [[also real]]`;
    const { links, tags } = parseNote(body);
    expect(links).toEqual(['real', 'also real']);
    expect(tags).toEqual([]);
  });

  it('ignores links inside fenced code with language', () => {
    const body = `\`\`\`javascript
const x = "[[not a link]]";
// #not-a-tag
\`\`\`
Outside [[real link]] #real-tag`;
    const { links, tags } = parseNote(body);
    expect(links).toEqual(['real link']);
    expect(tags).toEqual(['real-tag']);
  });

  it('ignores links inside inline code', () => {
    const body = 'Use `[[not a link]]` to reference and `#not-a-tag` for tagging. But [[real]] and #actual work.';
    const { links, tags } = parseNote(body);
    expect(links).toEqual(['real']);
    expect(tags).toEqual(['actual']);
  });

  it('handles multiple fenced code blocks', () => {
    const body = `Text [[A]]
\`\`\`
[[B]]
\`\`\`
More [[C]]
\`\`\`python
[[D]]
\`\`\`
End [[E]]`;
    const { links } = parseNote(body);
    expect(links).toEqual(['a', 'c', 'e']);
  });
});

// ─── Heading exclusion ───────────────────────────────────────────

describe('parseNote — heading exclusion', () => {
  it('does not treat markdown headings as tags', () => {
    const body = `# Heading One
## Heading Two
### Heading Three
Regular #tag here`;
    const { tags } = parseNote(body);
    expect(tags).toEqual(['tag']);
  });

  it('does not extract heading content as tags', () => {
    const body = '# This is a heading\nSome text with #real-tag';
    const { tags } = parseNote(body);
    expect(tags).toEqual(['real-tag']);
  });
});

// ─── URL fragment exclusion ──────────────────────────────────────

describe('parseNote — URL fragment exclusion', () => {
  it('does not treat URL fragments as tags', () => {
    const body = 'Visit https://example.com/page#section for more';
    const { tags } = parseNote(body);
    expect(tags).toEqual([]);
  });

  it('does not treat http URL fragments as tags', () => {
    const body = 'See http://x.com/a#fragment and #real-tag';
    const { tags } = parseNote(body);
    expect(tags).toEqual(['real-tag']);
  });

  it('does not extract tags from markdown link URLs', () => {
    const body = 'Click [link](https://example.com#anchor) and #valid';
    const { tags } = parseNote(body);
    expect(tags).toEqual(['valid']);
  });
});

// ─── Deduplication ───────────────────────────────────────────────

describe('parseNote — deduplication', () => {
  it('deduplicates identical links', () => {
    const { links } = parseNote('[[A]] and [[A]] again');
    expect(links).toEqual(['a']);
  });

  it('deduplicates links case-insensitively', () => {
    const { links } = parseNote('[[Hello]] and [[hello]] and [[HELLO]]');
    expect(links).toEqual(['hello']);
  });

  it('deduplicates identical tags', () => {
    const { tags } = parseNote('#same #same #same');
    expect(tags).toEqual(['same']);
  });

  it('deduplicates tags case-insensitively', () => {
    const { tags } = parseNote('#Tag #tag #TAG');
    expect(tags).toEqual(['tag']);
  });
});

// ─── Mixed content ───────────────────────────────────────────────

describe('parseNote — mixed content', () => {
  it('extracts links and tags from the same line', () => {
    const { links, tags } = parseNote('See [[Note A]] about #topic and [[Note B]]');
    expect(links).toEqual(['note a', 'note b']);
    expect(tags).toEqual(['topic']);
  });

  it('handles empty body', () => {
    const { links, tags } = parseNote('');
    expect(links).toEqual([]);
    expect(tags).toEqual([]);
  });

  it('handles body with no links or tags', () => {
    const { links, tags } = parseNote('Just some plain text without anything special.');
    expect(links).toEqual([]);
    expect(tags).toEqual([]);
  });

  it('handles null body', () => {
    const { links, tags } = parseNote(null);
    expect(links).toEqual([]);
    expect(tags).toEqual([]);
  });

  it('handles complex multi-paragraph document', () => {
    const body = `# My Document

This is about [[Graph Theory]] and #algorithms.

## Section 2

Here we discuss [[Dijkstra]] and [[Bellman-Ford|BF algorithm]].
Check the code:

\`\`\`python
# This is NOT a tag
link = "[[Not A Link]]"
\`\`\`

Use \`[[inline code]]\` for examples. Visit https://en.wikipedia.org/wiki/Graph#History

More about #data-structures and [[Binary Trees]].

Tags: #computer-science #graphs

See also [[Graph Theory]] again (should dedup).`;

    const { links, tags } = parseNote(body);
    expect(links).toEqual(['graph theory', 'dijkstra', 'bellman-ford', 'binary trees']);
    expect(tags).toEqual(['algorithms', 'data-structures', 'computer-science', 'graphs']);
  });
});

// ─── Edge cases ──────────────────────────────────────────────────

describe('parseNote — edge cases', () => {
  it('handles link with only whitespace inside', () => {
    const { links } = parseNote('Empty [[   ]] link');
    expect(links).toEqual([]);
  });

  it('handles consecutive links with no space', () => {
    const { links } = parseNote('[[A]][[B]]');
    expect(links).toEqual(['a', 'b']);
  });

  it('handles tag immediately after period', () => {
    const { tags } = parseNote('End of sentence.#tag');
    expect(tags).toEqual(['tag']);
  });

  it('handles tag in parentheses', () => {
    const { tags } = parseNote('Something (#important) here');
    expect(tags).toEqual(['important']);
  });

  it('handles link with special chars in title', () => {
    const { links } = parseNote('See [[C++ Programming]]');
    expect(links).toEqual(['c++ programming']);
  });

  it('handles very long body efficiently', () => {
    const body = Array(1000).fill('Some text [[Link]] and #tag.').join('\n');
    const { links, tags } = parseNote(body);
    expect(links).toEqual(['link']);
    expect(tags).toEqual(['tag']);
  });
});

// ─── rewriteWikiLinks ────────────────────────────────────────────

describe('rewriteWikiLinks', () => {
  it('rewrites single [[Old Title]] to [[New Title]]', () => {
    const res = rewriteWikiLinks('See [[Target]] for details', 'Target', 'Target Renamed');
    expect(res).toBe('See [[Target Renamed]] for details');
  });

  it('rewrites case-insensitively and with trimmed spacing', () => {
    const res = rewriteWikiLinks('See [[ target ]] here', 'Target', 'Target Renamed');
    expect(res).toBe('See [[Target Renamed]] here');
  });

  it('preserves pipe alias when rewriting link', () => {
    const res = rewriteWikiLinks('Read [[Target|my custom label]]', 'Target', 'Target Renamed');
    expect(res).toBe('Read [[Target Renamed|my custom label]]');
  });

  it('does NOT rewrite inside fenced code blocks', () => {
    const body = '```\n[[Target]]\n```\nOutside [[Target]]';
    const res = rewriteWikiLinks(body, 'Target', 'Target Renamed');
    expect(res).toBe('```\n[[Target]]\n```\nOutside [[Target Renamed]]');
  });

  it('does NOT rewrite inside inline code', () => {
    const body = 'Use `[[Target]]` syntax, but see [[Target]]';
    const res = rewriteWikiLinks(body, 'Target', 'Target Renamed');
    expect(res).toBe('Use `[[Target]]` syntax, but see [[Target Renamed]]');
  });

  it('does not affect unrelated links', () => {
    const body = 'Links: [[Unrelated]] and [[Target]]';
    const res = rewriteWikiLinks(body, 'Target', 'Target Renamed');
    expect(res).toBe('Links: [[Unrelated]] and [[Target Renamed]]');
  });
});

// ─── extractSnippet ──────────────────────────────────────────────

describe('extractSnippet', () => {
  it('extracts snippet around exact wiki link', () => {
    const body = 'In modern computer science, [[Quantum Computing]] is revolutionizing key cryptographic algorithms.';
    const snippet = extractSnippet(body, 'Quantum Computing', 20);
    expect(snippet).toContain('[[Quantum Computing]]');
    expect(snippet.startsWith('…') || snippet.includes('computer science')).toBe(true);
  });

  it('extracts snippet for aliased link', () => {
    const body = 'We researched [[Quantum Computing|QC]] and found interesting properties.';
    const snippet = extractSnippet(body, 'Quantum Computing', 30);
    expect(snippet).toContain('[[Quantum Computing|QC]]');
  });

  it('matches link case-insensitively', () => {
    const body = 'We researched [[quantum computing]] and found interesting properties.';
    const snippet = extractSnippet(body, 'Quantum Computing', 30);
    expect(snippet).toContain('[[quantum computing]]');
  });

  it('handles link at the start or end of text cleanly', () => {
    const startBody = '[[Quantum Computing]] is the beginning of an extremely long and detailed research paper covering topics in modern quantum information physics.';
    expect(extractSnippet(startBody, 'Quantum Computing', 20)).toBe('[[Quantum Computing]] is the beginning of …');

    const endBody = 'This note concludes with [[Quantum Computing]]';
    expect(extractSnippet(endBody, 'Quantum Computing', 20)).toBe('This note concludes with [[Quantum Computing]]');
  });

  it('returns fallback snippet if link not explicitly found in body', () => {
    const body = 'General notes without an explicit link syntax.';
    const snippet = extractSnippet(body, 'Target Note', 15);
    expect(snippet).toBe('General notes without an …');
  });

  it('handles empty or missing parameters safely', () => {
    expect(extractSnippet('', 'Target')).toBe('');
    expect(extractSnippet(null, 'Target')).toBe('');
    expect(extractSnippet('Some body', '')).toBe('');
  });
});
