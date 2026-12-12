import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { searchApi, insightsApi } from '../../services/api.js';
import { subscribeSessionReset } from '../../services/sessionManager.js';
import { SafeSnippet } from '../../utils/sanitize.jsx';
import './palette.css';

/**
 * Command Palette (Ctrl/Cmd+K)
 * Quick commands: search notes, new note, toggle graph/editor, recompute insights.
 */
export default function CommandPalette({ isOpen, onClose }) {
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const inputRef = useRef(null);
  const listRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  const isOnGraph = location.pathname.startsWith('/app/graph');

  const prevFocusRef = useRef(null);

  useEffect(() => {
    return subscribeSessionReset(() => {
      setQuery('');
      setSearchResults([]);
      setFeedback(null);
      setSelectedIndex(0);
      if (isOpen) onClose();
    });
  }, [isOpen, onClose]);

  // Focus input when opened, restore focus to previous element when closed
  useEffect(() => {
    if (isOpen) {
      prevFocusRef.current = document.activeElement;
      setQuery('');
      setSearchResults([]);
      setFeedback(null);
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    } else if (prevFocusRef.current && typeof prevFocusRef.current.focus === 'function') {
      prevFocusRef.current.focus();
      prevFocusRef.current = null;
    }
  }, [isOpen]);

  // Built-in commands
  const baseCommands = [
    {
      id: 'cmd-search',
      title: 'Search notes',
      category: 'Navigation',
      hint: 'Type query...',
      icon: (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
      ),
      action: () => {
        inputRef.current?.focus();
      },
    },
    {
      id: 'cmd-new-note',
      title: 'New note',
      category: 'Actions',
      hint: 'Create new markdown note',
      icon: (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 5v14M5 12h14"/>
        </svg>
      ),
      action: () => {
        onClose();
        navigate('/app', { state: { createNew: true } });
      },
    },
    {
      id: 'cmd-toggle-view',
      title: isOnGraph ? 'Open markdown editor' : 'Open knowledge graph',
      category: 'Navigation',
      hint: isOnGraph ? 'Switch to /app' : 'Switch to /app/graph',
      icon: (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/>
          <line x1="8.5" y1="7.5" x2="15.5" y2="16.5"/>
        </svg>
      ),
      action: () => {
        onClose();
        navigate(isOnGraph ? '/app' : '/app/graph');
      },
    },
    {
      id: 'cmd-recompute-insights',
      title: 'Recompute insights',
      category: 'Actions',
      hint: 'PageRank & Louvain communities',
      icon: (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M18 20V10M12 20V4M6 20v-6"/>
        </svg>
      ),
      action: async () => {
        setFeedback({ type: 'loading', message: 'Recomputing graph insights...' });
        try {
          const res = await insightsApi.recompute();
          setFeedback({
            type: 'success',
            message: `Insights recomputed: ${res.topNotes?.length || 0} top notes, ${Object.keys(res.communitySizes || {}).length} communities.`,
          });
          setTimeout(() => {
            onClose();
          }, 1200);
        } catch (err) {
          const retry = err.details?.retryAfter || err.retryAfter;
          const msg = err.status === 429
            ? `Rate limited. Please wait ${retry || 10}s.`
            : (err.message || 'Failed to recompute');
          setFeedback({ type: 'error', message: msg });
        }
      },
    },
  ];

  // Filter commands by query
  const filteredCommands = query.trim()
    ? baseCommands.filter(c =>
        c.title.toLowerCase().includes(query.toLowerCase()) ||
        c.hint.toLowerCase().includes(query.toLowerCase())
      )
    : baseCommands;

  // Search notes with 200ms debounce
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const data = await searchApi.query(trimmed, 8);
        setSearchResults(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Palette search error:', err);
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [query]);

  // Combined selectable items list
  const allItems = [
    ...filteredCommands.map(c => ({ type: 'command', data: c })),
    ...searchResults.map(n => ({ type: 'note', data: n })),
  ];

  // Execute item
  const handleExecute = useCallback((item) => {
    if (!item) return;
    if (item.type === 'command') {
      item.data.action();
    } else if (item.type === 'note') {
      onClose();
      if (isOnGraph) {
        navigate(`/app/graph?center=${item.data.id}`);
      } else {
        navigate(`/app/note/${item.data.id}`);
      }
    }
  }, [onClose, isOnGraph, navigate]);

  // Keyboard navigation
  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }

    if (allItems.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev + 1) % allItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev - 1 + allItems.length) % allItems.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedIndex >= 0 && selectedIndex < allItems.length) {
        handleExecute(allItems[selectedIndex]);
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="palette-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="palette-modal" onClick={(e) => e.stopPropagation()}>
        <div className="palette-search-wrapper">
          <svg className="palette-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input
            ref={inputRef}
            type="text"
            className="palette-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a command or search notes..."
            aria-label="Command palette input"
          />
          <kbd className="palette-esc-badge" onClick={onClose}>esc</kbd>
        </div>

        {feedback && (
          <div className={`palette-feedback palette-feedback--${feedback.type}`} role="status">
            {feedback.message}
          </div>
        )}

        <div className="palette-results" ref={listRef}>
          {/* Commands section */}
          {filteredCommands.length > 0 && (
            <div className="palette-section">
              <span className="palette-section-title">Commands</span>
              <ul className="palette-list">
                {filteredCommands.map((cmd) => {
                  const globalIdx = allItems.findIndex(i => i.type === 'command' && i.data.id === cmd.id);
                  const isSelected = selectedIndex === globalIdx;
                  return (
                    <li
                      key={cmd.id}
                      className={`palette-item ${isSelected ? 'palette-item--selected' : ''}`}
                      onClick={() => handleExecute({ type: 'command', data: cmd })}
                      onMouseEnter={() => setSelectedIndex(globalIdx)}
                    >
                      <span className="palette-item-icon">{cmd.icon}</span>
                      <span className="palette-item-title">{cmd.title}</span>
                      <span className="palette-item-hint">{cmd.hint}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Note Search Results section */}
          {searching ? (
            <div className="palette-searching">Searching notes...</div>
          ) : searchResults.length > 0 ? (
            <div className="palette-section">
              <span className="palette-section-title">Matching Notes</span>
              <ul className="palette-list">
                {searchResults.map((note) => {
                  const globalIdx = allItems.findIndex(i => i.type === 'note' && i.data.id === note.id);
                  const isSelected = selectedIndex === globalIdx;
                  return (
                    <li
                      key={note.id}
                      className={`palette-item palette-note-item ${isSelected ? 'palette-item--selected' : ''}`}
                      onClick={() => handleExecute({ type: 'note', data: note })}
                      onMouseEnter={() => setSelectedIndex(globalIdx)}
                    >
                      <div className="palette-note-content">
                        <div className="palette-note-title">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                            <polyline points="14 2 14 8 20 8"/>
                          </svg>
                          <span>{note.title}</span>
                        </div>
                        {note.snippet && (
                          <SafeSnippet
                            className="palette-note-snippet"
                            html={note.snippet}
                          />
                        )}
                      </div>
                      <span className="palette-item-action-tag">Open</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : query.trim() && filteredCommands.length === 0 ? (
            <div className="palette-empty">No commands or notes found matching &ldquo;{query}&rdquo;</div>
          ) : null}
        </div>

        <div className="palette-footer">
          <span><kbd>↑</kbd> <kbd>↓</kbd> navigate</span>
          <span><kbd>↵</kbd> select</span>
          <span><kbd>esc</kbd> close</span>
        </div>
      </div>
    </div>
  );
}
