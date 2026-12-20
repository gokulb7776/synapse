import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMMUNITY_PALETTE,
  NEUTRAL_ISOLATED_COLOR,
  DEFAULT_NODE_COLOR,
  STUB_NODE_COLOR,
  mergeInsightsIntoNodes,
  computeNodeVisuals,
  buildCommunityLegend,
  matchesCommunityKey,
  truncateLabel,
  computeTopNodeIds,
  computeDeterministicPositions,
} from '../src/components/graph/graphUtils.js';

test('mergeInsightsIntoNodes merges communityId and pageRank when insights arrive after /graph', () => {
  const initialNodes = [
    { id: 'n1', title: 'Alpha', isStub: false, degree: 3, pageRank: null, communityId: null },
    { id: 'n2', title: 'Beta', isStub: false, degree: 2, pageRank: null, communityId: null },
    { id: 'n3', title: 'Stub', isStub: true, degree: 1, pageRank: null, communityId: null },
  ];

  const insights = {
    computedAt: '2026-12-20T00:00:00.000Z',
    communitySizes: { '0': 1, '1': 1 },
    topNotes: [{ id: 'n1', title: 'Alpha', score: 0.45 }],
    nodeMetrics: {
      n1: { pageRank: 0.45, communityId: 0 },
      n2: { pageRank: 0.25, communityId: 1 },
    },
  };

  const merged = mergeInsightsIntoNodes(initialNodes, insights);
  assert.equal(merged[0].communityId, 0);
  assert.equal(merged[0].pageRank, 0.45);
  assert.equal(merged[1].communityId, 1);
  assert.equal(merged[1].pageRank, 0.25);
  assert.equal(merged[2].communityId, null);
});

test('computeNodeVisuals switches cleanly on toggle off/on and assigns distinct community colors', () => {
  const nodes = [
    { id: 'a', isStub: false, degree: 4, pageRank: 0.05, communityId: 0 },
    { id: 'b', isStub: false, degree: 3, pageRank: 0.04, communityId: 1 },
    { id: 'c', isStub: false, degree: 2, pageRank: 0.03, communityId: 2 },
    { id: 's', isStub: true, degree: 1, pageRank: null, communityId: null },
  ];

  const offColors = nodes.map((n) => computeNodeVisuals(n, { insightsEnabled: false }).color);
  assert.deepEqual(offColors, [
    DEFAULT_NODE_COLOR.bg,
    DEFAULT_NODE_COLOR.bg,
    DEFAULT_NODE_COLOR.bg,
    STUB_NODE_COLOR.bg,
  ]);

  const onColors = nodes.map((n) => computeNodeVisuals(n, { insightsEnabled: true }).color);
  assert.equal(onColors[0], COMMUNITY_PALETTE[0].bg);
  assert.equal(onColors[1], COMMUNITY_PALETTE[1].bg);
  assert.equal(onColors[2], COMMUNITY_PALETTE[2].bg);
  assert.equal(onColors[3], STUB_NODE_COLOR.bg);
  assert.equal(new Set(onColors.slice(0, 3)).size, 3);
});

test('mergeInsightsIntoNodes preserves colors after Recompute or filter/Load more node replacement', () => {
  const recomputed = {
    computedAt: '2026-12-20T01:00:00.000Z',
    nodeMetrics: {
      a: { pageRank: 0.09, communityId: 2 },
      b: { pageRank: 0.06, communityId: 4 },
    },
  };

  // Simulated filtered/expanded /graph result lacking metrics momentarily or updating after recompute
  const reloadedNodes = [
    { id: 'a', isStub: false, degree: 2, pageRank: null, communityId: null },
    { id: 'b', isStub: false, degree: 1, pageRank: null, communityId: null },
  ];

  const merged = mergeInsightsIntoNodes(reloadedNodes, recomputed);
  const visA = computeNodeVisuals(merged[0], { insightsEnabled: true });
  const visB = computeNodeVisuals(merged[1], { insightsEnabled: true });
  assert.equal(visA.color, COMMUNITY_PALETTE[2].bg);
  assert.equal(visB.color, COMMUNITY_PALETTE[4].bg);
});

