/**
 * Notes API routes.
 * All routes require auth and are scoped to the caller via OWNS.
 */
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { createNoteSchema, updateNoteSchema, validate } from '../validation/schemas.js';
import * as noteService from '../services/noteService.js';
import { preventDemoWrite } from '../middleware/readOnlyGuard.js';
import { userWriteRateLimiter } from '../middleware/rateLimiters.js';

const router = Router();

// All routes require authentication
router.use(requireAuth);

/**
 * POST /notes — Create a new note.
 */
router.post('/', preventDemoWrite, userWriteRateLimiter, validate(createNoteSchema, 'body'), async (req, res, next) => {
  try {
    const result = await noteService.createNote(req.user.id, req.validated);
    if (result.error) {
      return res.status(result.status).json({
        error: result.error,
        ...(result.code ? { code: result.code } : {}),
        ...(result.currentNote ? { currentNote: result.currentNote } : {}),
      });
    }
    res.status(201).json(result.note);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /notes — List all notes for the current user.
 */
router.get('/', async (req, res, next) => {
  try {
    const { limit = 50, offset = 0, includeStubs = false } = req.query;
    const result = await noteService.listNotes(req.user.id, {
      limit: parseInt(limit),
      offset: parseInt(offset),
      includeStubs: includeStubs === 'true',
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /notes/:id — Get a single note by ID.
 */
router.get('/:id', async (req, res, next) => {
  try {
    const result = await noteService.getNote(req.user.id, req.params.id);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    res.json(result.note);
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /notes/:id — Update a note.
 */
router.put('/:id', preventDemoWrite, userWriteRateLimiter, validate(updateNoteSchema, 'body'), async (req, res, next) => {
  try {
    const result = await noteService.updateNote(req.user.id, req.params.id, req.validated);
    if (result.error) {
      return res.status(result.status).json({
        error: result.error,
        ...(result.code ? { code: result.code } : {}),
        ...(result.currentNote ? { currentNote: result.currentNote } : {}),
      });
    }
    res.json(result.note);
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /notes/:id — Delete a note.
 */
router.delete('/:id', preventDemoWrite, userWriteRateLimiter, async (req, res, next) => {
  try {
    const result = await noteService.deleteNote(req.user.id, req.params.id);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

/**
 * GET /notes/:id/backlinks — Get notes that link to this note.
 */
router.get('/:id/backlinks', async (req, res, next) => {
  try {
    const result = await noteService.getBacklinks(req.user.id, req.params.id);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    res.json(result.backlinks);
  } catch (err) {
    next(err);
  }
});

export default router;
