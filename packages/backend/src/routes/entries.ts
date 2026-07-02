import {
  DEFAULT_PAGE_SIZE,
  ErrorCode,
  MAX_PAGE_SIZE,
  MAX_SEARCH_QUERY_LENGTH,
  PG_INT_MAX,
  entryEditRequestSchema,
} from '@app/shared';
import type { PrismaClient } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { ApiError } from '../errors.js';
import { createRateLimiter } from '../middleware/rate-limit.js';
import { logger } from '../logger.js';
import type { BroadcastService } from '../services/broadcast.js';
import { editEntry, listEntries } from '../services/record.js';
import { searchEntries, splitSearchTerms } from '../services/search.js';
import { sanitizeSocketId } from '../utils/socket-id.js';

/** An empty query-string value ("?page=") reads as "not provided". */
const emptyToUndefined = (value: unknown): unknown => (value === '' ? undefined : value);

/**
 * Query contract: page must be a positive integer; limit 0 (or absent)
 * means "use the default", anything above the maximum is capped rather
 * than rejected, and negatives are a client error. A blank q is the same
 * as no q: the unfiltered listing. The q length cap is the search budget —
 * every term costs ILIKE scans, so the string cannot be unbounded.
 */
const listQuerySchema = z.object({
  q: z.preprocess(emptyToUndefined, z.string().max(MAX_SEARCH_QUERY_LENGTH).optional()),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(1)),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .int()
      .min(0)
      .default(0)
      .transform((value) => (value === 0 ? DEFAULT_PAGE_SIZE : Math.min(value, MAX_PAGE_SIZE))),
  ),
});

/** Ids live in 32-bit columns; values beyond that cannot exist. */
const idParamSchema = z.coerce.number().int().positive().max(PG_INT_MAX);

export const createEntriesRouter = (db: PrismaClient, broadcast?: BroadcastService): Router => {
  const router = Router();

  router.use(
    '/entries',
    createRateLimiter(config.API_RATE_LIMIT_PER_MINUTE, 'Too many requests; try again shortly'),
  );

  router.get('/entries', async (req, res) => {
    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new ApiError(400, ErrorCode.VALIDATION_ERROR, 'Invalid query parameters', {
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
    const idParam = idParamSchema.safeParse(req.params.id);
    if (!idParam.success) {
      throw new ApiError(
        400,
        ErrorCode.VALIDATION_ERROR,
        'Entry id must be a positive 32-bit integer',
      );
    }

    const parsed = entryEditRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      // Same per-field error shape the upload report uses, minus row numbers.
      // Unknown-key violations name each offending key instead of the object
      // that contains it.
      throw new ApiError(400, ErrorCode.VALIDATION_ERROR, 'Invalid edit payload', {
        errors: parsed.error.issues.flatMap((issue) =>
          issue.code === 'unrecognized_keys'
            ? issue.keys.map((key) => ({
                field: key,
                code: ErrorCode.VALIDATION_ERROR,
                message: `Unknown field: ${key}`,
              }))
            : [
                {
                  field: String(issue.path.at(-1) ?? ''),
                  code: ErrorCode.VALIDATION_ERROR,
                  message: issue.message,
                },
              ],
        ),
      });
    }

    const entry = await editEntry(db, {
      id: idParam.data,
      version: parsed.data.version,
      changes: parsed.data.changes,
    });

    res.json({ data: entry });

    if (broadcast) {
      try {
        const socketId = sanitizeSocketId(req.header('X-Socket-Id'));
        broadcast.datasetChanged(socketId, { type: 'edit', entry });
      } catch (err) {
        logger.warn({ err }, 'broadcast failed after edit');
      }
    }
  });

  return router;
};
