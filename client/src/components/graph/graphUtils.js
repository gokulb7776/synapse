/**
 * Pure Graph View helpers for insights merging, community palette mapping,
 * legend grouping, label decluttering, and deterministic layout seeding.
 */

// 8-color Okabe-Ito-inspired color-blind-safe palette with high contrast against #000000
export const COMMUNITY_PALETTE = [
  { bg: '#56B4E9', border: '#8FD0F5' }, // Sky Blue
  { bg: '#E69F00', border: '#F5BD47' }, // Amber Orange
  { bg: '#00D992', border: '#54F0BA' }, // Bright Mint Emerald
  { bg: '#F0E442', border: '#F7EF86' }, // Luminous Yellow
  { bg: '#CC79A7', border: '#E3A4C8' }, // Reddish Purple / Magenta
  { bg: '#FF7043', border: '#FFA080' }, // Coral Vermilion
  { bg: '#7B9FFF', border: '#A8C0FF' }, // Indigo Blue
  { bg: '#2EC4B6', border: '#75DFD5' }, // Turquoise Teal
];

export const NEUTRAL_ISOLATED_COLOR = { bg: '#7c8594', border: '#a3acb9' };
export const DEFAULT_NODE_COLOR = { bg: '#3a3a3a', border: 'rgba(255, 255, 255, 0.22)' };
export const STUB_NODE_COLOR = { bg: '#1f1f1f', border: 'rgba(255, 255, 255, 0.35)' };

/**
 * Merge insights metrics (nodeMetrics map or topNotes fallback) into graph nodes
 * so colors and sizes apply immediately even when /insights resolves after /graph.
 */
export function mergeInsightsIntoNodes(nodes = [], insightsData = null) {
  if (!insightsData) return nodes;
  const nodeMetrics = insightsData.nodeMetrics || {};
  const topMap = new Map();
  if (Array.isArray(insightsData.topNotes)) {
    for (const item of insightsData.topNotes) {
      if (item?.id) topMap.set(item.id, item);
    }
  }

  let changed = false;
  const merged = nodes.map((n) => {
    const metric = nodeMetrics[n.id];
    const top = topMap.get(n.id);
    if (!metric && !top) return n;

    const nextPageRank = metric?.pageRank ?? top?.score ?? n.pageRank;
    const nextCommunityId = metric?.communityId ?? n.communityId;
    if (nextPageRank === n.pageRank && nextCommunityId === n.communityId) {
      return n;
    }
    changed = true;
    return {
      ...n,
      pageRank: nextPageRank,
      communityId: nextCommunityId,
    };
  });

  return changed ? merged : nodes;
}

/**
 * Compute per-node size, fill color, and border color for Cytoscape.
 */
export function computeNodeVisuals(node, { insightsEnabled = false, singletonCommunityIds = null } = {}) {
  const degree = node.degree || 0;
  let size = Math.max(18, Math.min(54, 18 + degree * 4.5));
  let color = node.isStub ? STUB_NODE_COLOR.bg : DEFAULT_NODE_COLOR.bg;
  let borderColor = node.isStub ? STUB_NODE_COLOR.border : DEFAULT_NODE_COLOR.border;

  if (insightsEnabled) {
    if (node.pageRank !== null && node.pageRank !== undefined && node.pageRank > 0) {
      size = Math.max(20, Math.min(65, 20 + Math.sqrt(node.pageRank) * 110));
    }

    if (!node.isStub && node.communityId !== null && node.communityId !== undefined) {
      const commKey = String(node.communityId);
      if (singletonCommunityIds && singletonCommunityIds.has(commKey)) {
        color = NEUTRAL_ISOLATED_COLOR.bg;
        borderColor = NEUTRAL_ISOLATED_COLOR.border;
      } else {
        const idx = Math.abs(Number(node.communityId)) % COMMUNITY_PALETTE.length;
        const col = COMMUNITY_PALETTE[idx];
        color = col.bg;
        borderColor = col.border;
      }
    }
  }

  return { size, color, borderColor };
}

