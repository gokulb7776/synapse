import { BRAND } from '../brand.js';
import { useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import NoteEditor from '../components/editor/NoteEditor.jsx';
import ImportModal from '../components/import/ImportModal.jsx';
import { LoadingState, EmptyState, ErrorState } from '../components/common/States.jsx';
import { useNotes } from '../hooks/useNotes.js';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import { notesApi, exportApi } from '../services/api.js';
import { confirmLeaveIfUnsaved, bypassNextUnsavedPrompt } from '../services/sessionManager.js';
import './dashboard.css';

/**
 * Dashboard page — notes list + editor.
 */
export default function DashboardPage() {
  const { noteId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { notes, loading, error, createNote, updateNote, deleteNote, fetchNotes } = useNotes();
  const [activeNote, setActiveNote] = useState(null);
  const [noteLoading, setNoteLoading] = useState(false);
  const [noteError, setNoteError] = useState(null);
  const noteAbortRef = useRef(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState(null);

  useDocumentHead({
    title: noteId && activeNote?.title
      ? `${activeNote.title} — ${BRAND.name}`
      : noteId
        ? `Note — ${BRAND.name}`
        : `Notes — ${BRAND.name}`,
    noindex: true,
  });

  const loadActiveNote = useCallback(async (id) => {
    if (!id) {
      setActiveNote(null);
      setNoteError(null);
      setNoteLoading(false);
      return;
    }
    if (noteAbortRef.current) {
      noteAbortRef.current.abort();
    }
    const controller = new AbortController();
    noteAbortRef.current = controller;
    setNoteLoading(true);
    setNoteError(null);
    try {
      const note = await notesApi.get(id, { signal: controller.signal });
      if (!controller.signal.aborted) {
        setActiveNote(note);
      }
    } catch (err) {
      if (!err.isCanceled && !err.isSessionAbort && !controller.signal.aborted) {
        console.error('Failed to load note:', err);
        setActiveNote(null);
        setNoteError(err.message || 'Failed to load note');
      }
    } finally {
      if (noteAbortRef.current === controller) {
        noteAbortRef.current = null;
        setNoteLoading(false);
      }
    }
  }, []);

  // Load specific note when noteId changes
  useEffect(() => {
    loadActiveNote(noteId);
    return () => {
      if (noteAbortRef.current) {
        noteAbortRef.current.abort();
        noteAbortRef.current = null;
      }
    };
  }, [noteId, loadActiveNote]);

  // Auto-retry note fetch if the API recovers after a cold-start or offline failure
  useEffect(() => {
    const handleRecovered = () => {
      if (noteId && noteError) {
        loadActiveNote(noteId);
      }
    };
    window.addEventListener('api:recovered', handleRecovered);
    return () => window.removeEventListener('api:recovered', handleRecovered);
  }, [noteId, noteError, loadActiveNote]);

  const handleExport = useCallback(async () => {
    setActionError(null);
    try {
      setExporting(true);
      await exportApi.download();
    } catch (err) {
      console.error('Export failed:', err);
      setActionError(err.message || 'Export failed');
    } finally {
      setExporting(false);
    }
  }, []);

  const handleCreateNote = useCallback(async () => {
    setActionError(null);
    try {
      const existingTitles = new Set(notes.map(n => (n.title || '').trim().toLowerCase()));
      let candidate = 'Untitled';
      let suffix = 2;
      while (existingTitles.has(candidate.toLowerCase())) {
        candidate = `Untitled ${suffix}`;
        suffix += 1;
      }
      const note = await createNote({ title: candidate, body: '' });
      navigate(`/app/note/${note.id}`);
    } catch (err) {
      console.error('Failed to create note:', err);
      setActionError(err.message || 'Failed to create note');
    }
  }, [notes, createNote, navigate]);

  // Support Command Palette "New note" navigation trigger
  useEffect(() => {
    if (location.state?.createNew && !loading) {
      navigate(location.pathname, { replace: true, state: {} });
      handleCreateNote();
    }
  }, [location.state, location.pathname, loading, navigate, handleCreateNote]);

  const handleSaveNote = useCallback(async (id, data) => {
    setActionError(null);
    const updated = await updateNote(id, data);
    if (updated) {
      setActiveNote(prev => (prev && prev.id === id ? { ...prev, ...updated } : prev));
    }
    return updated;
  }, [updateNote]);

  const handleReloadNote = useCallback(async (id) => {
    if (!id) return null;
    const fresh = await notesApi.get(id);
    setActiveNote(fresh);
    fetchNotes();
    return fresh;
  }, [fetchNotes]);

  const handleDeleteNote = useCallback(async (id) => {
    setActionError(null);
    try {
      await deleteNote(id);
      if (noteId === id) {
        bypassNextUnsavedPrompt();
        navigate('/app');
      }
    } catch (err) {
      console.error('Failed to delete note:', err);
      setActionError(err.message || 'Failed to delete note');
    }
  }, [deleteNote, noteId, navigate]);

  const handleNavigateToNote = useCallback((target) => {
    if (!target) return;
    const byId = notes.find(n => n.id === target);
    const targetId = byId
      ? byId.id
      : (notes.find(n => n.title?.toLowerCase() === target.toLowerCase())?.id || target);
    if (targetId !== noteId && !confirmLeaveIfUnsaved()) return;
    navigate(`/app/note/${targetId}`);
  }, [notes, noteId, navigate]);

  return (
    <div className={`dashboard ${noteId ? 'dashboard--note-selected' : 'dashboard--no-note'}`}>
      <h1 className="sr-only">Notes workspace</h1>
      <div className="notes-list">
        <div className="notes-list-header">
          <h2>Notes</h2>
          <div className="notes-header-actions">
            <button
              className="btn-icon-action btn-import"
              onClick={() => setImportOpen(true)}
              title="Import notes (.md)"
              aria-label="Import notes"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="17 8 12 3 7 8"/>
                <line x1="12" y1="3" x2="12" y2="15"/>
              </svg>
            </button>
            <button
              className="btn-icon-action btn-export"
              onClick={handleExport}
              disabled={exporting}
              title="Export notes (ZIP)"
              aria-label="Export notes as ZIP"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="7 10 12 15 17 10"/>
                <line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
            </button>
            <button className="btn-create" onClick={handleCreateNote} aria-label="Create new note" title="Create note">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="12" y1="5" x2="12" y2="19"/>
                <line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
            </button>
          </div>
        </div>

        {actionError && (
          <div className="dashboard-action-error" role="alert">
            <span>{actionError}</span>
            <button
              type="button"
              className="dashboard-action-error-close"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        {loading ? (
          <LoadingState message={BRAND.app.loadingNotes} />
        ) : error ? (
          <ErrorState message={error} onRetry={() => fetchNotes()} />
        ) : notes.length === 0 ? (
          <EmptyState
            title={BRAND.app.emptyNotesTitle}
            message={BRAND.app.emptyNotesMessage}
            action={
              <button className="btn btn-solid create-first" onClick={handleCreateNote}>
                {BRAND.app.createNoteButton}
              </button>
            }
          />
        ) : (
          <div className="notes-items">
            {notes.map(note => (
              <div
                key={note.id}
                className={`note-item ${noteId === note.id ? 'note-item--active' : ''} ${note.isStub ? 'note-item--stub' : ''}`}
              >
                <button
                  type="button"
                  className="note-item-select"
                  onClick={() => {
                    if (noteId !== note.id && !confirmLeaveIfUnsaved()) return;
                    navigate(`/app/note/${note.id}`);
                  }}
                >
                  <span className="note-item-title" dir="auto">{note.title || 'Untitled'}</span>
                  <div className="note-item-meta">
                    {note.tags?.length > 0 && (
                      <span className="note-item-tags">
                        {note.tags.slice(0, 3).map(t => `#${t}`).join(' ')}
                      </span>
                    )}
                    {note.isStub && <span className="stub-indicator">stub</span>}
                  </div>
                </button>
                <button
                  type="button"
                  className="note-item-delete"
                  onClick={() => {
                    if (confirm(BRAND.app.deleteNoteConfirm)) handleDeleteNote(note.id);
                  }}
                  aria-label={`Delete ${note.title}`}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="editor-area">
        {noteLoading ? (
          <LoadingState message={BRAND.app.loadingNote} />
        ) : noteError ? (
          <ErrorState
            message={noteError}
            onRetry={() => loadActiveNote(noteId)}
          />
        ) : activeNote ? (
          <NoteEditor
            note={activeNote}
            allNotes={notes}
            onSave={handleSaveNote}
            onReloadNote={handleReloadNote}
            onNavigate={handleNavigateToNote}
          />
        ) : (
          <EmptyState
            title={BRAND.app.emptySelectNoteTitle}
            message={BRAND.app.emptySelectNoteMessage}
          />
        )}
      </div>
      <ImportModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onImportSuccess={() => fetchNotes()}
      />
    </div>
  );
}
