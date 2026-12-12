import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { searchApi } from '../../services/api.js';
import { subscribeSessionReset } from '../../services/sessionManager.js';
import { SafeSnippet } from '../../utils/sanitize.jsx';
import './search.css';

/**
 * SearchBar with 250ms debounce, results dropdown, keyboard navigation,
 * highlighted snippets, and jump-to-node support.
 */
export default function SearchBar({ onSelectNote, placeholder = 'Search notes... (Ctrl+K)' }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [retryCount, setRetryCount] = useState(0);

  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  // 250ms Debounced search effect
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      setError(null);
      setIsOpen(false);
      setSelectedIndex(-1);
      return;
    }

    setLoading(true);
    setError(null);
    setIsOpen(true);

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await searchApi.query(trimmed, 20, { signal: controller.signal });
        if (!controller.signal.aborted) {
          setResults(Array.isArray(data) ? data : []);
          setSelectedIndex(-1);
        }
      } catch (err) {
        if (!err.isCanceled && !err.isSessionAbort && !controller.signal.aborted) {
          console.error('Search failed:', err);
          setError(err.message || 'Search failed');
          setResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, retryCount]);

  // Clear search state on session reset / sign-out / UID change
  useEffect(() => {
    return subscribeSessionReset(() => {
      setQuery('');
      setResults([]);
      setError(null);
      setIsOpen(false);
      setSelectedIndex(-1);
    });
  }, []);

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Jump to node or open note
  const handleSelectResult = useCallback((item, mode = 'default') => {
    setIsOpen(false);
    setQuery('');
    setSelectedIndex(-1);

    if (onSelectNote) {
      onSelectNote(item.id);
      return;
    }

    const isOnGraph = location.pathname.startsWith('/app/graph');

    if (mode === 'graph' || (mode === 'default' && isOnGraph)) {
      navigate(`/app/graph?center=${item.id}`);
    } else {
      navigate(`/app/note/${item.id}`);
    }
  }, [onSelectNote, location.pathname, navigate]);

  // Keyboard navigation
  const handleKeyDown = (e) => {
    if (!isOpen || results.length === 0) {
      if (e.key === 'Escape') {
        setIsOpen(false);
        inputRef.current?.blur();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedIndex >= 0 && selectedIndex < results.length) {
        handleSelectResult(results[selectedIndex]);
      } else if (results.length > 0) {
        handleSelectResult(results[0]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      inputRef.current?.blur();
    }
  };

  return (
    <div className="search-bar-container" ref={containerRef}>
      <div className="search-input-wrapper">
        <svg className="search-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="11" cy="11" r="8"/>
          <line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <input
          ref={inputRef}
          type="text"
          className="search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => {
            if (query.trim().length > 0) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label="Search notes"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          role="combobox"
        />
        {query && (
          <button
            className="search-clear-btn"
            onClick={() => {
              setQuery('');
              setResults([]);
              setIsOpen(false);
              inputRef.current?.focus();
            }}
            aria-label="Clear search query"
          >
            ×
          </button>
        )}
      </div>

      {isOpen && (
        <div className="search-dropdown" role="listbox">
          {loading ? (
            <div className="search-dropdown-status" role="status">
              <span className="search-spinner" />
              <span>Searching notes...</span>
            </div>
          ) : error ? (
            <div className="search-dropdown-status search-dropdown-error" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="btn-secondary"
                style={{ marginLeft: 8, padding: '2px 8px', fontSize: '0.75rem' }}
                onClick={() => setRetryCount(c => c + 1)}
              >
                Retry
              </button>
            </div>
          ) : results.length === 0 ? (
            <div className="search-dropdown-status search-dropdown-empty" role="status">
              <span>No notes found matching &ldquo;{query}&rdquo;</span>
            </div>
          ) : (
            <ul className="search-results-list">
              {results.map((item, idx) => (
                <li
                  key={item.id}
                  id={`search-result-${item.id}`}
                  className={`search-result-item ${selectedIndex === idx ? 'search-result-item--selected' : ''}`}
                  role="option"
                  aria-selected={selectedIndex === idx}
                  onMouseEnter={() => setSelectedIndex(idx)}
                >
                  <div
                    className="search-result-main"
                    onClick={() => handleSelectResult(item)}
                  >
                    <div className="search-result-title">{item.title}</div>
                    {item.snippet && (
                      <SafeSnippet
                        className="search-result-snippet"
                        html={item.snippet}
                      />
                    )}
                  </div>
                  <div className="search-result-actions">
                    <button
                      className="search-jump-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectResult(item, 'graph');
                      }}
                      title="Center on graph"
                      aria-label={`Center ${item.title} on graph`}
                    >
                      Graph
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
