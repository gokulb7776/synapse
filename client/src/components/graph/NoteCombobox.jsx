import { useState, useEffect, useRef, useMemo, useCallback } from 'react';

/**
 * Searchable, keyboard-accessible Combobox for selecting notes in Path Mode.
 * Type to filter notes in real time, navigate with ArrowUp/Down/Enter/Escape,
 * and seamlessly updates when a node is clicked on the Cytoscape graph.
 */
export default function NoteCombobox({
  id,
  label,
  value,
  onChange,
  notes = [],
  placeholder = 'Search note...',
  disabled = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  // Synchronize input text with external value (e.g. from graph node clicks)
  useEffect(() => {
    if (value) {
      const selected = notes.find(n => n.id === value);
      if (selected) {
        setQuery(selected.title);
      }
    } else {
      setQuery('');
    }
  }, [value, notes]);

  // Filter notes based on user input
  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return notes.slice(0, 100);
    return notes
      .filter(n => n.title.toLowerCase().includes(q))
      .slice(0, 100);
  }, [notes, query]);

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
        // Reset query text to current selected title if dropdown closed without choosing
        const selected = notes.find(n => n.id === value);
        setQuery(selected ? selected.title : '');
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [value, notes]);

  const handleSelect = useCallback((note) => {
    onChange(note.id);
    setQuery(note.title);
    setIsOpen(false);
    setHighlightedIndex(-1);
    inputRef.current?.blur();
  }, [onChange]);

  const handleClear = useCallback((e) => {
    e.stopPropagation();
    onChange('');
    setQuery('');
    setIsOpen(false);
    setHighlightedIndex(-1);
    inputRef.current?.focus();
  }, [onChange]);

  const handleKeyDown = (e) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        setIsOpen(true);
        setHighlightedIndex(0);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex(prev => {
        const next = (prev + 1) % filteredNotes.length;
        scrollIndexIntoView(next);
        return next;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex(prev => {
        const next = (prev - 1 + filteredNotes.length) % filteredNotes.length;
        scrollIndexIntoView(next);
        return next;
      });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < filteredNotes.length) {
        handleSelect(filteredNotes[highlightedIndex]);
      } else if (filteredNotes.length > 0) {
        handleSelect(filteredNotes[0]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      const selected = notes.find(n => n.id === value);
      setQuery(selected ? selected.title : '');
    } else if (e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  const scrollIndexIntoView = (index) => {
    if (!listRef.current) return;
    const itemEl = listRef.current.children[index];
    if (itemEl) {
      itemEl.scrollIntoView({ block: 'nearest' });
    }
  };

  return (
    <div className="note-combobox" ref={containerRef}>
      {label && (
        <label htmlFor={id} className="graph-control-label note-combobox-label">
          {label}
        </label>
      )}

      <div className="note-combobox-wrapper">
        <input
          id={id}
          ref={inputRef}
          type="text"
          className="note-combobox-input"
          value={query}
          disabled={disabled}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
            setHighlightedIndex(0);
          }}
          onFocus={() => {
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={label || placeholder}
          aria-expanded={isOpen}
          aria-autocomplete="list"
          role="combobox"
          autoComplete="off"
        />

        {value && !disabled && (
          <button
            type="button"
            className="note-combobox-clear"
            onClick={handleClear}
            title="Clear selection"
            aria-label="Clear selection"
          >
            ×
          </button>
        )}

        {isOpen && (
          <ul
            ref={listRef}
            className="note-combobox-dropdown"
            role="listbox"
            id={`${id}-listbox`}
          >
            {filteredNotes.length === 0 ? (
              <li className="note-combobox-empty">No matching notes</li>
            ) : (
              filteredNotes.map((note, index) => {
                const isSelected = note.id === value;
                const isHighlighted = index === highlightedIndex;
                return (
                  <li
                    key={note.id}
                    className={`note-combobox-item ${isSelected ? 'note-combobox-item--active' : ''} ${isHighlighted ? 'note-combobox-item--highlighted' : ''}`}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(note)}
                    onMouseEnter={() => setHighlightedIndex(index)}
                  >
                    <span className="note-combobox-title">{note.title}</span>
                    {note.isStub && <span className="stub-indicator">stub</span>}
                  </li>
                );
              })
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
