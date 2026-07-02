/** Machine-readable error codes shared by the API and the frontend. */
export const ErrorCode = {
  /** A row or edit failed schema validation. */
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  /** The uploaded file is not parseable CSV (structure, encoding, emptiness). */
  INVALID_CSV: 'INVALID_CSV',
  /** The CSV header row is missing one or more expected columns. */
  MISSING_COLUMN: 'MISSING_COLUMN',
  /** Two or more rows in the same file share an id. */
  DUPLICATE_ID: 'DUPLICATE_ID',
  /** The uploaded file exceeds the configured size limit. */
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  /** An edit carried a stale version; the response includes the current record. */
  VERSION_CONFLICT: 'VERSION_CONFLICT',
  /** The record has an unresolved pending conflict; edits are blocked. */
  PENDING_CONFLICT: 'PENDING_CONFLICT',
  /** The conflict was already resolved (or superseded) by another session. */
  CONFLICT_ALREADY_RESOLVED: 'CONFLICT_ALREADY_RESOLVED',
  /** The requested resource does not exist. */
  NOT_FOUND: 'NOT_FOUND',
  /** The client exceeded a rate limit; retrying later is the fix. */
  RATE_LIMITED: 'RATE_LIMITED',
  /** Unexpected server-side failure; details stay in the server log. */
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];
