import { useState, useEffect, useCallback } from 'react';
import { notesApi } from '../../services/api.js';
import './backlinks.css';

/**
 * Backlinks sidebar for NoteEditor.
 * Shows notes linking to the current note with context snippets and retryable errors.
 */
export default function BacklinksSidebar({ noteId, onNavigate }) {
  const [backlinks, setBacklinks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [isCollapsed, setIsCollapsed] = useState(false);

  const loadBacklinks = useCallback((signal) => {
    if (!noteId) {
      setBacklinks([]);
      setError(null);
      return Promise.resolve();
    }

    setLoading(true);
    setError(null);

    return notesApi.backlinks(noteId, { signal, maxRetries: 0 })
      .then(data => {
        if (!signal?.aborted) {
          setBacklinks(Array.isArray(data) ? data : (data?.backlinks || []));
        }
      })
      .catch(err => {
        if (!signal?.aborted && !err.isSessionAbort && !err.isCanceled) {
          console.error('Failed to load backlinks:', err);
          setError(err.message || 'Failed to load backlinks');
        }
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false);
      });
  }, [noteId]);

  useEffect(() => {
    const controller = new AbortController();
    loadBacklinks(controller.signal);
    return () => controller.abort();
  }, [loadBacklinks]);

  useEffect(() => {
    const onRecovered = () => {
      if (error) loadBacklinks();
    };
    window.addEventListener('api:recovered', onRecovered);
    return () => window.removeEventListener('api:recovered', onRecovered);
  }, [error, loadBacklinks]);

  return (
    <aside className={`backlinks-sidebar ${isCollapsed ? 'backlinks-sidebar--collapsed' : ''}`} aria-label="Note backlinks">
      <button
        type="button"
        className="backlinks-header"
        onClick={() => setIsCollapsed(prev => !prev)}
        aria-expanded={!isCollapsed}
        style={{ width: '100%', textAlign: 'left' }}
      >
        <div className="backlinks-title-row">
          <svg
            className={`backlinks-chevron ${isCollapsed ? 'backlinks-chevron--collapsed' : ''}`}
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <polyline points="6 9 12 15 18 9"/>
          </svg>
          <span className="backlinks-title">Backlinks</span>
          <span className="backlinks-count">{backlinks.length}</span>
        </div>
      </button>

      {!isCollapsed && (
        <div className="backlinks-content">
          {loading ? (
            <div className="backlinks-status">Loading backlinks...</div>
          ) : error ? (
            <div className="backlinks-status backlinks-status--error" role="alert">
              <span>{error}</span>
              <button type="button" className="btn btn-sm btn-outline" onClick={() => loadBacklinks()} style={{ marginLeft: 8 }}>
                Retry
              </button>
            </div>
          ) : backlinks.length === 0 ? (
            <div className="backlinks-empty">
              No notes link here yet. Link to this note using <code>[[Title]]</code> in another note.
            </div>
          ) : (
            <div className="backlinks-list">
              {backlinks.map(link => (
                <div
                  key={link.id}
                  className="backlink-card"
                  onClick={() => onNavigate && onNavigate(link.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onNavigate && onNavigate(link.id);
                    }
                  }}
                >
                  <div className="backlink-card-header">
                    <span className="backlink-card-title" dir="auto">{link.title || 'Untitled'}</span>
                    {link.isStub && <span className="stub-indicator">stub</span>}
                  </div>
                  {link.snippet && (
                    <div className="backlink-card-snippet" dir="auto">
                      {link.snippet}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
