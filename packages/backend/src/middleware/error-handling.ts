import { ErrorCode } from '@app/shared';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../errors.js';
import { logger } from '../logger.js';

export const notFoundHandler = (req: Request, res: Response): void => {
  res.status(404).json({
    error: { code: ErrorCode.NOT_FOUND, message: `No route for ${req.method} ${req.path}` },
  });
};

const isBodyParseError = (error: unknown): boolean =>
  error instanceof SyntaxError && 'status' in error && (error as { status: number }).status === 400;

/**
 * Single exit point for errors: ApiError renders as-is, malformed JSON
 * bodies become 400, everything else becomes a generic 500. Internal
 * details and stack traces stay in the server log only.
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

  if (isBodyParseError(error)) {
    res.status(400).json({
      error: { code: ErrorCode.VALIDATION_ERROR, message: 'Request body is not valid JSON' },
    });
    return;
  }

  logger.error({ err: error, method: req.method, path: req.path }, 'unhandled error');
  res.status(500).json({
    error: { code: ErrorCode.INTERNAL_ERROR, message: 'Something went wrong on our side' },
  });
};
