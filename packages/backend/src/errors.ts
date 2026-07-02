import type { ErrorCode } from '@app/shared';

/**
 * Error the API deliberately returns to clients. Anything else that reaches
 * the error middleware is treated as unexpected and rendered as a generic
 * 500 with no internal detail.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
