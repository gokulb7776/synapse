import { useState, useEffect, useRef, useMemo } from 'react';
import './editor.css';

/**
 * Autocomplete dropdown for [[ wiki links.
 * Filters existing note titles by the query typed after [[.
 */
export default function WikiLinkAutocomplete({ query, notes, position, onSelect, onClose }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef(null);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return notes.slice(0, 10);
    return notes
      .filter(n => n.title?.toLowerCase().includes(q))
      .slice(0, 10);
  }, [query, notes]);

  // Reset selection on query change
  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex(prev => Math.min(prev + 1, filtered.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(prev => Math.max(prev - 1, 0));
      } else if (e.key === 'Enter' && filtered.length > 0) {
        e.preventDefault();
        onSelect(filtered[selectedIndex].title);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [filtered, selectedIndex, onSelect, onClose]);

  // Scroll selected item into view
  useEffect(() => {
    if (listRef.current) {
      const selected = listRef.current.children[selectedIndex];
      if (selected) selected.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  if (filtered.length === 0) {
    return (
      <div className="autocomplete-dropdown" style={{ top: position.top, left: position.left }}>
        <div className="autocomplete-empty">
          No matching notes. A stub will be created.
        </div>
      </div>
    );
  }

  return (
    <div className="autocomplete-dropdown" style={{ top: position.top, left: position.left }}>
      <ul ref={listRef} role="listbox" aria-label="Note suggestions">
        {filtered.map((note, i) => (
          <li
            key={note.id}
            role="option"
            aria-selected={i === selectedIndex}
            className={`autocomplete-item ${i === selectedIndex ? 'autocomplete-item--active' : ''} ${note.isStub ? 'autocomplete-item--stub' : ''}`}
            onClick={() => onSelect(note.title)}
            onMouseEnter={() => setSelectedIndex(i)}
          >
            <span className="autocomplete-title">{note.title}</span>
            {note.isStub && <span className="autocomplete-stub-badge">stub</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
