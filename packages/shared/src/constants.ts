/**
 * CSV header row the upload pipeline requires, in canonical order.
 * Note: the provided sample data file starts with a UTF-8 BOM, so parsers
 * MUST strip it before comparing the first header against this list.
 */
export const EXPECTED_HEADERS = ['postId', 'id', 'name', 'email', 'body'] as const;

export type ExpectedHeader = (typeof EXPECTED_HEADERS)[number];

/**
 * Upper bounds for text fields, enforced by validation on both sides.
 * email uses the RFC 5321 ceiling; name/body protect storage, the trigram
 * indexes, and the realtime broadcast payloads from unbounded input.
 */
export const FIELD_LIMITS = {
  name: 200,
  email: 254,
  body: 10_000,
} as const;

/** Largest value the 32-bit integer database columns can hold. */
export const PG_INT_MAX = 2_147_483_647;

/**
 * Hard cap on data rows per upload. A file can be within the byte limit yet
 * dense enough (hundreds of thousands of tiny rows) to blow the import
 * transaction budget; rejecting up front turns that into a clear 400.
 */
export const MAX_ROWS = 50_000;

/**
 * Cap on persisted/reported row errors per upload. Without it, a fully
 * broken file produces a response and a row_errors flood proportional to
 * its size — an amplification vector, not an error report. The total count
 * is still reported; only the detail list is truncated.
 */
export const MAX_REPORTED_ERRORS = 100;

/** Page size the listing endpoint uses when the client does not pick one. */
export const DEFAULT_PAGE_SIZE = 25;

/**
 * Largest page size the listing endpoint serves. Oversized requests are
 * capped (not rejected) so a stale client keeps working; the applied limit
 * is echoed back in the response meta.
 */
export const MAX_PAGE_SIZE = 100;

/**
 * Search query budget. Every term expands to one ILIKE per text column in
 * two queries (page + count), so an unbounded query string would let the
 * client dictate database CPU cost; past this length the request is a 400.
 */
export const MAX_SEARCH_QUERY_LENGTH = 200;
