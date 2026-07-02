import { ErrorCode } from '@app/shared';
import type { PrismaClient } from '@prisma/client';
import { type NextFunction, type Request, type Response, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer, { MulterError } from 'multer';
import { config } from '../config.js';
import { ApiError } from '../errors.js';
import { processUpload } from '../services/upload.js';

const MB = 1024 * 1024;

/**
 * The socket id rides an attacker-controlled header straight into the
 * database and later into broadcast routing, so it gets the same treatment
 * as any other input: a strict allowlist, with anything else dropped.
 */
const SOCKET_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const sanitizeSocketId = (raw: string | undefined): string | undefined =>
  raw !== undefined && SOCKET_ID_PATTERN.test(raw) ? raw : undefined;

const mapUploadError = (error: unknown): unknown => {
  if (error instanceof MulterError && error.code === 'LIMIT_FILE_SIZE') {
    return new ApiError(
      413,
      ErrorCode.FILE_TOO_LARGE,
      `File exceeds maximum size of ${config.MAX_UPLOAD_SIZE_MB}MB.`,
    );
  }
  if (error instanceof MulterError) {
    return new ApiError(400, ErrorCode.VALIDATION_ERROR, `Upload rejected: ${error.message}`);
  }
  // Anything else out of the multipart parser (truncated body, broken
  // boundary, ...) is a malformed request, not a server fault.
  return new ApiError(400, ErrorCode.VALIDATION_ERROR, 'Malformed multipart upload request');
};

export const createUploadRouter = (db: PrismaClient): Router => {
  const router = Router();

  const uploadRateLimit = rateLimit({
    windowMs: 60_000,
    limit: config.UPLOAD_RATE_LIMIT_PER_MINUTE,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: ErrorCode.VALIDATION_ERROR,
          message: 'Too many uploads; try again in a minute',
        },
      });
    },
  });

  const receiveFile = multer({
    storage: multer.memoryStorage(),
    // files/fields limits close the "unlimited non-file parts" memory hole;
    // this endpoint accepts exactly one file part and nothing else.
    limits: { fileSize: config.MAX_UPLOAD_SIZE_MB * MB, files: 1, fields: 0 },
  }).single('file');

  const receiveFileMapped = (req: Request, res: Response, next: NextFunction): void => {
    receiveFile(req, res, (error: unknown) => {
      next(error === undefined || error === null ? undefined : mapUploadError(error));
    });
  };

  router.post('/upload', uploadRateLimit, receiveFileMapped, async (req, res) => {
    if (!req.file) {
      throw new ApiError(400, ErrorCode.VALIDATION_ERROR, 'No file uploaded (field name: file)');
    }

    const result = await processUpload(db, {
      filename: req.file.originalname,
      file: req.file.buffer,
      sessionId: sanitizeSocketId(req.header('X-Socket-Id')),
    });

    if (result.status === 'failed') {
      const label = result.affectedRowCount === 1 ? 'row has' : 'rows have';
      throw new ApiError(
        400,
        ErrorCode.VALIDATION_ERROR,
        `Upload failed: ${result.affectedRowCount} ${label} validation errors`,
        {
          batchId: result.batchId,
          totalErrors: result.totalErrors,
          errors: result.errors.map((error) => ({
            rowNumber: error.rowNumber,
            rowNumbers: error.rowNumbers,
            field: error.field,
            code: error.code,
            message: error.message,
          })),
        },
      );
    }

    res.status(201).json({
      status: result.status,
      batchId: result.batchId,
      imported: result.inserted,
      unchanged: result.skipped,
      conflicts: result.conflicts.map((conflict) => ({
        conflictId: conflict.id,
        entryId: conflict.entryId,
        entryVersion: conflict.entryVersion,
        updatedAt: conflict.updatedAt,
        oldValues: conflict.oldValues,
        newValues: conflict.newValues,
        fieldDiffs: conflict.fieldDiffs,
      })),
    });
  });

  return router;
};
