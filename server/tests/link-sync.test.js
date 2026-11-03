import { describe, it, expect } from 'vitest';
import { diffLinks, diffTags } from '../src/services/linkSyncService.js';

// ─── diffLinks ───────────────────────────────────────────────────

describe('diffLinks', () => {
  it('returns empty when both arrays are identical', () => {
    const result = diffLinks(['a', 'b', 'c'], ['a', 'b', 'c']);
    expect(result.toAdd).toEqual([]);
    expect(result.toRemove).toEqual([]);
  });

  it('returns all as toAdd when old is empty', () => {
    const result = diffLinks([], ['a', 'b']);
    expect(result.toAdd).toEqual(['a', 'b']);
    expect(result.toRemove).toEqual([]);
  });

  it('returns all as toRemove when new is empty', () => {
    const result = diffLinks(['a', 'b'], []);
    expect(result.toAdd).toEqual([]);
    expect(result.toRemove).toEqual(['a', 'b']);
  });

  it('computes mixed add/remove correctly', () => {
    const result = diffLinks(['a', 'b', 'c'], ['b', 'c', 'd']);
    expect(result.toAdd).toEqual(['d']);
    expect(result.toRemove).toEqual(['a']);
  });

  it('handles completely different arrays', () => {
    const result = diffLinks(['a', 'b'], ['c', 'd']);
    expect(result.toAdd).toEqual(['c', 'd']);
    expect(result.toRemove).toEqual(['a', 'b']);
  });

  it('handles undefined inputs gracefully', () => {
    const result = diffLinks(undefined, ['a']);
    expect(result.toAdd).toEqual(['a']);
    expect(result.toRemove).toEqual([]);
  });

  it('handles both undefined', () => {
    const result = diffLinks(undefined, undefined);
    expect(result.toAdd).toEqual([]);
    expect(result.toRemove).toEqual([]);
  });
});

// ─── diffTags ────────────────────────────────────────────────────

describe('diffTags', () => {
  it('returns empty when both arrays are identical', () => {
    const result = diffTags(['x', 'y'], ['x', 'y']);
    expect(result.toAdd).toEqual([]);
    expect(result.toRemove).toEqual([]);
  });

  it('returns all as toAdd when old is empty', () => {
    const result = diffTags([], ['x', 'y']);
    expect(result.toAdd).toEqual(['x', 'y']);
    expect(result.toRemove).toEqual([]);
  });

  it('returns all as toRemove when new is empty', () => {
    const result = diffTags(['x', 'y'], []);
    expect(result.toAdd).toEqual([]);
    expect(result.toRemove).toEqual(['x', 'y']);
  });

  it('computes mixed add/remove correctly', () => {
    const result = diffTags(['a', 'b', 'c'], ['b', 'd']);
    expect(result.toAdd).toEqual(['d']);
    expect(result.toRemove).toEqual(['a', 'c']);
  });

  it('handles single-element arrays', () => {
    const result = diffTags(['a'], ['b']);
    expect(result.toAdd).toEqual(['b']);
    expect(result.toRemove).toEqual(['a']);
  });
});
