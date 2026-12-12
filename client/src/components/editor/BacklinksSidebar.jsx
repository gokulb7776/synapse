import { useState, useEffect } from 'react';
import { notesApi } from '../../services/api.js';
import './backlinks.css';

/**
 * Backlinks sidebar for NoteEditor.
 * Shows notes linking to the current note with context snippets.
 */
export default function BacklinksSidebar({ noteId, onNavigate }) {
  const [backlinks, setBacklinks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [isCollapsed, setIsCollapsed] = useState(false);

  useEffect(() => {
    if (!noteId) {
      setBacklinks([]);
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    notesApi.backlinks(noteId)
      .then(data => {
        if (isMounted) {
          setBacklinks(Array.isArray(data) ? data : (data?.backlinks || []));
        }
      })
      .catch(err => {
        if (isMounted && !err.isSessionAbort) {
          console.error('Failed to load backlinks:', err);
          setError('Failed to load backlinks');
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [noteId]);

  return (
    <aside className={`backlinks-sidebar ${isCollapsed ? 'backlinks-sidebar--collapsed' : ''}`}>
      <div className="backlinks-header" onClick={() => setIsCollapsed(prev => !prev)}>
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
          >
            <polyline points="6 9 12 15 18 9"/>
          </svg>
          <span className="backlinks-title">Backlinks</span>
          <span className="backlinks-count">{backlinks.length}</span>
        </div>
      </div>

      {!isCollapsed && (
        <div className="backlinks-content">
          {loading ? (
            <div className="backlinks-status">Loading backlinks...</div>
          ) : error ? (
            <div className="backlinks-status backlinks-status--error">{error}</div>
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
