import { ErrorCode } from '@app/shared';
import { type RateLimitRequestHandler, rateLimit } from 'express-rate-limit';

/**
 * Per-IP, per-minute rate limiter that answers with the project's error
 * envelope. The in-memory store is deliberate: one node, demo scale.
 */
export const createRateLimiter = (
  limitPerMinute: number,
  message: string,
): RateLimitRequestHandler =>
  rateLimit({
    windowMs: 60_000,
    limit: limitPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: { code: ErrorCode.RATE_LIMITED, message } });
    },
  });
