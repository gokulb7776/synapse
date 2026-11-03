/**
 * Link and tag diff service for Knowledge Graph Explorer.
 * Pure functions for computing set differences between old and new links/tags.
 */

/**
 * Compute the diff between old and new link arrays.
 * Links are compared case-insensitively (already normalized by parser).
 * @param {string[]} oldLinks
 * @param {string[]} newLinks
 * @returns {{ toAdd: string[], toRemove: string[] }}
 */
export function diffLinks(oldLinks = [], newLinks = []) {
  const oldSet = new Set(oldLinks);
  const newSet = new Set(newLinks);

  const toAdd = newLinks.filter(link => !oldSet.has(link));
  const toRemove = oldLinks.filter(link => !newSet.has(link));

  return { toAdd, toRemove };
}

/**
 * Compute the diff between old and new tag arrays.
 * Tags are compared as-is (already normalized to lowercase by parser).
 * @param {string[]} oldTags
 * @param {string[]} newTags
 * @returns {{ toAdd: string[], toRemove: string[] }}
 */
export function diffTags(oldTags = [], newTags = []) {
  const oldSet = new Set(oldTags);
  const newSet = new Set(newTags);

  const toAdd = newTags.filter(tag => !oldSet.has(tag));
  const toRemove = oldTags.filter(tag => !newSet.has(tag));

  return { toAdd, toRemove };
}
