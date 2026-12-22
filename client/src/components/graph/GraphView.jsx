import { BRAND } from '../../brand.js';
import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import cytoscape from 'cytoscape';
import fcose from 'cytoscape-fcose';
import { graphApi, tagsApi, pathApi, insightsApi } from '../../services/api.js';
import { subscribeSessionReset } from '../../services/sessionManager.js';
import { useGraphContext } from '../../context/GraphContext.jsx';
import NoteCombobox from './NoteCombobox.jsx';
import { LoadingState, EmptyState, ErrorState } from '../common/States.jsx';
import {
  COMMUNITY_PALETTE,
  mergeInsightsIntoNodes,
  computeNodeVisuals,
  buildCommunityLegend,
  matchesCommunityKey,
  truncateLabel,
  computeTopNodeIds,
  computeDeterministicPositions,
} from './graphUtils.js';

const ZOOM_SHOW_ALL_LABELS = 1.15;
import './graph.css';

export { COMMUNITY_PALETTE };

// Register fcose layout extension once
try {
  if (typeof cytoscape('core', 'fcose') === 'undefined') {
    cytoscape.use(fcose);
  }
} catch (e) {
  console.warn('fcose registration:', e.message);
}

// Community palette imported and re-exported from graphUtils.js

const GRAPH_STYLES = [
  {
    selector: 'node',
    style: {
      'background-color': '#3a3a3a',
      'label': '',
      'color': '#e4e4e4',
      'font-family': 'Inter, system-ui, -apple-system, sans-serif',
      'font-size': '11px',
      'font-weight': 500,
      'min-zoomed-font-size': 8,
      'text-valign': 'bottom',
      'text-margin-y': 6,
      'text-background-color': '#050505',
      'text-background-opacity': 0.84,
      'text-background-padding': '3px',
      'text-background-shape': 'roundrectangle',
      'text-border-width': 0.5,
      'text-border-color': 'rgba(255, 255, 255, 0.1)',
      'width': 'data(size)',
      'height': 'data(size)',
      'border-width': 1.5,
      'border-color': 'rgba(255, 255, 255, 0.22)',
      'transition-property': 'background-color, border-color, opacity, border-width',
      'transition-duration': '0.15s',
    },
  },
  {
    selector: 'node[?isTopNode], node:selected, node.show-label, node.highlighted, node.path-node, node.community-selected',
    style: {
      'label': 'data(labelText)',
    },
  },
  {
    selector: 'node[color]',
    style: {
      'background-color': 'data(color)',
      'border-color': 'data(borderColor)',
    },
  },
  {
    selector: 'node[?isStub]',
    style: {
      'background-color': '#1f1f1f',
      'border-style': 'dashed',
      'border-color': 'rgba(255, 255, 255, 0.35)',
      'border-width': 1.5,
      'font-style': 'italic',
      'color': '#9a9a9a',
    },
  },
  {
    selector: 'node.dimmed',
    style: {
      'opacity': 0.12,
      'label': '',
    },
  },
  {
    selector: 'node.highlighted',
    style: {
      'background-color': '#ffffff',
      'border-color': '#7b9fff',
      'border-width': 2.5,
      'color': '#ffffff',
      'font-weight': 600,
      'label': 'data(labelText)',
      'z-index': 999,
    },
  },
  {
    selector: 'edge',
    style: {
      'width': 1.5,
      'line-color': 'rgba(255, 255, 255, 0.18)',
      'target-arrow-color': 'rgba(255, 255, 255, 0.25)',
      'target-arrow-shape': 'triangle',
      'curve-style': 'bezier',
      'arrow-scale': 0.8,
      'transition-property': 'line-color, target-arrow-color, opacity, width',
      'transition-duration': '0.15s',
    },
  },
  {
    selector: 'edge.highlighted',
    style: {
      'line-color': '#7b9fff',
      'target-arrow-color': '#7b9fff',
      'width': 2.5,
      'opacity': 1,
      'z-index': 998,
    },
  },
  {
    selector: 'node.community-selected',
    style: {
      'border-color': '#ffffff',
      'border-width': 2.5,
      'z-index': 998,
    },
  },
  {
    selector: 'node.path-node',
    style: {
      'background-color': '#7b9fff',
      'border-color': '#ffffff',
      'border-width': 3,
      'color': '#ffffff',
      'font-weight': 600,
      'z-index': 1000,
    },
  },
  {
    selector: 'edge.path-edge',
    style: {
      'line-color': '#7b9fff',
      'target-arrow-color': '#7b9fff',
      'width': 3.5,
      'opacity': 1,
      'z-index': 999,
    },
  },
  {
    selector: 'edge.dimmed',
    style: {
      'opacity': 0.06,
    },
  },
];

/**
 * Interactive Cytoscape Graph View.
 */
