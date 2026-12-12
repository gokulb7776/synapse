import { useState, useEffect, useCallback, useRef } from 'react';
import { notesApi } from '../services/api.js';
import { subscribeSessionReset } from '../services/sessionManager.js';

export const MAX_TITLE_CHARS = 200;

/**
 * Custom hook for debounced values.
 */
export function useDebounce(value, delay = 500) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/**
 * Custom hook for managing notes list + CRUD operations.
 */
export function useNotes() {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [total, setTotal] = useState(0);

  const fetchNotes = useCallback(async (params = {}) => {
    setLoading(true);
    setError(null);
    try {
      const data = await notesApi.list({ includeStubs: 'true', ...params });
      setNotes(data.notes || []);
      setTotal(data.total || 0);
    } catch (err) {
      if (!err.isSessionAbort) {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const createNote = useCallback(async (data) => {
    const note = await notesApi.create(data);
    setNotes(prev => [note, ...prev]);
    return note;
  }, []);

  const updateNote = useCallback(async (id, data) => {
    const updated = await notesApi.update(id, data);
    fetchNotes();
    return updated;
  }, [fetchNotes]);

  const deleteNote = useCallback(async (id) => {
    await notesApi.delete(id);
    // Refresh from server because notes with incoming links become stubs rather than vanishing
    await fetchNotes();
  }, [fetchNotes]);

  const errorRef = useRef(error);
  errorRef.current = error;

  useEffect(() => {
    fetchNotes();
    const handleRecovered = () => {
      if (errorRef.current) {
        fetchNotes();
      }
    };
    window.addEventListener('api:recovered', handleRecovered);
    const unsubscribeReset = subscribeSessionReset(() => {
      setNotes([]);
      setTotal(0);
      setError(null);
      setLoading(false);
    });
    return () => {
      window.removeEventListener('api:recovered', handleRecovered);
      unsubscribeReset();
    };
  }, [fetchNotes]);

  return {
    notes, loading, error, total,
    fetchNotes, createNote, updateNote, deleteNote,
  };
}

/**
 * Pure autosave state machine handling in-flight edits, out-of-order responses,
 * title validation, offline failures, retries, and 409 conflict detection.
 */
export function createAutosaveController({ saveFn, onStateChange, delay = 800 }) {
  let noteId = null;
  let baseline = { title: '', body: '', updatedAt: null };
  let latestInput = { title: '', body: '' };
  let inFlight = false;
  let queuedDuringFlight = false;
  let editVersion = 0;
  let requestSeq = 0;
  let debounceTimer = null;
  let idleTimer = null;
  let destroyed = false;

  let state = {
    saveStatus: 'idle',
    saveError: null,
    saveErrorCode: null,
    conflictNote: null,
    isDirty: false,
  };

  function emit(patch) {
    if (destroyed) return;
    state = { ...state, ...patch };
    onStateChange({ ...state });
  }

  function clearTimers() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  }

  function validateInput(input) {
    const trimmed = (input.title ?? '').trim();
    if (!trimmed) {
      return { error: 'Title is required', code: 'EMPTY_TITLE' };
    }
    if (trimmed.length > MAX_TITLE_CHARS) {
      return {
        error: `Title must be at most ${MAX_TITLE_CHARS} characters (currently ${trimmed.length})`,
        code: 'TITLE_TOO_LONG',
      };
    }
    return null;
  }

  async function flush(force = false) {
    if (!noteId || destroyed) return;

    const validationErr = validateInput(latestInput);
    if (validationErr) {
      emit({
        saveStatus: 'error',
        saveError: validationErr.error,
        saveErrorCode: validationErr.code,
        conflictNote: null,
        isDirty: true,
      });
      return;
    }

    if (inFlight) {
      queuedDuringFlight = true;
      return;
    }

    clearTimers();
    inFlight = true;
    queuedDuringFlight = false;
    const mySeq = ++requestSeq;
    const versionAtStart = editVersion;
    const activeNoteId = noteId;
    const snapshot = {
      title: latestInput.title.trim(),
      body: latestInput.body,
    };

    const payload = {
      title: snapshot.title,
      body: snapshot.body,
      ...(baseline.updatedAt ? { expectedUpdatedAt: baseline.updatedAt } : {}),
      ...(force ? { force: true } : {}),
    };

    emit({
      saveStatus: 'saving',
      saveError: null,
      saveErrorCode: null,
      conflictNote: null,
      isDirty: true,
    });

    try {
      const updated = await saveFn(activeNoteId, payload);
      if (destroyed || mySeq !== requestSeq || activeNoteId !== noteId) {
        return;
      }

      baseline = {
        title: latestInput.title,
        body: latestInput.body,
        updatedAt: updated?.updatedAt ?? baseline.updatedAt,
      };
      inFlight = false;

      if (editVersion !== versionAtStart || queuedDuringFlight) {
        queuedDuringFlight = false;
        // User kept typing while save was in flight: immediately save the newest edits
        await flush(false);
        return;
      }

      // Sync baseline to canonical latestInput
      baseline = {
        title: snapshot.title,
        body: snapshot.body,
        updatedAt: updated?.updatedAt ?? baseline.updatedAt,
      };

      emit({
        saveStatus: 'saved',
        saveError: null,
        saveErrorCode: null,
        conflictNote: null,
        isDirty: false,
      });

      idleTimer = setTimeout(() => {
        if (!destroyed && mySeq === requestSeq && !inFlight && state.saveStatus === 'saved') {
          emit({ saveStatus: 'idle' });
        }
      }, 2000);
    } catch (err) {
      if (destroyed || mySeq !== requestSeq || activeNoteId !== noteId) {
        return;
      }
      inFlight = false;
      queuedDuringFlight = false;

      const isConflict = err?.status === 409 && err?.code === 'NOTE_CONFLICT';
      emit({
        saveStatus: 'error',
        saveError: err?.message || 'Save failed',
        saveErrorCode: err?.code || (err?.status ? `HTTP_${err.status}` : 'SAVE_FAILED'),
        conflictNote: isConflict ? (err.currentNote || { updatedAt: null }) : null,
        isDirty: true,
      });
    }
  }

  return {
    reset(nextNoteId, initialData = {}) {
      clearTimers();
      requestSeq += 1;
      inFlight = false;
      queuedDuringFlight = false;
      noteId = nextNoteId || null;
      baseline = {
        title: initialData?.title ?? '',
        body: initialData?.body ?? '',
        updatedAt: initialData?.updatedAt ?? null,
      };
      latestInput = {
        title: baseline.title,
        body: baseline.body,
      };
      emit({
        saveStatus: 'idle',
        saveError: null,
        saveErrorCode: null,
        conflictNote: null,
        isDirty: false,
      });
    },

    triggerSave(data) {
      if (!noteId || destroyed) return;
      latestInput = {
        title: data?.title ?? '',
        body: data?.body ?? '',
      };

      const matchesBaseline =
        latestInput.title.trim() === (baseline.title ?? '').trim() &&
        latestInput.body === (baseline.body ?? '');

      if (matchesBaseline && !inFlight && state.saveStatus !== 'error') {
        clearTimers();
        if (state.isDirty) emit({ isDirty: false });
        return;
      }

      editVersion += 1;
      clearTimers();

      const validationErr = validateInput(latestInput);
      if (validationErr) {
        emit({
          saveStatus: 'error',
          saveError: validationErr.error,
          saveErrorCode: validationErr.code,
          conflictNote: null,
          isDirty: true,
        });
        return;
      }

      if (inFlight) {
        queuedDuringFlight = true;
        emit({ isDirty: true, saveError: null, saveErrorCode: null, conflictNote: null });
        return;
      }

      emit({
        isDirty: true,
        ...(state.saveStatus === 'error' ? { saveStatus: 'idle', saveError: null, saveErrorCode: null, conflictNote: null } : {}),
      });

      debounceTimer = setTimeout(() => {
        flush(false);
      }, delay);
    },

    retrySave() {
      return flush(false);
    },

    overwriteConflict() {
      return flush(true);
    },

    getState() {
      return { ...state };
    },

    dispose() {
      destroyed = true;
      requestSeq += 1;
      clearTimers();
    },
  };
}

/**
 * Custom hook for autosave with debounce, in-flight serialization, conflict handling & retry.
 */
export function useAutosave(noteId, onSave, delay = 800, initialNote = null) {
  const [state, setState] = useState({
    saveStatus: 'idle',
    saveError: null,
    saveErrorCode: null,
    conflictNote: null,
    isDirty: false,
  });

  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  const controllerRef = useRef(null);
  const getController = useCallback(() => {
    if (!controllerRef.current) {
      controllerRef.current = createAutosaveController({
        saveFn: (id, data) => onSaveRef.current(id, data),
        onStateChange: setState,
        delay,
      });
    }
    return controllerRef.current;
  }, [delay]);

  useEffect(() => {
    const ctrl = getController();
    ctrl.reset(noteId, {
      title: initialNote?.title || '',
      body: initialNote?.body || '',
      updatedAt: initialNote?.updatedAt || null,
    });
  }, [noteId, getController]);

  useEffect(() => {
    const handleOnline = () => {
      const ctrl = getController();
      const current = ctrl.getState();
      if (current.isDirty && current.saveStatus === 'error' && current.saveErrorCode !== 'NOTE_CONFLICT') {
        ctrl.retrySave();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      const ctrl = controllerRef.current;
      if (ctrl) {
        ctrl.dispose();
        controllerRef.current = null;
      }
    };
  }, [getController]);

  const triggerSave = useCallback((data) => {
    getController().triggerSave(data);
  }, [getController]);

  const retrySave = useCallback(() => {
    return getController().retrySave();
  }, [getController]);

  const overwriteConflict = useCallback(() => {
    return getController().overwriteConflict();
  }, [getController]);

  const resetBaseline = useCallback((noteData) => {
    getController().reset(noteId, noteData);
  }, [noteId, getController]);

  return {
    ...state,
    triggerSave,
    retrySave,
    overwriteConflict,
    resetBaseline,
  };
}