test('buildCommunityLegend groups all size-1 communities into Isolated (N) with neutral color', () => {
  const { items, singletonIds } = buildCommunityLegend({
    '0': 25,
    '1': 18,
    '2': 1,
    '3': 1,
    '4': 1,
    '5': 1,
    '6': 1,
  });

  assert.equal(items.length, 3);
  assert.equal(items[0].label, 'C0: 25');
  assert.equal(items[1].label, 'C1: 18');
  assert.equal(items[2].label, 'Isolated (5)');
  assert.equal(items[2].isIsolated, true);
  assert.equal(items[2].color.bg, NEUTRAL_ISOLATED_COLOR.bg);
  assert.deepEqual([...singletonIds], ['2', '3', '4', '5', '6']);

  const isoVis = computeNodeVisuals(
    { id: 'iso', isStub: false, degree: 0, pageRank: 0.005, communityId: 2 },
    { insightsEnabled: true, singletonCommunityIds: singletonIds }
  );
  assert.equal(isoVis.color, NEUTRAL_ISOLATED_COLOR.bg);
});

test('matchesCommunityKey highlights matching community or isolated group and excludes stubs', () => {
  const singletonIds = new Set(['5', '6', '7']);
  const c0 = { id: '1', isStub: false, communityId: 0 };
  const iso = { id: '2', isStub: false, communityId: 6 };
  const stub = { id: '3', isStub: true, communityId: null };

  assert.equal(matchesCommunityKey(c0, '0', singletonIds), true);
  assert.equal(matchesCommunityKey(c0, '1', singletonIds), false);
  assert.equal(matchesCommunityKey(iso, '__isolated__', singletonIds), true);
  assert.equal(matchesCommunityKey(c0, '__isolated__', singletonIds), false);
  assert.equal(matchesCommunityKey(stub, '0', singletonIds), false);
  assert.equal(matchesCommunityKey(stub, '__isolated__', singletonIds), false);
});

test('truncateLabel truncates titles cleanly at 22 characters with ellipsis', () => {
  assert.equal(truncateLabel('Short Title'), 'Short Title');
  assert.equal(truncateLabel('Exactly 22 Characters!'), 'Exactly 22 Characters!');
  const long = truncateLabel('Transformer Architecture Overview');
  assert.ok(long.length <= 22);
  assert.ok(long.endsWith('…'));
});

test('computeTopNodeIds selects top ~25% by degree or PageRank deterministically', () => {
  const nodes = Array.from({ length: 12 }, (_, i) => ({
    id: `n${i}`,
    title: `Note ${i}`,
    degree: i,
    pageRank: (11 - i) * 0.01,
  }));

  const topByDegree = computeTopNodeIds(nodes, { ratio: 0.25, usePageRank: false });
  assert.equal(topByDegree.size, 3);
  assert.deepEqual([...topByDegree].sort(), ['n10', 'n11', 'n9']);

  const topByPr = computeTopNodeIds(nodes, { ratio: 0.25, usePageRank: true });
  assert.equal(topByPr.size, 3);
  assert.deepEqual([...topByPr].sort(), ['n0', 'n1', 'n2']);
});

test('computeDeterministicPositions returns identical positions across calls', () => {
  const nodes = [
    { id: 'b', title: 'Beta', degree: 2 },
    { id: 'a', title: 'Alpha', degree: 5 },
    { id: 'c', title: 'Gamma', degree: 1 },
  ];
  const p1 = computeDeterministicPositions(nodes);
  const p2 = computeDeterministicPositions([...nodes].reverse());
  assert.deepEqual(p1.get('a'), p2.get('a'));
  assert.deepEqual(p1.get('b'), p2.get('b'));
  assert.deepEqual(p1.get('c'), p2.get('c'));
});
