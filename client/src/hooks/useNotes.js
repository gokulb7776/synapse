import { useState, useEffect, useCallback, useRef } from 'react';
import { notesApi } from '../services/api.js';
import { subscribeSessionReset } from '../services/sessionManager.js';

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
    setNotes(prev => prev.filter(n => n.id !== id));
  }, []);

  useEffect(() => {
    fetchNotes();
    return subscribeSessionReset(() => {
      setNotes([]);
      setTotal(0);
      setError(null);
      setLoading(false);
    });
  }, [fetchNotes]);

  return {
    notes, loading, error, total,
    fetchNotes, createNote, updateNote, deleteNote,
  };
}

/**
 * Custom hook for autosave with debounce.
 * Returns { saveStatus, triggerSave }.
 * saveStatus: 'idle' | 'saving' | 'saved' | 'error'
 */
export function useAutosave(noteId, onSave, delay = 800) {
  const [saveStatus, setSaveStatus] = useState('idle');
  const [saveError, setSaveError] = useState(null);
  const timerRef = useRef(null);
  const lastSavedRef = useRef({ title: null, body: null });

  const triggerSave = useCallback((data) => {
    // Don't save if nothing changed
    if (
      data.title === lastSavedRef.current.title &&
      data.body === lastSavedRef.current.body
    ) {
      return;
    }

    if (timerRef.current) clearTimeout(timerRef.current);

    timerRef.current = setTimeout(async () => {
      setSaveStatus('saving');
      setSaveError(null);
      try {
        await onSave(noteId, data);
        lastSavedRef.current = { ...data };
        setSaveStatus('saved');
        setSaveError(null);
        // Reset to idle after 2s
        setTimeout(() => setSaveStatus('idle'), 2000);
      } catch (err) {
        setSaveStatus('error');
        setSaveError(err?.message || 'Save failed');
        console.error('[autosave] Failed:', err);
      }
    }, delay);
  }, [noteId, onSave, delay]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // Reset when noteId changes
  useEffect(() => {
    setSaveStatus('idle');
    setSaveError(null);
    lastSavedRef.current = { title: null, body: null };
  }, [noteId]);

  return { saveStatus, saveError, triggerSave };
}
