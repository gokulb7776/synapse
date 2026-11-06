import { BRAND } from '../brand.js';
import { useState, useCallback, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import NoteEditor from '../components/editor/NoteEditor.jsx';
import ImportModal from '../components/import/ImportModal.jsx';
import { LoadingState, EmptyState, ErrorState } from '../components/common/States.jsx';
import { useNotes } from '../hooks/useNotes.js';
import { notesApi, exportApi } from '../services/api.js';
import './dashboard.css';

/**
 * Dashboard page — notes list + editor.
 */
export default function DashboardPage() {
  const { noteId } = useParams();
  const navigate = useNavigate();
  const { notes, loading, error, createNote, updateNote, deleteNote, fetchNotes } = useNotes();
  const [activeNote, setActiveNote] = useState(null);
  const [noteLoading, setNoteLoading] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Load specific note when noteId changes
  useEffect(() => {
    if (noteId) {
      setNoteLoading(true);
      notesApi.get(noteId)
        .then(note => setActiveNote(note))
        .catch(err => {
          console.error('Failed to load note:', err);
          setActiveNote(null);
        })
        .finally(() => setNoteLoading(false));
    } else {
      setActiveNote(null);
    }
  }, [noteId]);

  const handleExport = useCallback(async () => {
    try {
      setExporting(true);
      await exportApi.download();
    } catch (err) {
      console.error('Export failed:', err);
      alert(err.message || 'Export failed');
    } finally {
      setExporting(false);
    }
  }, []);

  const handleCreateNote = useCallback(async () => {
    try {
      const note = await createNote({ title: 'Untitled', body: '' });
      navigate(`/app/note/${note.id}`);
    } catch (err) {
      console.error('Failed to create note:', err);
    }
  }, [createNote, navigate]);

  const handleSaveNote = useCallback(async (id, data) => {
    await updateNote(id, data);
  }, [updateNote]);

  const handleDeleteNote = useCallback(async (id) => {
    await deleteNote(id);
    if (noteId === id) {
      navigate('/app');
    }
  }, [deleteNote, noteId, navigate]);

  const handleNavigateToNote = useCallback((target) => {
    if (!target) return;
    const byId = notes.find(n => n.id === target);
    if (byId) {
      navigate(`/app/note/${byId.id}`);
      return;
    }
    const byTitle = notes.find(
      n => n.title?.toLowerCase() === target.toLowerCase()
    );
    if (byTitle) {
      navigate(`/app/note/${byTitle.id}`);
    } else {
      navigate(`/app/note/${target}`);
    }
  }, [notes, navigate]);

  return (
    <div className={`dashboard ${noteId ? 'dashboard--note-selected' : 'dashboard--no-note'}`}>
      <ApiWakingUpBanner />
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
              <button
                key={note.id}
                className={`note-item ${noteId === note.id ? 'note-item--active' : ''} ${note.isStub ? 'note-item--stub' : ''}`}
                onClick={() => navigate(`/app/note/${note.id}`)}
              >
                <span className="note-item-title">{note.title || 'Untitled'}</span>
                <div className="note-item-meta">
                  {note.tags?.length > 0 && (
                    <span className="note-item-tags">
                      {note.tags.slice(0, 3).map(t => `#${t}`).join(' ')}
                    </span>
                  )}
                  {note.isStub && <span className="stub-indicator">stub</span>}
                </div>
                <button
                  className="note-item-delete"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm(BRAND.app.deleteNoteConfirm)) handleDeleteNote(note.id);
                  }}
                  aria-label={`Delete ${note.title}`}
                >
                  ×
                </button>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="editor-area">
        {noteLoading ? (
          <LoadingState message={BRAND.app.loadingNote} />
        ) : activeNote ? (
          <NoteEditor
            note={activeNote}
            allNotes={notes}
            onSave={handleSaveNote}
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
