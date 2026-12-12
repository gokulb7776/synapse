import express from 'express';
import multer from 'multer';
import path from 'path';
import { requireAuth } from '../middleware/auth.js';
import { preventDemoWrite } from '../middleware/readOnlyGuard.js';
import { userWriteRateLimiter } from '../middleware/rateLimiters.js';
import { importNotes, checkImportRateLimit } from '../services/importService.js';

const router = express.Router();

// Memory storage: 1 MB per file limit, max 200 files
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 1024 * 1024, // 1 MB per file
    files: 200,            // max 200 files
  },
});

const MAX_TOTAL_BYTES = 10 * 1024 * 1024; // 10 MB total

/**
 * Middleware handling multer upload with strict error handling.
 */
function handleUpload(req, res, next) {
  // Support both 'files' field and any field name for convenience
  upload.any()(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            error: 'File size exceeds 1 MB limit',
            code: 'FILE_TOO_LARGE',
          });
        }
        if (err.code === 'LIMIT_FILE_COUNT') {
          return res.status(400).json({
            error: 'Exceeded maximum limit of 200 files per import',
            code: 'TOO_MANY_FILES',
          });
        }
        return res.status(400).json({ error: err.message, code: err.code });
      }
      return res.status(400).json({ error: err.message || 'File upload error' });
    }
    next();
  });
}

/**
 * POST /import
 * Multipart file import for .md notes.
 */
router.post('/', requireAuth, preventDemoWrite, userWriteRateLimiter, handleUpload, async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?.uid;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    // Rate limit: 5 imports per user per hour
    if (!checkImportRateLimit(userId)) {
      return res.status(429).json({
        error: 'Import rate limit exceeded. Maximum 5 imports per user per hour.',
        code: 'RATE_LIMIT_EXCEEDED',
      });
    }

    const files = req.files || [];
    if (files.length === 0) {
      return res.status(400).json({
        error: 'No files provided for import',
        code: 'NO_FILES',
      });
    }

    if (files.length > 200) {
      return res.status(400).json({
        error: 'Exceeded maximum limit of 200 files per import',
        code: 'TOO_MANY_FILES',
      });
    }

    let totalSize = 0;
    for (const file of files) {
      totalSize += file.size;

      // Validate .md extension
      const ext = path.extname(file.originalname).toLowerCase();
      if (ext !== '.md') {
        return res.status(400).json({
          error: `Only .md files are supported (found invalid file: "${file.originalname}")`,
          code: 'INVALID_FILE_TYPE',
        });
      }

      // Check single file limit (in case multer didn't catch due to stream)
      if (file.size > 1024 * 1024) {
        return res.status(400).json({
          error: `File "${file.originalname}" exceeds 1 MB limit (${(file.size / 1024 / 1024).toFixed(2)} MB)`,
          code: 'FILE_TOO_LARGE',
        });
      }
    }

    // Check total 10 MB limit
    if (totalSize > MAX_TOTAL_BYTES) {
      return res.status(400).json({
        error: `Total upload size exceeds 10 MB limit (${(totalSize / 1024 / 1024).toFixed(2)} MB)`,
        code: 'TOTAL_TOO_LARGE',
      });
    }

    // Execute two-pass batched import
    const report = await importNotes(userId, files);
    if (report?.error) {
      return res.status(report.status || 500).json({
        error: report.error,
        ...(report.code ? { code: report.code } : {}),
      });
    }
    return res.status(200).json(report);
  } catch (err) {
    next(err);
  }
});

export default router;
