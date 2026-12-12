/**
 * Zod validation schemas for API request payloads.
 */
import { z } from 'zod';
import { MAX_BODY_CHARS } from '../config/quotas.js';

export const MAX_TITLE_CHARS = 200;

export const createNoteSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title is required')
    .max(MAX_TITLE_CHARS, `Title must be at most ${MAX_TITLE_CHARS} characters`),
  body: z
    .string()
    .max(MAX_BODY_CHARS, `Note body must be at most ${MAX_BODY_CHARS.toLocaleString()} characters`)
    .default(''),
});

export const updateNoteSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title is required')
    .max(MAX_TITLE_CHARS, `Title must be at most ${MAX_TITLE_CHARS} characters`)
    .optional(),
  body: z
    .string()
    .max(MAX_BODY_CHARS, `Note body must be at most ${MAX_BODY_CHARS.toLocaleString()} characters`)
    .optional(),
  expectedUpdatedAt: z.string().optional(),
  force: z.boolean().optional(),
});

export const graphQuerySchema = z.object({
  tag: z.string().optional(),
  depth: z.coerce.number().int().min(1).max(10).default(3),
  center: z.string().uuid().optional(),
  orphans: z.coerce.boolean().default(true),
  limit: z.coerce.number().int().min(10).max(500).default(200),
});

export const searchQuerySchema = z.object({
  q: z
    .string({ required_error: 'Search query is required' })
    .trim()
    .min(1, 'Search query cannot be empty')
    .max(200, 'Search query must be at most 200 characters'),
  limit: z.coerce.number().int().min(1).max(20).default(20),
});

export const pathQuerySchema = z.object({
  from: z.string({ required_error: 'from parameter is required' }).trim().min(1, 'from parameter is required'),
  to: z.string({ required_error: 'to parameter is required' }).trim().min(1, 'to parameter is required'),
});

/**
 * Express middleware factory for Zod validation.
 * @param {z.ZodSchema} schema
 * @param {'body'|'query'|'params'} source
 */
export function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      return res.status(400).json({
        error: 'Validation error',
        details: result.error.flatten().fieldErrors,
      });
    }
    req.validated = result.data;
    next();
  };
}
