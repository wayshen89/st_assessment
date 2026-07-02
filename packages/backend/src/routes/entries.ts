import { DEFAULT_PAGE_SIZE, ErrorCode, MAX_PAGE_SIZE } from '@app/shared';
import type { PrismaClient } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { listEntries } from '../services/record.js';

/**
 * Query contract: page must be a positive integer; limit 0 (or absent)
 * means "use the default", anything above the maximum is capped rather
 * than rejected, and negatives are a client error.
 */
const listQuerySchema = z.object({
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

    const { page, limit } = parsed.data;
    const { entries, total } = await listEntries(db, { page, limit });

    res.json({ data: entries, meta: { page, limit, total } });
  });

  return router;
};
