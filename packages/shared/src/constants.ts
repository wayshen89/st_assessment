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
