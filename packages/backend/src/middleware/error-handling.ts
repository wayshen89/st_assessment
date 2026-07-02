import { ErrorCode } from '@app/shared';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../errors.js';
import { logger } from '../logger.js';

export const notFoundHandler = (req: Request, res: Response): void => {
  res.status(404).json({
    error: { code: ErrorCode.NOT_FOUND, message: `No route for ${req.method} ${req.path}` },
  });
};

/**
 * body-parser and friends throw http-errors carrying a 4xx status
 * (malformed JSON -> 400, oversized body -> 413, bad charset -> 415, ...).
 * Those are client mistakes and must keep their status instead of being
 * flattened into a 500.
 */
const getClientErrorStatus = (error: unknown): number | undefined => {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const candidate =
    (error as { status?: unknown }).status ?? (error as { statusCode?: unknown }).statusCode;
  return typeof candidate === 'number' && candidate >= 400 && candidate < 500
    ? candidate
    : undefined;
};

const CLIENT_ERROR_MESSAGES: Record<number, string> = {
  400: 'Request body could not be parsed',
  413: 'Request body exceeds the allowed size',
  415: 'Unsupported request encoding',
};

/**
 * Single exit point for errors: ApiError renders as-is, client-side request
 * errors keep their 4xx status, everything else becomes a generic 500.
 * Internal details and stack traces stay in the server log only.
 */
export const errorHandler = (
  error: unknown,
  req: Request,
  res: Response,
  // Express identifies error middleware by arity, so the 4th param stays.
  _next: NextFunction,
): void => {
  if (error instanceof ApiError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details === undefined ? {} : { details: error.details }),
      },
    });
    return;
  }

  const clientErrorStatus = getClientErrorStatus(error);
  if (clientErrorStatus !== undefined) {
    res.status(clientErrorStatus).json({
      error: {
        code: clientErrorStatus === 413 ? ErrorCode.FILE_TOO_LARGE : ErrorCode.VALIDATION_ERROR,
        message: CLIENT_ERROR_MESSAGES[clientErrorStatus] ?? 'Invalid request',
      },
    });
    return;
  }

  logger.error({ err: error, method: req.method, path: req.path }, 'unhandled error');
  res.status(500).json({
    error: { code: ErrorCode.INTERNAL_ERROR, message: 'Something went wrong on our side' },
  });
};
