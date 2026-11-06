/**
 * Notes API routes.
 * All routes require auth and are scoped to the caller via OWNS.
 */
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { createNoteSchema, updateNoteSchema, validate } from '../validation/schemas.js';
import * as noteService from '../services/noteService.js';
import { preventDemoWrite } from '../middleware/readOnlyGuard.js';

const router = Router();

// All routes require authentication
router.use(requireAuth);

/**
 * POST /notes — Create a new note.
 */
router.post('/', preventDemoWrite, validate(createNoteSchema, 'body'), async (req, res) => {
  try {
    const result = await noteService.createNote(req.user.id, req.validated);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    res.status(201).json(result.note);
  } catch (err) {
    console.error('[notes] Create error:', err);
    res.status(500).json({ error: 'Failed to create note' });
  }
});

/**
 * GET /notes — List all notes for the current user.
 */
router.get('/', async (req, res) => {
  try {
    const { limit = 50, offset = 0, includeStubs = false } = req.query;
    const result = await noteService.listNotes(req.user.id, {
      limit: parseInt(limit),
      offset: parseInt(offset),
      includeStubs: includeStubs === 'true',
    });
    res.json(result);
  } catch (err) {
    console.error('[notes] List error:', err);
    res.status(500).json({ error: 'Failed to list notes' });
  }
});

/**
 * GET /notes/:id — Get a single note by ID.
 */
router.get('/:id', async (req, res) => {
  try {
    const result = await noteService.getNote(req.user.id, req.params.id);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    res.json(result.note);
  } catch (err) {
    console.error('[notes] Get error:', err);
    res.status(500).json({ error: 'Failed to get note' });
  }
});

/**
 * PUT /notes/:id — Update a note.
 */
router.put('/:id', preventDemoWrite, validate(updateNoteSchema, 'body'), async (req, res) => {
  try {
    const result = await noteService.updateNote(req.user.id, req.params.id, req.validated);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    res.json(result.note);
  } catch (err) {
    console.error('[notes] Update error:', err);
    res.status(500).json({ error: 'Failed to update note' });
  }
});

/**
 * DELETE /notes/:id — Delete a note.
 */
router.delete('/:id', preventDemoWrite, async (req, res) => {
  try {
    const result = await noteService.deleteNote(req.user.id, req.params.id);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    res.status(204).end();
  } catch (err) {
    console.error('[notes] Delete error:', err);
    res.status(500).json({ error: 'Failed to delete note' });
  }
});

/**
 * GET /notes/:id/backlinks — Get notes that link to this note.
 */
router.get('/:id/backlinks', async (req, res) => {
  try {
    const result = await noteService.getBacklinks(req.user.id, req.params.id);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    res.json(result.backlinks);
  } catch (err) {
    console.error('[notes] Backlinks error:', err);
    res.status(500).json({ error: 'Failed to get backlinks' });
  }
});

export default router;