export default function GraphView({ initialCenter = null, onSelectNote = null }) {
  const containerRef = useRef(null);
  const cyRef = useRef(null);
  const navigate = useNavigate();

  // Filters & Controls state
  const [tagFilter, setTagFilter] = useState('');
  const [centerNoteId, setCenterNoteId] = useState(initialCenter);
  const [depth, setDepth] = useState(2);

  useEffect(() => {
    if (initialCenter) {
      setCenterNoteId(initialCenter);
    }
  }, [initialCenter]);
  const [showOrphans, setShowOrphans] = useState(true);
  const [nodeCap, setNodeCap] = useState(300);
  const graphAbortRef = useRef(null);
  const graphSeqRef = useRef(0);

  // Data state
  const [graphData, setGraphData] = useState({ nodes: [], edges: [], truncated: false });
  const [availableTags, setAvailableTags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { activeCypher, setActiveCypher } = useGraphContext();
  const [selectedNodeInfo, setSelectedNodeInfo] = useState(null);

  // Path Mode state
  const [pathMode, setPathMode] = useState(false);
  const [pathFrom, setPathFrom] = useState('');
  const [pathTo, setPathTo] = useState('');
  const [pathResult, setPathResult] = useState(null);
  const [pathLoading, setPathLoading] = useState(false);
  const [pathError, setPathError] = useState(null);

  const pathModeRef = useRef(pathMode);
  pathModeRef.current = pathMode;
  const pathFromRef = useRef(pathFrom);
  pathFromRef.current = pathFrom;
  const pathToRef = useRef(pathTo);
  pathToRef.current = pathTo;
  const pathResultRef = useRef(pathResult);
  pathResultRef.current = pathResult;

  // Insights state
  const [insightsEnabled, setInsightsEnabled] = useState(false);
  const [insightsData, setInsightsData] = useState({ topNotes: [], communitySizes: {}, computedAt: null });
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [recomputing, setRecomputing] = useState(false);
  const [rateLimitCountdown, setRateLimitCountdown] = useState(0);
  const [insightsPanelOpen, setInsightsPanelOpen] = useState(() => (
    typeof window !== 'undefined' ? window.innerWidth > 768 : true
  ));
  const [selectedCommunityKey, setSelectedCommunityKey] = useState(null);

  const hasRightPanel = (insightsEnabled && insightsPanelOpen) || Boolean(pathResult);

  const { items: communityLegendItems, singletonIds } = useMemo(
    () => buildCommunityLegend(insightsData.communitySizes),
    [insightsData.communitySizes]
  );

  const graphDataRef = useRef(graphData);
  graphDataRef.current = graphData;
  const insightsEnabledRef = useRef(insightsEnabled);
  insightsEnabledRef.current = insightsEnabled;
  const insightsDataRef = useRef(insightsData);
  insightsDataRef.current = insightsData;
  const singletonIdsRef = useRef(singletonIds);
  singletonIdsRef.current = singletonIds;
  const selectedCommunityKeyRef = useRef(selectedCommunityKey);
  selectedCommunityKeyRef.current = selectedCommunityKey;

  const applyCommunityFilter = useCallback((cy, activeKey, isolatedSet) => {
    if (!cy || cy.destroyed() || pathResultRef.current) return;
    cy.elements().removeClass('dimmed highlighted community-selected');
    if (!activeKey) return;

    const matched = cy.nodes().filter(n =>
      matchesCommunityKey(
        { isStub: Boolean(n.data('isStub')), communityId: n.data('communityId') },
        activeKey,
        isolatedSet
      )
    );
    cy.elements().addClass('dimmed');
    matched.removeClass('dimmed').addClass('community-selected');
    matched.connectedEdges().forEach(edge => {
      if (matched.contains(edge.source()) && matched.contains(edge.target())) {
        edge.removeClass('dimmed').addClass('highlighted');
      }
    });
  }, []);

  // Query Inspector state
  const [cypherInspectorOpen, setCypherInspectorOpen] = useState(false);
  const [copiedCypher, setCopiedCypher] = useState(false);

  const handleCopyCypher = useCallback(() => {
    if (!activeCypher) return;

    function fallbackCopy() {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = activeCypher;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch (err) {
        console.warn('Fallback copy error:', err);
      }
      setCopiedCypher(true);
      setTimeout(() => setCopiedCypher(false), 2000);
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(activeCypher).then(() => {
        setCopiedCypher(true);
        setTimeout(() => setCopiedCypher(false), 2000);
      }).catch(() => {
        fallbackCopy();
      });
    } else {
      fallbackCopy();
    }
  }, [activeCypher]);

  // Rate limit countdown timer
  useEffect(() => {
    if (rateLimitCountdown <= 0) return;
    const interval = setInterval(() => {
      setRateLimitCountdown(prev => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [rateLimitCountdown]);

  // Fetch tags from GET /tags to populate tag dropdown with counts
  const fetchTags = useCallback(async () => {
    try {
      const tags = await tagsApi.list();
      setAvailableTags(Array.isArray(tags) ? tags : []);
    } catch (err) {
      console.error('Failed to load tags:', err);
    }
  }, []);

  useEffect(() => {
    fetchTags();
  }, [fetchTags]);

  // Fetch graph data from backend (canceling any stale in-flight filter request)
  const fetchGraph = useCallback(async () => {
    if (graphAbortRef.current) {
      graphAbortRef.current.abort();
    }
    const controller = new AbortController();
    graphAbortRef.current = controller;
    const mySeq = ++graphSeqRef.current;

    setLoading(true);
    setError(null);
    try {
      const params = {
        tag: tagFilter || undefined,
        orphans: showOrphans,
        limit: nodeCap,
      };
      if (centerNoteId) {
        params.center = centerNoteId;
        params.depth = depth;
      }

      const res = await graphApi.get(params, { signal: controller.signal });
      if (mySeq !== graphSeqRef.current) return;

      const mergedNodes = mergeInsightsIntoNodes(res.nodes || [], insightsDataRef.current);
      setGraphData({
        nodes: mergedNodes,
        edges: res.edges || [],
        truncated: Boolean(res.truncated),
      });

      if (res.cypher) {
        setActiveCypher(res.cypher);
      }
    } catch (err) {
      if (mySeq !== graphSeqRef.current) return;
      if (!err.isSessionAbort && !err.isCanceled) {
        console.error('Failed to load graph data:', err);
        setError(err.message || 'Failed to fetch graph data');
      }
    } finally {
      if (mySeq === graphSeqRef.current) {
        setLoading(false);
      }
    }
  }, [tagFilter, centerNoteId, depth, showOrphans, nodeCap, setActiveCypher]);

  useEffect(() => {
    fetchGraph();
    return () => {
      if (graphAbortRef.current) {
        graphAbortRef.current.abort();
        graphAbortRef.current = null;
      }
    };
  }, [fetchGraph]);

  // Clear all cached graph, insights, path, and selection state on sign-out / UID change
  useEffect(() => {
    return subscribeSessionReset(() => {
      if (graphAbortRef.current) {
        graphAbortRef.current.abort();
        graphAbortRef.current = null;
      }
      graphSeqRef.current += 1;
      setGraphData({ nodes: [], edges: [], truncated: false });
      setAvailableTags([]);
      setSelectedNodeInfo(null);
      setPathResult(null);
      setPathError(null);
      setInsightsData({ topNotes: [], communitySizes: {}, computedAt: null });
      setInsightsEnabled(false);
      setSelectedCommunityKey(null);
      setActiveCypher('');
      if (cyRef.current) {
        try {
          cyRef.current.elements().remove();
        } catch {}
      }
    });
  }, [setActiveCypher]);

  const [insightsError, setInsightsError] = useState(null);

  // Auto-retry graph/tags load when API recovers from cold start or offline state
  useEffect(() => {
    const handleRecovered = () => {
      if (error) {
        fetchGraph();
      }
      if (availableTags.length === 0) {
        fetchTags();
      }
    };
    window.addEventListener('api:recovered', handleRecovered);
    return () => window.removeEventListener('api:recovered', handleRecovered);
  }, [error, fetchGraph, availableTags.length, fetchTags]);

  // Fetch insights from backend and sync node metrics into active graph
  const fetchInsights = useCallback(async () => {
    setInsightsLoading(true);
    setInsightsError(null);
    try {
      const data = await insightsApi.get();
      const safeData = data || { topNotes: [], communitySizes: {}, computedAt: null };
      setInsightsData(safeData);

      const currentNodes = graphDataRef.current?.nodes || [];
      const mergedNodes = mergeInsightsIntoNodes(currentNodes, safeData);
      if (mergedNodes !== currentNodes) {
        setGraphData(prev => ({
          ...prev,
          nodes: mergeInsightsIntoNodes(prev.nodes, safeData),
        }));
      }

      // Fallback refetch if server returned no nodeMetrics map or any non-stub node still lacks communityId
      const missingCommunities = mergedNodes.some(
        n => !n.isStub && (n.communityId === null || n.communityId === undefined)
      );
      if (safeData.computedAt && missingCommunities) {
        await fetchGraph();
      }
    } catch (err) {
      if (!err.isCanceled && !err.isSessionAbort) {
        console.error('Failed to load insights:', err);
        setInsightsError(err.message || 'Failed to load insights');
      }
    } finally {
      setInsightsLoading(false);
    }
  }, [fetchGraph]);

  const handleToggleInsights = useCallback(async () => {
    setInsightsEnabled(prev => {
      const next = !prev;
      if (!next) {
        setSelectedCommunityKey(null);
      } else {
        if (typeof window !== 'undefined' && window.innerWidth <= 768) {
          setInsightsPanelOpen(false);
        }
        if (!insightsData.computedAt || !insightsData.nodeMetrics) {
          fetchInsights();
        }
      }
      return next;
    });
  }, [insightsData.computedAt, insightsData.nodeMetrics, fetchInsights]);

  const handleRecompute = useCallback(async () => {
    if (recomputing || rateLimitCountdown > 0) return;
    setRecomputing(true);
    try {
      const result = await insightsApi.recompute();
      setInsightsData(result);
      setRateLimitCountdown(10);
      setGraphData(prev => ({
        ...prev,
        nodes: mergeInsightsIntoNodes(prev.nodes, result),
      }));
      await fetchGraph();
    } catch (err) {
      console.error('Recompute failed:', err);
      if (err.status === 429) {
        const retry = err.details?.retryAfter || err.retryAfter || 10;
        setRateLimitCountdown(retry);
      }
    } finally {
      setRecomputing(false);
    }
  }, [recomputing, rateLimitCountdown, fetchGraph]);

  // Structural elements only change when graphData changes (layout preserves across Insights toggles)
  const elements = useMemo(() => {
    const enabledNow = insightsEnabledRef.current;
    const isolatedNow = singletonIdsRef.current;
    const topIds = computeTopNodeIds(graphData.nodes, {
      ratio: 0.25,
      usePageRank: enabledNow,
    });
    const positions = computeDeterministicPositions(graphData.nodes);
    const nodes = (graphData.nodes || []).map(n => {
      const visuals = computeNodeVisuals(n, {
        insightsEnabled: enabledNow,
        singletonCommunityIds: isolatedNow,
      });
      const title = n.title || 'Untitled';
      return {
        data: {
          id: n.id,
          title,
          labelText: truncateLabel(title, 22),
          isTopNode: topIds.has(n.id),
          isStub: Boolean(n.isStub),
          degree: n.degree || 0,
          tags: n.tags || [],
          size: visuals.size,
          color: visuals.color,
          borderColor: visuals.borderColor,
          pageRank: n.pageRank,
          communityId: n.communityId,
        },
        position: positions.get(n.id) || { x: 0, y: 0 },
      };
    });

    const edges = (graphData.edges || []).map(e => ({
      data: {
        id: e.id || `${e.source}->${e.target}`,
        source: e.source,
        target: e.target,
      },
    }));

    return [...nodes, ...edges];
  }, [graphData]);

  const handleFindPath = useCallback(async (overrideFrom, overrideTo) => {
    const fromId = overrideFrom !== undefined ? overrideFrom : pathFrom;
    const toId = overrideTo !== undefined ? overrideTo : pathTo;
    if (!fromId || !toId) return;

    setPathLoading(true);
    setPathError(null);
    try {
      const res = await pathApi.find(fromId, toId);
      setPathResult(res);

      if (cyRef.current) {
        const cy = cyRef.current;
        cy.elements().removeClass('highlighted path-node path-edge dimmed');

        if (res.found && res.nodes && res.nodes.length > 0) {
          cy.elements().addClass('dimmed');
          let pathNodes = cy.collection();
          res.nodes.forEach(n => {
            const el = cy.getElementById(n.id);
            if (el.length > 0) pathNodes = pathNodes.union(el);
          });
          pathNodes.removeClass('dimmed').addClass('highlighted path-node');

          if (res.edges && res.edges.length > 0) {
            res.edges.forEach(e => {
              const edgeSel = `edge[source = "${e.source}"][target = "${e.target}"], edge[source = "${e.target}"][target = "${e.source}"]`;
              cy.$(edgeSel).removeClass('dimmed').addClass('highlighted path-edge');
            });
          }

          if (pathNodes.length > 0) {
            requestAnimationFrame(() => {
              if (cyRef.current && !cyRef.current.destroyed()) {
                cyRef.current.resize();
                cyRef.current.fit(pathNodes, 70);
              }
            });
          }
        }
      }
    } catch (err) {
      console.error('Failed to find path:', err);
      setPathError(err.message || 'Failed to find path');
      setPathResult({ found: false });
    } finally {
      setPathLoading(false);
    }
  }, [pathFrom, pathTo]);

  const handleClearPath = useCallback(() => {
    setPathFrom('');
    setPathTo('');
    setPathResult(null);
    setPathError(null);
    if (cyRef.current) {
      cyRef.current.elements().removeClass('highlighted path-node path-edge dimmed');
    }
  }, []);

  const handleJumpToNode = useCallback((nodeId) => {
    if (cyRef.current) {
      const cy = cyRef.current;
      const el = cy.getElementById(nodeId);
      if (el.length > 0) {
        cy.animate({
          center: { eles: el },
          zoom: Math.max(cy.zoom(), 1.4),
          duration: 350,
        });
      }
    }
  }, []);

  // Initialize and update Cytoscape instance
  useEffect(() => {
    if (!containerRef.current || loading || error) return;

    if (elements.length === 0) {
      if (cyRef.current) {
        cyRef.current.destroy();
        cyRef.current = null;
      }
      return;
    }

    const containerEl = containerRef.current;
    const cy = cytoscape({
      container: containerEl,
      elements,
      style: GRAPH_STYLES,
      boxSelectionEnabled: false,
      autoungrabify: false,
      minZoom: 0.15,
      maxZoom: 3.5,
    });

    cyRef.current = cy;
    containerEl._cy = cy;

    // Run deterministic, compact fcose layout so disconnected nodes pack cleanly beside main cluster
    const layoutConfig = {
      name: 'fcose',
      quality: 'proof',
      randomize: false,
      animate: false,
      fit: true,
      padding: 40,
      nodeRepulsion: () => 7500,
      idealEdgeLength: () => 95,
      edgeElasticity: () => 0.45,
      nodeSeparation: 85,
      gravity: 0.35,
      gravityRange: 2.2,
      gravityCompound: 1.0,
      gravityRangeCompound: 1.5,
      numIter: 2500,
      tile: true,
      tilingPaddingVertical: 14,
      tilingPaddingHorizontal: 14,
      packComponents: true,
    };

    try {
      cy.layout(layoutConfig).run();
    } catch (err) {
      console.warn('fcose fallback to cose:', err);
      cy.layout({ name: 'cose', randomize: false, animate: false, fit: true, padding: 40 }).run();
    }

    let showAllLabels = cy.zoom() >= ZOOM_SHOW_ALL_LABELS;
    if (showAllLabels) {
      cy.nodes().addClass('show-label');
    }
    cy.on('zoom', () => {
      const shouldShowAll = cy.zoom() >= ZOOM_SHOW_ALL_LABELS;
      if (shouldShowAll !== showAllLabels) {
        showAllLabels = shouldShowAll;
        cy.nodes().toggleClass('show-label', shouldShowAll);
      }
    });

    if (cy.nodes().length === 1) {
      cy.zoom(1.2);
      cy.center();
    }

    const handleResize = () => {
      if (cyRef.current && !cyRef.current.destroyed()) {
        cyRef.current.resize();
        cyRef.current.fit(null, 40);
      }
    };
    window.addEventListener('resize', handleResize);
    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (cyRef.current && !cyRef.current.destroyed()) {
          cyRef.current.resize();
        }
      });
      resizeObserver.observe(containerEl);
    }

    // Hover interactions: highlight node + neighbors and dim everything else (only when path result is not active)
    cy.on('mouseover', 'node', (e) => {
      const node = e.target;
      if (!pathResultRef.current) {
        const neighborhood = node.neighborhood().add(node);
        cy.elements().addClass('dimmed');
        neighborhood.removeClass('dimmed').addClass('highlighted');
      }

      setSelectedNodeInfo({
        id: node.id(),
        title: node.data('title'),
        isStub: node.data('isStub'),
        degree: node.data('degree'),
        tags: node.data('tags') || [],
      });
    });

    cy.on('mouseout', 'node', () => {
      if (!pathResultRef.current) {
        applyCommunityFilter(cy, selectedCommunityKeyRef.current, singletonIdsRef.current);
      }
      setSelectedNodeInfo(null);
    });

    // Click node opens note or selects for path in pathMode
    cy.on('tap', 'node', (e) => {
      const node = e.target;
      const noteId = node.id();

      if (pathModeRef.current) {
        if (!pathFromRef.current) {
          setPathFrom(noteId);
        } else if (!pathToRef.current) {
          setPathTo(noteId);
          handleFindPath(pathFromRef.current, noteId);
        } else {
          setPathFrom(noteId);
          setPathTo('');
          setPathResult(null);
          if (cyRef.current) {
            cyRef.current.elements().removeClass('highlighted path-node path-edge dimmed');
            cy.getElementById(noteId).addClass('highlighted path-node');
          }
        }
        return;
      }

      if (onSelectNote) {
        onSelectNote(noteId);
      } else {
        navigate(`/app/note/${noteId}`);
      }
    });

    return () => {
      window.removeEventListener('resize', handleResize);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      cy.removeAllListeners();
      cy.destroy();
      cyRef.current = null;
      if (containerEl) {
        delete containerEl._cy;
      }
    };
  }, [elements, loading, error, onSelectNote, navigate]);

  // Re-evaluate node colors and sizes dynamically when insights state or data updates
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || cy.destroyed()) return;

    const topIds = computeTopNodeIds(graphData.nodes, {
      ratio: 0.25,
      usePageRank: insightsEnabled,
    });
    const nodeById = new Map((graphData.nodes || []).map(n => [n.id, n]));
    cy.batch(() => {
      cy.nodes().forEach(cyNode => {
        const src = nodeById.get(cyNode.id());
        if (!src) return;
        const visuals = computeNodeVisuals(src, {
          insightsEnabled,
          singletonCommunityIds: singletonIds,
        });
        cyNode.data({
          size: visuals.size,
          color: visuals.color,
          borderColor: visuals.borderColor,
          isTopNode: topIds.has(src.id),
          pageRank: src.pageRank,
          communityId: src.communityId,
        });
      });
    });
    applyCommunityFilter(cy, insightsEnabled ? selectedCommunityKey : null, singletonIds);
    cy.style().update();
  }, [insightsEnabled, graphData, insightsData, singletonIds, selectedCommunityKey, applyCommunityFilter]);

  // Re-fit visible graph area cleanly whenever panel visibility changes or window resizes
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || cy.destroyed()) return;

    const rafId = requestAnimationFrame(() => {
      if (!cyRef.current || cyRef.current.destroyed()) return;
      cyRef.current.resize();
      if (pathResultRef.current?.found && pathResultRef.current?.nodes?.length > 0) {
        let pNodes = cyRef.current.collection();
        pathResultRef.current.nodes.forEach(n => {
          const el = cyRef.current.getElementById(n.id);
          if (el.length > 0) pNodes = pNodes.union(el);
        });
        if (pNodes.length > 0) {
          cyRef.current.fit(pNodes, 70);
          return;
        }
      }
      cyRef.current.fit(null, 40);
    });
    return () => cancelAnimationFrame(rafId);
  }, [hasRightPanel, insightsEnabled, insightsPanelOpen, pathResult]);

  // Zoom / Fit handlers
  const handleZoomIn = () => {
    if (cyRef.current) cyRef.current.zoom(cyRef.current.zoom() * 1.3);
  };

  const handleZoomOut = () => {
    if (cyRef.current) cyRef.current.zoom(cyRef.current.zoom() * 0.77);
  };

  const handleFit = () => {
    if (cyRef.current && !cyRef.current.destroyed()) {
      cyRef.current.resize();
      cyRef.current.fit(null, 40);
    }
  };

  const handleLoadMore = () => {
    setNodeCap(prev => Math.min(500, prev + 200));
  };

  const handleResetCenter = () => {
    setCenterNoteId(null);
  };

  const centerNodeTitle = useMemo(() => {
    if (!centerNoteId) return null;
    const found = graphData.nodes.find(n => n.id === centerNoteId);
    return found ? found.title : 'Selected Note';
  }, [centerNoteId, graphData.nodes]);

  const pathFromTitle = useMemo(() => {
    return graphData.nodes.find(n => n.id === pathFrom)?.title || 'Source Note';
  }, [graphData.nodes, pathFrom]);

  const pathToTitle = useMemo(() => {
    return graphData.nodes.find(n => n.id === pathTo)?.title || 'Target Note';
  }, [graphData.nodes, pathTo]);

  return (
    <div className="graph-page">
      <h1 className="sr-only">Knowledge graph</h1>
      {/* Top Filter and Controls Toolbar */}
      <div className="graph-toolbar">
        <div className="graph-toolbar-group">
          {/* Tag Filter */}
          <div className="graph-control">
            <label htmlFor="graph-tag-select" className="graph-control-label">Tag</label>
            <select
              id="graph-tag-select"
              className="graph-select"
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
            >
              <option value="">All tags</option>
              {availableTags.map(t => {
                const name = typeof t === 'string' ? t : t.name;
                const count = typeof t === 'object' && t.count !== undefined ? ` (${t.count})` : '';
                return (
                  <option key={name} value={name}>#{name}{count}</option>
                );
              })}
            </select>
          </div>

          {/* Orphans Toggle */}
          <label className="graph-checkbox-label" title="Toggle isolated notes without connections">
            <input
              type="checkbox"
              className="graph-checkbox"
              checked={showOrphans}
              onChange={(e) => setShowOrphans(e.target.checked)}
            />
            <span>Show orphans</span>
          </label>
        </div>

        {/* Center / Depth controls */}
        {centerNoteId && (
          <div className="graph-toolbar-group graph-center-group">
            <span className="graph-center-badge">
              Center: <strong>{centerNodeTitle}</strong>
              <button
                className="graph-center-clear"
                onClick={handleResetCenter}
                aria-label="Reset graph center"
                title="View entire graph"
              >
                ×
              </button>
            </span>

            <div className="graph-control graph-depth-control">
              <label htmlFor="graph-depth-slider" className="graph-control-label">
                Depth: {depth} {depth === 1 ? 'hop' : 'hops'}
              </label>
              <input
                id="graph-depth-slider"
                type="range"
                min="1"
                max="5"
                value={depth}
                onChange={(e) => setDepth(parseInt(e.target.value, 10))}
                className="graph-slider"
              />
            </div>
          </div>
        )}

        {/* Zoom & View Controls */}
        <div className="graph-toolbar-group graph-view-controls">
          <button
            className={`graph-btn ${insightsEnabled ? 'graph-btn--active' : ''}`}
            onClick={handleToggleInsights}
            title={insightsEnabled ? 'Turn off graph insights' : 'Color by community & size by PageRank'}
            aria-pressed={insightsEnabled}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '5px' }}>
              <path d="M18 20V10"/>
              <path d="M12 20V4"/>
              <path d="M6 20v-6"/>
            </svg>
            Insights
          </button>
          <button
            className={`graph-btn ${pathMode ? 'graph-btn--active' : ''}`}
            onClick={() => {
              setPathMode(prev => {
                if (prev) handleClearPath();
                return !prev;
              });
            }}
            title={pathMode ? 'Exit path mode' : 'Find shortest path between two notes'}
            aria-pressed={pathMode}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '5px' }}>
              <circle cx="6" cy="19" r="3"/>
              <path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/>
              <polyline points="18 2 21 5 18 8"/>
            </svg>
            Path
          </button>
          <button
            className={`graph-btn ${cypherInspectorOpen ? 'graph-btn--active' : ''}`}
            onClick={() => setCypherInspectorOpen(prev => !prev)}
            title="Inspect active Cypher query"
            aria-pressed={cypherInspectorOpen}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '5px' }}>
              <polyline points="16 18 22 12 16 6"/>
              <polyline points="8 6 2 12 8 18"/>
            </svg>
            Cypher
          </button>
          <button className="graph-btn" onClick={handleZoomIn} title="Zoom in" aria-label="Zoom in">
            +
          </button>
          <button className="graph-btn" onClick={handleZoomOut} title="Zoom out" aria-label="Zoom out">
            −
          </button>
          <button className="graph-btn" onClick={handleFit} title="Fit to screen">
            Fit
          </button>
        </div>
      </div>

      {/* Path Mode Bar */}
      {pathMode && (
        <div className="graph-path-bar" role="region" aria-label="Path finder controls">
          <div className="graph-path-inputs">
            <NoteCombobox
              id="path-from-select"
              label="From:"
              value={pathFrom}
              onChange={(val) => {
                setPathFrom(val);
                if (val && pathTo) handleFindPath(val, pathTo);
              }}
              notes={graphData.nodes}
              placeholder="Search source note..."
            />

            <button
              className="graph-btn graph-btn-swap"
              onClick={() => {
                const nextFrom = pathTo;
                const nextTo = pathFrom;
                setPathFrom(nextFrom);
                setPathTo(nextTo);
                if (nextFrom && nextTo) handleFindPath(nextFrom, nextTo);
              }}
              title="Swap From and To"
              aria-label="Swap source and target notes"
              disabled={!pathFrom && !pathTo}
            >
              ⇄
            </button>

            <NoteCombobox
              id="path-to-select"
              label="To:"
              value={pathTo}
              onChange={(val) => {
                setPathTo(val);
                if (pathFrom && val) handleFindPath(pathFrom, val);
              }}
              notes={graphData.nodes}
              placeholder="Search target note..."
            />

            <button
              className="btn btn-sm btn-solid"
              onClick={() => handleFindPath()}
              disabled={!pathFrom || !pathTo || pathLoading}
            >
              {pathLoading ? 'Finding...' : 'Find Path'}
            </button>

            {(pathFrom || pathTo || pathResult) && (
              <button
                className="btn btn-sm btn-outline"
                onClick={handleClearPath}
                title="Clear path selection"
              >
                Clear
              </button>
            )}

            <button
              className="graph-btn-close-path"
              onClick={() => {
                setPathMode(false);
                handleClearPath();
              }}
              title="Close Path Mode"
              aria-label="Close Path Mode"
            >
              ×
            </button>
          </div>
          <div className="graph-path-hint">
            Tip: Click any note on the graph to set source or target
          </div>
        </div>
      )}

      {/* Main Canvas Area */}
      <div className={`graph-canvas-wrapper ${hasRightPanel ? 'graph-canvas-wrapper--panel-open' : ''}`}>
        {loading ? (
          <LoadingState message={BRAND.app.loadingGraph} />
        ) : error ? (
          <ErrorState message={error} onRetry={fetchGraph} />
        ) : graphData.nodes.length === 0 ? (
          <EmptyState
            title={BRAND.app.emptyGraphTitle}
            message={BRAND.app.emptyGraphMessage}
            action={
              <button className="btn btn-solid" onClick={() => navigate('/app')}>
                {BRAND.app.goToNotesButton}
              </button>
            }
          />
        ) : (
          <div ref={containerRef} className="cytoscape-container" />
        )}

        {/* Node Hover Tooltip / Detail overlay */}
        {selectedNodeInfo && (
          <div className="graph-node-tooltip">
            <div className="graph-node-tooltip-title">
              {selectedNodeInfo.title}
              {selectedNodeInfo.isStub && <span className="stub-indicator">stub</span>}
            </div>
            <div className="graph-node-tooltip-meta">
              <span>Degree: {selectedNodeInfo.degree}</span>
              {selectedNodeInfo.tags.length > 0 && (
                <span>Tags: {selectedNodeInfo.tags.map(t => `#${t}`).join(' ')}</span>
              )}
            </div>
            <div className="graph-node-tooltip-hint">Click to open note</div>
          </div>
        )}

        {/* Path Hop List Panel */}
        {pathResult && pathResult.found && (
          <div className="graph-path-panel" role="region" aria-label="Path hop list">
            <div className="graph-path-header">
              <div className="graph-path-title-group">
                <span className="graph-path-badge">
                  {pathResult.nodes.length - 1} {pathResult.nodes.length - 1 === 1 ? 'hop' : 'hops'}
                </span>
                <h4>Shortest Path</h4>
              </div>
              <button
                className="graph-panel-close"
                onClick={() => setPathResult(null)}
                aria-label="Close path panel"
              >
                ×
              </button>
            </div>

            <ol className="graph-path-hops">
              {pathResult.nodes.map((node, idx) => (
                <li key={node.id} className="graph-path-hop-item">
                  <button
                    className="graph-path-hop-btn"
                    onClick={() => handleJumpToNode(node.id)}
                    title={`Center on ${node.title}`}
                  >
                    <span className="graph-path-hop-badge">
                      {idx === 0 ? 'Start' : idx === pathResult.nodes.length - 1 ? 'End' : `${idx}`}
                    </span>
                    <span className="graph-path-hop-name">{node.title}</span>
                    {node.isStub && <span className="stub-indicator">stub</span>}
                  </button>
                  {idx < pathResult.nodes.length - 1 && (
                    <div className="graph-path-hop-arrow" aria-hidden="true">↓</div>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Clear No-Path State */}
        {pathResult && !pathResult.found && (
          <div className="graph-path-panel graph-path-empty" role="status">
            <div className="graph-path-empty-icon">✕</div>
            <h4>No Path Found</h4>
            <p>
              No connection exists between <strong>{pathFromTitle}</strong> and <strong>{pathToTitle}</strong> within 10 hops.
            </p>
            <button className="btn btn-sm btn-outline" onClick={handleClearPath}>
              Reset Selection
            </button>
          </div>
        )}

        {/* Insights Top Notes Panel */}
        {insightsEnabled && (
          <div className={`graph-insights-panel ${insightsPanelOpen ? '' : 'collapsed'}`} role="region" aria-label="Knowledge Graph Insights">
            <div className="graph-insights-header">
              <div className="graph-insights-title">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 20V10"/>
                  <path d="M12 20V4"/>
                  <path d="M6 20v-6"/>
                </svg>
                <span>Insights</span>
              </div>
              <div className="graph-insights-actions">
                <button
                  className="btn btn-sm btn-outline graph-btn-recompute"
                  onClick={handleRecompute}
                  disabled={recomputing || rateLimitCountdown > 0}
                  title={rateLimitCountdown > 0 ? `Rate limited for ${rateLimitCountdown}s` : 'Recompute PageRank & Communities'}
                >
                  {recomputing ? 'Recomputing...' : rateLimitCountdown > 0 ? `Wait ${rateLimitCountdown}s` : 'Recompute'}
                </button>
                <button
                  className="graph-panel-close"
                  onClick={() => setInsightsPanelOpen(prev => !prev)}
                  title={insightsPanelOpen ? 'Collapse panel' : 'Expand panel'}
                  aria-label={insightsPanelOpen ? 'Collapse insights panel' : 'Expand insights panel'}
                >
                  {insightsPanelOpen ? '−' : '+'}
                </button>
              </div>
            </div>

            {insightsPanelOpen && (
              <div className="graph-insights-body">
                {/* Last computed label */}
                <div className="graph-insights-meta">
                  <span>Last computed:</span>
                  <strong>
                    {insightsData.computedAt
                      ? new Date(insightsData.computedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                      : 'Not computed'}
                  </strong>
                </div>

                {/* Communities legend */}
                {communityLegendItems.length > 0 && (
                  <div className="graph-insights-section">
                    <span className="graph-insights-section-label">
                      Communities ({Object.keys(insightsData.communitySizes || {}).length})
                    </span>
                    <div className="graph-community-chips">
                      {communityLegendItems.map((item) => {
                        const isSelected = selectedCommunityKey === item.key;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            className={`graph-community-chip ${item.isIsolated ? 'graph-community-chip--isolated' : ''} ${isSelected ? 'graph-community-chip--active' : ''}`}
                            style={{ borderColor: isSelected ? '#ffffff' : item.color.border }}
                            onClick={() => setSelectedCommunityKey(prev => (prev === item.key ? null : item.key))}
                            aria-pressed={isSelected}
                            title={item.isIsolated ? 'Highlight all single-note communities' : `Highlight nodes in community ${item.commId}`}
                          >
                            <span className="graph-community-dot" style={{ backgroundColor: item.color.bg }} />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Top notes list */}
                <div className="graph-insights-section">
                  <span className="graph-insights-section-label">Top Notes (by PageRank)</span>
                  {insightsLoading ? (
                    <div className="graph-insights-loading">Loading insights...</div>
                  ) : insightsError ? (
                    <div className="graph-insights-error" role="alert">
                      <span>{insightsError}</span>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ marginTop: 6, padding: '3px 8px', fontSize: '0.75rem' }}
                        onClick={fetchInsights}
                      >
                        Retry
                      </button>
                    </div>
                  ) : (insightsData.topNotes || []).length === 0 ? (
                    <div className="graph-insights-empty">No notes computed yet. Click Recompute.</div>
                  ) : (
                    <ol className="graph-top-notes-list">
                      {insightsData.topNotes.map((n, idx) => (
                        <li key={n.id} className="graph-top-note-item">
                          <button
                            className="graph-top-note-btn"
                            onClick={() => handleJumpToNode(n.id)}
                            title={`Focus on ${n.title}`}
                          >
                            <span className="graph-top-note-rank">#{idx + 1}</span>
                            <span className="graph-top-note-title">{n.title}</span>
                            <span className="graph-top-note-score">{Number(n.score).toFixed(4)}</span>
                          </button>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Truncation notification & Load More */}
        {graphData.truncated && (
          <div className="graph-truncation-banner">
            <span>
              {nodeCap < 500
                ? `Graph capped at ${nodeCap} nodes for performance.`
                : 'Showing top 500 nodes (maximum view cap). Filter by tag or center on a note to narrow.'}
            </span>
            {nodeCap < 500 && (
              <button className="btn btn-sm btn-outline" onClick={handleLoadMore}>
                Load more
              </button>
            )}
          </div>
        )}

        {/* Cypher Inspector Pill */}
        {activeCypher && !cypherInspectorOpen && (
          <button
            className="graph-cypher-badge"
            onClick={() => setCypherInspectorOpen(true)}
            title="Click to view full Cypher query"
            aria-label={`Cypher: ${graphData.nodes.length} nodes · ${graphData.edges.length} edges, open query inspector`}
          >
            <span className="graph-cypher-dot" />
            <span>Cypher: {graphData.nodes.length} nodes · {graphData.edges.length} edges</span>
          </button>
        )}

        {/* Query Inspector Panel */}
        {cypherInspectorOpen && (
          <div className="graph-query-inspector" role="region" aria-label="Cypher Query Inspector">
            <div className="graph-inspector-header">
              <div className="graph-inspector-title-group">
                <span className="graph-inspector-badge">Cypher</span>
                <h4>Query Inspector</h4>
              </div>
              <div className="graph-inspector-actions">
                <button
                  className="btn btn-sm btn-outline graph-inspector-copy-btn"
                  onClick={handleCopyCypher}
                  title="Copy Cypher to clipboard"
                >
                  {copiedCypher ? (
                    <>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <polyline points="20 6 9 17 4 12"/>
                      </svg>
                      Copied!
                    </>
                  ) : (
                    <>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                      </svg>
                      Copy Cypher
                    </>
                  )}
                </button>
                <button
                  className="graph-panel-close"
                  onClick={() => setCypherInspectorOpen(false)}
                  title="Close Query Inspector"
                  aria-label="Close Query Inspector"
                >
                  ×
                </button>
              </div>
            </div>

            <div className="graph-inspector-code-wrapper">
              <pre className="graph-inspector-code">
                {activeCypher
                  .replace(/\s+/g, ' ')
                  .replace(/\b(MATCH|OPTIONAL MATCH|WITH|WHERE|RETURN|ORDER BY|LIMIT|SKIP|UNWIND)\b/g, '\n$1')
                  .trim()}
              </pre>
            </div>

            <div className="graph-inspector-footer">
              <span>View Data: {graphData.nodes.length} nodes · {graphData.edges.length} edges</span>
              <span>Scoped through (:User)-[:OWNS]-&gt;(:Note)</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
