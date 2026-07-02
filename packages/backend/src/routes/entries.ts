import { DEFAULT_PAGE_SIZE, ErrorCode, MAX_PAGE_SIZE, entryEditRequestSchema } from '@app/shared';
import type { PrismaClient } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { editEntry, listEntries } from '../services/record.js';
import { searchEntries, splitSearchTerms } from '../services/search.js';

/**
 * Query contract: page must be a positive integer; limit 0 (or absent)
 * means "use the default", anything above the maximum is capped rather
 * than rejected, and negatives are a client error. A blank q is the same
 * as no q: the unfiltered listing.
 */
const listQuerySchema = z.object({
  q: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(0)
    .default(0)
    .transform((value) => (value === 0 ? DEFAULT_PAGE_SIZE : Math.min(value, MAX_PAGE_SIZE))),
});

export const createEntriesRouter = (db: PrismaClient): Router => {
  const router = Router();

  router.get('/entries', async (req, res) => {
    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new ApiError(400, ErrorCode.VALIDATION_ERROR, 'Invalid pagination parameters', {
        issues: parsed.error.issues.map((issue) => ({
          param: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    const { q, page, limit } = parsed.data;
    const isSearch = q !== undefined && splitSearchTerms(q).length > 0;
    const { entries, total } = isSearch
      ? await searchEntries(db, { query: q, page, limit })
      : await listEntries(db, { page, limit });

    res.json({ data: entries, meta: { page, limit, total } });
  });

  router.patch('/entries/:id', async (req, res) => {
    const idParam = z.coerce.number().int().positive().safeParse(req.params.id);
    if (!idParam.success) {
      throw new ApiError(400, ErrorCode.VALIDATION_ERROR, 'Entry id must be a positive integer');
    }

    const parsed = entryEditRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      // Same per-field error shape the upload report uses, minus row numbers.
      throw new ApiError(400, ErrorCode.VALIDATION_ERROR, 'Invalid edit payload', {
        errors: parsed.error.issues.map((issue) => ({
          field: String(issue.path.at(-1) ?? ''),
          code: ErrorCode.VALIDATION_ERROR,
          message: issue.message,
        })),
      });
    }

    const entry = await editEntry(db, {
      id: idParam.data,
      version: parsed.data.version,
      changes: parsed.data.changes,
    });

    res.json({ data: entry });
  });

  return router;
};
