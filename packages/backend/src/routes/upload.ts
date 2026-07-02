import { ErrorCode } from '@app/shared';
import type { PrismaClient } from '@prisma/client';
import { type NextFunction, type Request, type Response, Router } from 'express';
import multer, { MulterError } from 'multer';
import { config } from '../config.js';
import { ApiError } from '../errors.js';
import { processUpload } from '../services/upload.js';

const MB = 1024 * 1024;

const mapMulterError = (error: unknown): unknown => {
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
  return error;
};

export const createUploadRouter = (db: PrismaClient): Router => {
  const router = Router();

  const receiveFile = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.MAX_UPLOAD_SIZE_MB * MB, files: 1 },
  }).single('file');

  const receiveFileMapped = (req: Request, res: Response, next: NextFunction): void => {
    receiveFile(req, res, (error: unknown) => {
      next(error === undefined || error === null ? undefined : mapMulterError(error));
    });
  };

  router.post('/upload', receiveFileMapped, async (req, res) => {
    if (!req.file) {
      throw new ApiError(400, ErrorCode.VALIDATION_ERROR, 'No file uploaded (field name: file)');
    }

    const result = await processUpload(db, {
      filename: req.file.originalname,
      file: req.file.buffer,
      sessionId: req.header('X-Socket-Id'),
    });

    if (result.status === 'failed') {
      const brokenRowCount = new Set(result.errors.map((error) => error.rowNumber)).size;
      const label = brokenRowCount === 1 ? 'row has' : 'rows have';
      throw new ApiError(
        400,
        ErrorCode.VALIDATION_ERROR,
        `Upload failed: ${brokenRowCount} ${label} validation errors`,
        {
          batchId: result.batchId,
          errors: result.errors.map((error) => ({
            rowNumber: error.rowNumber,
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
        oldValues: conflict.oldValues,
        newValues: conflict.newValues,
        fieldDiffs: conflict.fieldDiffs,
      })),
    });
  });

  return router;
};
