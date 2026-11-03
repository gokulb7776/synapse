/**
 * Zod validation schemas for API request payloads.
 */
import { z } from 'zod';

export const createNoteSchema = z.object({
  title: z
    .string()
    .min(1, 'Title is required')
    .max(500, 'Title must be under 500 characters')
    .trim(),
  body: z.string().default(''),
});

export const updateNoteSchema = z.object({
  title: z
    .string()
    .min(1, 'Title is required')
    .max(500, 'Title must be under 500 characters')
    .trim()
    .optional(),
  body: z.string().optional(),
});

export const graphQuerySchema = z.object({
  tag: z.string().optional(),
  depth: z.coerce.number().int().min(1).max(10).default(3),
  center: z.string().uuid().optional(),
  orphans: z.coerce.boolean().default(true),
  limit: z.coerce.number().int().min(10).max(500).default(200),
});

export const searchQuerySchema = z.object({
  q: z.string().min(1, 'Search query is required').max(200),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const pathQuerySchema = z.object({
  from: z.string().uuid('Invalid source note ID'),
  to: z.string().uuid('Invalid target note ID'),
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
