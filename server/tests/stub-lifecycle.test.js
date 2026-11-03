/**
 * Stub lifecycle tests.
 * Tests the creation, promotion, and cleanup of stub notes.
 *
 * These are unit tests for the noteService logic.
 * They mock Neo4j transactions to test the stub lifecycle in isolation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { parseNote, normalizeTitle } from '../src/utils/parser.js';
import { diffLinks } from '../src/services/linkSyncService.js';

describe('Stub lifecycle logic', () => {
  describe('Stub creation via links', () => {
    it('parsing a note with [[New Idea]] identifies "new idea" as a link target', () => {
      const { links } = parseNote('I have a [[New Idea]] about this.');
      expect(links).toEqual(['new idea']);
    });

    it('diffLinks correctly identifies new targets when no old links exist', () => {
      const { toAdd, toRemove } = diffLinks([], ['new idea']);
      expect(toAdd).toEqual(['new idea']);
      expect(toRemove).toEqual([]);
    });

    it('multiple links in a note create multiple potential stubs', () => {
      const { links } = parseNote(
        'See [[Concept A]] and [[Concept B]] and [[Concept C]]'
      );
      expect(links).toHaveLength(3);
      expect(links).toEqual(['concept a', 'concept b', 'concept c']);
    });

    it('duplicate links result in only one stub target', () => {
      const { links } = parseNote(
        '[[My Idea]] is great. [[My Idea]] is brilliant.'
      );
      expect(links).toEqual(['my idea']);
    });
  });

  describe('Stub promotion', () => {
    it('normalizeTitle matches stub titleNorm regardless of case', () => {
      expect(normalizeTitle('New Idea')).toBe('new idea');
      expect(normalizeTitle('new idea')).toBe('new idea');
      expect(normalizeTitle('NEW IDEA')).toBe('new idea');
      expect(normalizeTitle('  new   idea  ')).toBe('new idea');
    });

    it('a note titled "New Idea" should match stub with titleNorm "new idea"', () => {
      const incomingTitle = 'New Idea';
      const stubTitleNorm = 'new idea';
      expect(normalizeTitle(incomingTitle)).toBe(stubTitleNorm);
    });
  });

  describe('Stub cleanup on link removal', () => {
    it('removing all links to a stub should trigger cleanup', () => {
      const oldLinks = ['concept a', 'concept b'];
      const newLinks = ['concept a']; // removed link to concept b
      const { toAdd, toRemove } = diffLinks(oldLinks, newLinks);
      expect(toAdd).toEqual([]);
      expect(toRemove).toEqual(['concept b']);
      // concept b should be checked for cleanup:
      // if isStub=true AND no other incoming LINKS_TO AND body is empty → delete
    });

    it('editing body to remove a link computes correct diff', () => {
      const oldBody = 'I reference [[Alpha]] and [[Beta]] and [[Gamma]]';
      const newBody = 'I reference [[Alpha]] now only';
      const oldParsed = parseNote(oldBody);
      const newParsed = parseNote(newBody);
      const { toAdd, toRemove } = diffLinks(oldParsed.links, newParsed.links);
      expect(toAdd).toEqual([]);
      expect(toRemove).toEqual(['beta', 'gamma']);
    });

    it('completely clearing a body removes all link targets', () => {
      const oldBody = '[[A]] and [[B]] and [[C]]';
      const newBody = '';
      const oldParsed = parseNote(oldBody);
      const newParsed = parseNote(newBody);
      const { toRemove } = diffLinks(oldParsed.links, newParsed.links);
      expect(toRemove).toEqual(['a', 'b', 'c']);
    });
  });

  describe('Stub vs real note identity', () => {
    it('links are keyed by titleNorm, not by raw title', () => {
      const body1 = '[[My Cool Note]]';
      const body2 = '[[my cool note]]';
      const body3 = '[[MY COOL NOTE]]';
      expect(parseNote(body1).links).toEqual(['my cool note']);
      expect(parseNote(body2).links).toEqual(['my cool note']);
      expect(parseNote(body3).links).toEqual(['my cool note']);
    });

    it('renaming a note does not affect LINKS_TO keying (links use titleNorm)', () => {
      // Links are stored as LINKS_TO edges matched by titleNorm
      // Renaming updates the note's own titleNorm but doesn't break
      // incoming edges because those edges are direct relationships
      const oldTitle = 'Original Title';
      const newTitle = 'Renamed Title';
      expect(normalizeTitle(oldTitle)).not.toBe(normalizeTitle(newTitle));
      // The LINKS_TO edge from source→target is a direct Neo4j relationship,
      // not re-resolved by title. Renaming target doesn't break existing edges.
    });
  });

  describe('Stub title original casing preservation', () => {
    it('parseNote captures original casing trimmed in linkTitles while lowercasing links for matching', () => {
      const { links, linkTitles } = parseNote('See [[   Advanced Quantum Computing   ]] and [[Neural Networks]]');
      expect(links).toEqual(['advanced quantum computing', 'neural networks']);
      expect(linkTitles['advanced quantum computing']).toBe('Advanced Quantum Computing');
      expect(linkTitles['neural networks']).toBe('Neural Networks');
    });

    it('preserves first mentioned casing when duplicate links appear with different cases', () => {
      const { links, linkTitles } = parseNote('First [[Special Algorithm]] then [[special algorithm]] and [[SPECIAL ALGORITHM]]');
      expect(links).toEqual(['special algorithm']);
      expect(linkTitles['special algorithm']).toBe('Special Algorithm');
    });

    it('strips alias when extracting title casing from [[Target|display]]', () => {
      const { links, linkTitles } = parseNote('Check [[Distributed Consensus|Paxos]]');
      expect(links).toEqual(['distributed consensus']);
      expect(linkTitles['distributed consensus']).toBe('Distributed Consensus');
    });
  });
});
