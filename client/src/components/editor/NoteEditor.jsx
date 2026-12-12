import { useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import MarkdownPreview from './MarkdownPreview.jsx';
import WikiLinkAutocomplete from './WikiLinkAutocomplete.jsx';
import BacklinksSidebar from './BacklinksSidebar.jsx';
import { useAutosave, MAX_TITLE_CHARS } from '../../hooks/useNotes.js';
import { setUnsavedChecker, confirmLeaveIfUnsaved } from '../../services/sessionManager.js';
import './editor.css';

/**
 * Note editor with textarea, live markdown preview, autosave, conflict detection, and [[ autocomplete.
 */
export default function NoteEditor({ note, allNotes = [], onSave, onReloadNote, onNavigate }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState(note?.title || '');
  const [body, setBody] = useState(note?.body || '');
  const [showAutocomplete, setShowAutocomplete] = useState(false);
  const [autocompleteQuery, setAutocompleteQuery] = useState('');
  const [autocompletePos, setAutocompletePos] = useState({ top: 0, left: 0 });
  const textareaRef = useRef(null);
  const linkStartRef = useRef(-1);

  const handleSave = useCallback(async (id, data) => {
    if (onSave) return await onSave(id, data);
    return null;
  }, [onSave]);

  const {
    saveStatus,
    saveError,
    saveErrorCode,
    conflictNote,
    isDirty,
    triggerSave,
    retrySave,
    overwriteConflict,
    resetBaseline,
  } = useAutosave(note?.id, handleSave, 800, note);

  // Reset editor text only when switching notes
  useEffect(() => {
    setTitle(note?.title || '');
    setBody(note?.body || '');
  }, [note?.id]);

  // Trigger autosave when title or body changes
  useEffect(() => {
    if (note?.id) {
      triggerSave({ title, body });
    }
  }, [title, body, note?.id, triggerSave]);

  // Warn on tab close/reload and register in-app unsaved-changes check
  useEffect(() => {
    const hasPending = Boolean(isDirty || saveStatus === 'saving' || saveStatus === 'error');
    const clearChecker = setUnsavedChecker(() => hasPending);

    const handleBeforeUnload = (e) => {
      if (hasPending) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      clearChecker();
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isDirty, saveStatus]);

  const handleReloadFromConflict = useCallback(async () => {
    const latest = onReloadNote ? await onReloadNote(note?.id) : conflictNote;
    if (latest) {
      setTitle(latest.title || '');
      setBody(latest.body || '');
      resetBaseline(latest);
    }
  }, [onReloadNote, note?.id, conflictNote, resetBaseline]);

  const handleBodyChange = useCallback((e) => {
    const value = e.target.value;
    const cursorPos = e.target.selectionStart;
    setBody(value);

    const textBeforeCursor = value.substring(0, cursorPos);
    const lastDoubleBracket = textBeforeCursor.lastIndexOf('[[');
    const lastCloseBracket = textBeforeCursor.lastIndexOf(']]');

    if (lastDoubleBracket > lastCloseBracket && lastDoubleBracket !== -1) {
      const query = textBeforeCursor.substring(lastDoubleBracket + 2);
      if (!query.includes('\n')) {
        linkStartRef.current = lastDoubleBracket;
        setAutocompleteQuery(query);
        setShowAutocomplete(true);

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

    requestAnimationFrame(() => {
      textarea.focus();
      const newCursorPos = start + selectedTitle.length + 4;
      textarea.setSelectionRange(newCursorPos, newCursorPos);
    });
  }, [body]);

  const handleKeyDown = useCallback((e) => {
    if (showAutocomplete && e.key === 'Escape') {
      setShowAutocomplete(false);
      e.preventDefault();
    }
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
    idle: isDirty ? 'Unsaved' : '',
    saving: 'Saving...',
    saved: 'Saved',
    error: 'Save failed',
  };

  const trimmedTitleLen = title.trim().length;
  const isValidationError = saveErrorCode === 'EMPTY_TITLE' || saveErrorCode === 'TITLE_TOO_LONG';

  return (
    <div className="note-editor">
      <div className="editor-header">
        <button
          type="button"
          className="btn-editor-back-mobile"
          onClick={() => {
            if (confirmLeaveIfUnsaved()) navigate('/app');
          }}
          aria-label="Back to notes list"
        >
          ← Notes
        </button>
        <input
          className="editor-title"
          type="text"
          dir="auto"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Untitled note"
          aria-label="Note title"
        />
        <div className="editor-header-actions">
          {trimmedTitleLen >= 180 && (
            <span className={`editor-title-counter ${trimmedTitleLen > MAX_TITLE_CHARS ? 'editor-title-counter--over' : ''}`}>
              {trimmedTitleLen}/{MAX_TITLE_CHARS}
            </span>
          )}
          <div className={`save-status save-status--${saveStatus}`} role="status" aria-live="polite">
            {saveStatusLabel[saveStatus]}
          </div>
          {note?.id && (
            <button
              className="btn-graph-link"
              onClick={() => {
                if (confirmLeaveIfUnsaved()) navigate(`/app/graph?center=${note.id}`);
              }}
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

      {conflictNote ? (
        <div className="editor-conflict-banner" role="alert">
          <span>This note was changed elsewhere since you opened it. Reload the latest version or overwrite with your changes.</span>
          <div className="editor-banner-actions">
            <button type="button" className="editor-banner-btn" onClick={handleReloadFromConflict}>
              Reload latest
            </button>
            <button type="button" className="editor-banner-btn" onClick={overwriteConflict}>
              Overwrite anyway
            </button>
          </div>
        </div>
      ) : saveStatus === 'error' && saveError ? (
        <div className="editor-error-banner" role="alert">
          <span>{saveError}</span>
          {!isValidationError && (
            <div className="editor-banner-actions">
              <button type="button" className="editor-banner-btn" onClick={retrySave}>
                Retry save
              </button>
            </div>
          )}
        </div>
      ) : null}

      <div className="editor-split">
        <div className="editor-pane">
          <div className="editor-textarea-wrapper">
            <textarea
              ref={textareaRef}
              className="editor-textarea"
              dir="auto"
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