/**
 * Build grouped community legend entries:
 * - Multi-node communities (size >= 2) get their own colored chip
 * - All size-1 communities are grouped into one neutral { key: 'isolated', label: 'Isolated (N)' } entry
 */
export function buildCommunityLegend(communitySizes = {}) {
  const communities = [];
  const isolatedIds = [];
  let isolatedNodeTotal = 0;

  const entries = Object.entries(communitySizes || {}).sort((a, b) => Number(a[0]) - Number(b[0]));
  for (const [commId, size] of entries) {
    const count = Number(size) || 0;
    if (count <= 0) continue;
    if (count === 1) {
      isolatedIds.push(commId);
      isolatedNodeTotal += 1;
    } else {
      const idx = Math.abs(parseInt(commId, 10) || 0) % COMMUNITY_PALETTE.length;
      const col = COMMUNITY_PALETTE[idx];
      communities.push({
        key: commId,
        commId,
        label: `C${commId}: ${count}`,
        count,
        color: col,
        isIsolated: false,
      });
    }
  }

  if (isolatedNodeTotal > 0) {
    communities.push({
      key: '__isolated__',
      commId: '__isolated__',
      commIds: isolatedIds,
      label: `Isolated (${isolatedNodeTotal})`,
      count: isolatedNodeTotal,
      color: NEUTRAL_ISOLATED_COLOR,
      isIsolated: true,
    });
  }

  return {
    items: communities,
    singletonIds: new Set(isolatedIds),
  };
}

/**
 * Determine whether a graph node belongs to a selected legend chip key
 * ('__isolated__' for all size-1 communities, or a specific communityId string).
 */
export function matchesCommunityKey(node, selectedKey, singletonIds = new Set()) {
  if (!selectedKey || !node || node.isStub) return false;
  if (node.communityId === null || node.communityId === undefined) return false;
  const key = String(node.communityId);
  if (selectedKey === '__isolated__') {
    return singletonIds.has(key);
  }
  return key === String(selectedKey);
}

/**
 * Truncate long note titles to ~22 characters with an ellipsis for readable graph labels.
 */
export function truncateLabel(title, maxLen = 22) {
  const clean = String(title || 'Untitled').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Return a Set of the top ~25% node IDs ranked deterministically by PageRank (when insights are on)
 * or degree (otherwise).
 */
export function computeTopNodeIds(nodes = [], { ratio = 0.25, usePageRank = false } = {}) {
  if (!Array.isArray(nodes) || nodes.length === 0) return new Set();
  const limit = Math.max(1, Math.ceil(nodes.length * ratio));
  const sorted = [...nodes].sort((a, b) => {
    const scoreA = usePageRank && a.pageRank != null ? Number(a.pageRank) : Number(a.degree || 0);
    const scoreB = usePageRank && b.pageRank != null ? Number(b.pageRank) : Number(b.degree || 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    const titleCmp = String(a.title || '').localeCompare(String(b.title || ''));
    if (titleCmp !== 0) return titleCmp;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
  return new Set(sorted.slice(0, limit).map(n => n.id));
}

/**
 * Compute deterministic initial (x, y) coordinates via a phyllotaxis (golden-angle) spiral
 * so fcose with randomize:false produces identical positions across every load.
 */
export function computeDeterministicPositions(nodes = []) {
  const positions = new Map();
  const sorted = [...nodes].sort((a, b) => {
    const degDiff = Number(b.degree || 0) - Number(a.degree || 0);
    if (degDiff !== 0) return degDiff;
    const titleCmp = String(a.title || '').localeCompare(String(b.title || ''));
    if (titleCmp !== 0) return titleCmp;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const spread = 42;
  sorted.forEach((n, idx) => {
    const r = spread * Math.sqrt(idx + 1);
    const theta = idx * goldenAngle;
    positions.set(n.id, {
      x: Math.round(r * Math.cos(theta) * 100) / 100,
      y: Math.round(r * Math.sin(theta) * 100) / 100,
    });
  });
  return positions;
}
