import { ErrorCode, PG_INT_MAX } from '@app/shared';
import type { PrismaClient } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { ApiError } from '../errors.js';
import { createRateLimiter } from '../middleware/rate-limit.js';
import type { BroadcastService } from '../services/broadcast.js';
import { listPendingConflicts, resolveConflict, type Resolution } from '../services/conflict.js';

const SOCKET_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const sanitizeSocketId = (raw: string | undefined): string | undefined =>
  raw !== undefined && SOCKET_ID_PATTERN.test(raw) ? raw : undefined;

const idParamSchema = z.coerce.number().int().positive().max(PG_INT_MAX);

const resolveBodySchema = z.strictObject({
  resolution: z.enum(['keep_incoming', 'keep_current']),
  updatedAt: z.coerce.date(),
});

export const createConflictsRouter = (db: PrismaClient, broadcast?: BroadcastService): Router => {
  const router = Router();

  router.use(
    '/conflicts',
    createRateLimiter(config.API_RATE_LIMIT_PER_MINUTE, 'Too many requests; try again shortly'),
  );

  router.get('/conflicts', async (_req, res) => {
    const conflicts = await listPendingConflicts(db);
    res.json({ data: conflicts });
  });

  router.post('/conflicts/:id/resolve', async (req, res) => {
    const idParam = idParamSchema.safeParse(req.params.id);
    if (!idParam.success) {
      throw new ApiError(
        400,
        ErrorCode.VALIDATION_ERROR,
        'Conflict id must be a positive 32-bit integer',
      );
    }

    const parsed = resolveBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, ErrorCode.VALIDATION_ERROR, 'Invalid resolution payload', {
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    const result = await resolveConflict(db, {
      conflictId: idParam.data,
      resolution: parsed.data.resolution as Resolution,
      updatedAt: parsed.data.updatedAt,
    });

    if (broadcast) {
      broadcast.datasetResolved({
        conflictId: idParam.data,
        entryId: result.entryId,
        resolution: result.resolution,
        updatedEntry: result.updatedEntry,
      });
    }

    res.json(result);
  });

  return router;
};
