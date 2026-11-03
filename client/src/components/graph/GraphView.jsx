import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import cytoscape from 'cytoscape';
import fcose from 'cytoscape-fcose';
import { graphApi, tagsApi } from '../../services/api.js';
import { useGraphContext } from '../../context/GraphContext.jsx';
import { LoadingState, EmptyState, ErrorState } from '../common/States.jsx';
import './graph.css';

// Register fcose layout extension once
try {
  if (typeof cytoscape('core', 'fcose') === 'undefined') {
    cytoscape.use(fcose);
  }
} catch (e) {
  console.warn('fcose registration:', e.message);
}

const GRAPH_STYLES = [
  {
    selector: 'node',
    style: {
      'background-color': '#3a3a3a',
      'label': 'data(title)',
      'color': '#d8d8d8',
      'font-family': 'Inter, system-ui, -apple-system, sans-serif',
      'font-size': '11px',
      'font-weight': 400,
      'text-valign': 'bottom',
      'text-margin-y': 6,
      'text-wrap': 'ellipsis',
      'text-max-width': '120px',
      'width': 'data(size)',
      'height': 'data(size)',
      'border-width': 1.5,
      'border-color': 'rgba(255, 255, 255, 0.22)',
      'transition-property': 'background-color, border-color, opacity, border-width',
      'transition-duration': '0.15s',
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
    selector: 'node.highlighted',
    style: {
      'background-color': '#ffffff',
      'border-color': '#7b9fff',
      'border-width': 2.5,
      'color': '#ffffff',
      'font-weight': 600,
      'z-index': 999,
    },
  },
  {
    selector: 'node.dimmed',
    style: {
      'opacity': 0.12,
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
  const [showOrphans, setShowOrphans] = useState(true);
  const [nodeCap, setNodeCap] = useState(300);

  // Data state
  const [graphData, setGraphData] = useState({ nodes: [], edges: [], truncated: false });
  const [availableTags, setAvailableTags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { activeCypher, setActiveCypher } = useGraphContext();
  const [selectedNodeInfo, setSelectedNodeInfo] = useState(null);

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

  // Fetch graph data from backend
  const fetchGraph = useCallback(async () => {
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

      const res = await graphApi.get(params);
      setGraphData({
        nodes: res.nodes || [],
        edges: res.edges || [],
        truncated: Boolean(res.truncated),
      });

      if (res.cypher) {
        setActiveCypher(res.cypher);
      }

      // Collect available tags across notes
      const tagsSet = new Set();
      (res.nodes || []).forEach(n => {
        (n.tags || []).forEach(t => tagsSet.add(t));
      });
      setAvailableTags(Array.from(tagsSet).sort());
    } catch (err) {
      console.error('Failed to load graph data:', err);
      setError(err.message || 'Failed to fetch graph data');
    } finally {
      setLoading(false);
    }
  }, [tagFilter, centerNoteId, depth, showOrphans, nodeCap]);

  useEffect(() => {
    fetchGraph();
  }, [fetchGraph]);

  // Compute node size based on degree
  const elements = useMemo(() => {
    const nodes = (graphData.nodes || []).map(n => {
      const degree = n.degree || 0;
      const size = Math.max(18, Math.min(54, 18 + degree * 4.5));
      return {
        data: {
          id: n.id,
          title: n.title || 'Untitled',
          isStub: Boolean(n.isStub),
          degree,
          tags: n.tags || [],
          size,
        },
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

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      style: GRAPH_STYLES,
      boxSelectionEnabled: false,
      autoungrabify: false,
      wheelSensitivity: 0.25,
      minZoom: 0.15,
      maxZoom: 3.5,
    });

    cyRef.current = cy;

    // Run layout
    const layoutConfig = {
      name: 'fcose',
      quality: 'default',
      randomize: true,
      animate: false,
      fit: true,
      padding: 40,
      nodeRepulsion: 4500,
      idealEdgeLength: 60,
      edgeElasticity: 0.45,
      gravity: 0.25,
      tile: true,
    };

    try {
      cy.layout(layoutConfig).run();
    } catch (err) {
      console.warn('fcose fallback to cose:', err);
      cy.layout({ name: 'cose', animate: false, fit: true, padding: 40 }).run();
    }

    // Hover interactions: highlight node + neighbors and dim everything else
    cy.on('mouseover', 'node', (e) => {
      const node = e.target;
      const neighborhood = node.neighborhood().add(node);

      cy.elements().addClass('dimmed');
      neighborhood.removeClass('dimmed').addClass('highlighted');

      setSelectedNodeInfo({
        id: node.id(),
        title: node.data('title'),
        isStub: node.data('isStub'),
        degree: node.data('degree'),
        tags: node.data('tags') || [],
      });
    });

    cy.on('mouseout', 'node', () => {
      cy.elements().removeClass('dimmed').removeClass('highlighted');
      setSelectedNodeInfo(null);
    });

    // Click node opens note
    cy.on('tap', 'node', (e) => {
      const node = e.target;
      const noteId = node.id();
      if (onSelectNote) {
        onSelectNote(noteId);
      } else {
        navigate(`/app/note/${noteId}`);
      }
    });

    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [elements, loading, error, onSelectNote, navigate]);

  // Zoom / Fit handlers
  const handleZoomIn = () => {
    if (cyRef.current) cyRef.current.zoom(cyRef.current.zoom() * 1.3);
  };

  const handleZoomOut = () => {
    if (cyRef.current) cyRef.current.zoom(cyRef.current.zoom() * 0.77);
  };

  const handleFit = () => {
    if (cyRef.current) cyRef.current.fit(null, 40);
  };

  const handleLoadMore = () => {
    setNodeCap(prev => prev + 200);
  };

  const handleResetCenter = () => {
    setCenterNoteId(null);
  };

  const centerNodeTitle = useMemo(() => {
    if (!centerNoteId) return null;
    const found = graphData.nodes.find(n => n.id === centerNoteId);
    return found ? found.title : 'Selected Note';
  }, [centerNoteId, graphData.nodes]);

  return (
    <div className="graph-page">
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

      {/* Main Canvas Area */}
      <div className="graph-canvas-wrapper">
        {loading ? (
          <LoadingState message="Rendering knowledge graph..." />
        ) : error ? (
          <ErrorState message={error} onRetry={fetchGraph} />
        ) : graphData.nodes.length === 0 ? (
          <EmptyState
            title="Empty Knowledge Graph"
            message="No notes or matching connections found. Create notes with [[wiki links]] and #tags to watch your graph grow."
            action={
              <button className="btn btn-solid" onClick={() => navigate('/app')}>
                Go to Notes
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

        {/* Truncation notification & Load More */}
        {graphData.truncated && (
          <div className="graph-truncation-banner">
            <span>Graph capped at {nodeCap} nodes for performance.</span>
            <button className="btn btn-sm btn-outline" onClick={handleLoadMore}>
              Load more
            </button>
          </div>
        )}

        {/* Cypher Inspector Pill (Phase 3 Foundation) */}
        {activeCypher && (
          <div className="graph-cypher-badge" title={activeCypher}>
            <span className="graph-cypher-dot" />
            <span>Cypher: {graphData.nodes.length} nodes · {graphData.edges.length} edges</span>
          </div>
        )}
      </div>
    </div>
  );
}
