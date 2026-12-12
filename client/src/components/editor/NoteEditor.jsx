import { useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import MarkdownPreview from './MarkdownPreview.jsx';
import WikiLinkAutocomplete from './WikiLinkAutocomplete.jsx';
import BacklinksSidebar from './BacklinksSidebar.jsx';
import { useAutosave } from '../../hooks/useNotes.js';
import './editor.css';

/**
 * Note editor with textarea, live markdown preview, autosave, and [[ autocomplete.
 */
export default function NoteEditor({ note, allNotes = [], onSave, onNavigate }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState(note?.title || '');
  const [body, setBody] = useState(note?.body || '');
  const [showAutocomplete, setShowAutocomplete] = useState(false);
  const [autocompleteQuery, setAutocompleteQuery] = useState('');
  const [autocompletePos, setAutocompletePos] = useState({ top: 0, left: 0 });
  const textareaRef = useRef(null);
  const linkStartRef = useRef(-1);

  const handleSave = useCallback(async (id, data) => {
    if (onSave) await onSave(id, data);
  }, [onSave]);

  const { saveStatus, saveError, triggerSave } = useAutosave(note?.id, handleSave);

  // Reset editor when note changes
  useEffect(() => {
    setTitle(note?.title || '');
    setBody(note?.body || '');
  }, [note?.id]);

  // Trigger autosave on changes (debounced internally)
  useEffect(() => {
    if (note?.id && (title !== note?.title || body !== note?.body)) {
      triggerSave({ title, body });
    }
  }, [title, body, note?.id, note?.title, note?.body, triggerSave]);

  const handleBodyChange = useCallback((e) => {
    const value = e.target.value;
    const cursorPos = e.target.selectionStart;
    setBody(value);

    // Check for [[ autocomplete trigger
    const textBeforeCursor = value.substring(0, cursorPos);
    const lastDoubleBracket = textBeforeCursor.lastIndexOf('[[');
    const lastCloseBracket = textBeforeCursor.lastIndexOf(']]');

    if (lastDoubleBracket > lastCloseBracket && lastDoubleBracket !== -1) {
      const query = textBeforeCursor.substring(lastDoubleBracket + 2);
      if (!query.includes('\n')) {
        linkStartRef.current = lastDoubleBracket;
        setAutocompleteQuery(query);
        setShowAutocomplete(true);

        // Approximate position for autocomplete popup
        const textarea = textareaRef.current;
        if (textarea) {
          const linesBefore = textBeforeCursor.split('\n');
          const lineNumber = linesBefore.length;
          const charInLine = linesBefore[linesBefore.length - 1].length;
          const lineHeight = 22;
          const charWidth = 8;
          setAutocompletePos({
            top: Math.min(lineNumber * lineHeight + 4, textarea.clientHeight - 200),
            left: Math.min(charInLine * charWidth, textarea.clientWidth - 250),
          });
        }
        return;
      }
    }

    setShowAutocomplete(false);
  }, []);

  const handleAutocompleteSelect = useCallback((selectedTitle) => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = linkStartRef.current;
    const cursorPos = textarea.selectionStart;
    const before = body.substring(0, start);
    const after = body.substring(cursorPos);
    const newBody = `${before}[[${selectedTitle}]]${after}`;
    setBody(newBody);
    setShowAutocomplete(false);

    // Focus back and set cursor after the closing ]]
    requestAnimationFrame(() => {
      textarea.focus();
      const newCursorPos = start + selectedTitle.length + 4; // [[ + title + ]]
      textarea.setSelectionRange(newCursorPos, newCursorPos);
    });
  }, [body]);

  const handleKeyDown = useCallback((e) => {
    if (showAutocomplete && e.key === 'Escape') {
      setShowAutocomplete(false);
      e.preventDefault();
    }
    // Tab inserts 2 spaces
    if (e.key === 'Tab') {
      e.preventDefault();
      const textarea = textareaRef.current;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const newBody = body.substring(0, start) + '  ' + body.substring(end);
      setBody(newBody);
      requestAnimationFrame(() => {
        textarea.selectionStart = textarea.selectionEnd = start + 2;
      });
    }
  }, [showAutocomplete, body]);

  const saveStatusLabel = {
    idle: '',
    saving: 'Saving...',
    saved: 'Saved',
    error: 'Save failed',
  };

  return (
    <div className="note-editor">
      <div className="editor-header">
        <button
          type="button"
          className="btn-editor-back-mobile"
          onClick={() => navigate('/app')}
          aria-label="Back to notes list"
        >
          ← Notes
        </button>
        <input
          className="editor-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Untitled note"
          aria-label="Note title"
        />
        <div className="editor-header-actions">
          <div className={`save-status save-status--${saveStatus}`}>
            {saveStatusLabel[saveStatus]}
          </div>
          {note?.id && (
            <button
              className="btn-graph-link"
              onClick={() => navigate(`/app/graph?center=${note.id}`)}
              title="Explore note connections in Graph"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="6" cy="6" r="3"/>
                <circle cx="18" cy="18" r="3"/>
                <line x1="8.5" y1="8.5" x2="15.5" y2="15.5"/>
              </svg>
              <span>Graph</span>
            </button>
          )}
        </div>
      </div>

      {saveStatus === 'error' && saveError && (
        <div className="editor-error-banner" role="alert">
          {saveError}
        </div>
      )}

      <div className="editor-split">
        <div className="editor-pane">
          <div className="editor-textarea-wrapper">
            <textarea
              ref={textareaRef}
              className="editor-textarea"
              value={body}
              onChange={handleBodyChange}
              onKeyDown={handleKeyDown}
              placeholder="Start writing... Use [[Note Title]] to link and #tag to tag."
              aria-label="Note body"
              spellCheck="true"
            />
            {showAutocomplete && (
              <WikiLinkAutocomplete
                query={autocompleteQuery}
                notes={allNotes}
                position={autocompletePos}
                onSelect={handleAutocompleteSelect}
                onClose={() => setShowAutocomplete(false)}
              />
            )}
          </div>
        </div>

        <div className="preview-pane">
          <div className="preview-label">Preview</div>
          <MarkdownPreview body={body} onLinkClick={onNavigate} />
        </div>
      </div>

      <BacklinksSidebar noteId={note?.id} onNavigate={onNavigate} />
    </div>
  );
}
