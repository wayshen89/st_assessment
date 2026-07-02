import { z } from 'zod';
import { FIELD_LIMITS, PG_INT_MAX } from './constants.js';

/**
 * Positive-integer id carried as a CSV string ("1", "42").
 * The digits-only regex rejects negatives, decimals, scientific notation,
 * and empty strings before the numeric conversion; the upper bound matches
 * the 32-bit integer database columns so nothing passes validation only to
 * blow up on insert.
 */
const positiveIntFromString = z
  .string()
  .regex(/^\d+$/, 'must be a positive integer')
  .transform(Number)
  .refine((n) => n > 0 && n <= PG_INT_MAX, 'must be a positive integer within the 32-bit range');

/**
 * Text fields are validated and length-capped but never rewritten: no
 * trimming, no escaping, no formula neutralization. Rendering safety is
 * the UI's job.
 */
const nameField = z.string().min(1, 'must not be empty').max(FIELD_LIMITS.name);
const bodyField = z.string().min(1, 'must not be empty').max(FIELD_LIMITS.body);
const emailField = z.email('must be a valid email address').max(FIELD_LIMITS.email);

/** One CSV data row, as parsed strings in, typed record out. */
export const entryRowSchema = z.object({
  postId: positiveIntFromString,
  id: positiveIntFromString,
  name: nameField,
  email: emailField,
  body: bodyField,
});

export type EntryRow = z.infer<typeof entryRowSchema>;

/**
 * Editable fields of an entry: only name/email/body; id/postId or any
 * unknown key is rejected outright, and at least one editable field must
 * be present.
 */
export const entryEditSchema = z
  .strictObject({
    name: nameField.optional(),
    email: emailField.optional(),
    body: bodyField.optional(),
  })
  .refine(
    (edit) => edit.name !== undefined || edit.email !== undefined || edit.body !== undefined,
    'at least one of name, email, or body is required',
  );

export type EntryEdit = z.infer<typeof entryEditSchema>;

/**
 * Full inline-edit request: the field changes plus the record version the
 * client based them on, which backs the optimistic-locking check server-side.
 */
export const entryEditRequestSchema = z.strictObject({
  // Versions live in a 32-bit column; values beyond it cannot possibly be
  // current, so they are a client error rather than a database error.
  version: z.number().int().positive().max(PG_INT_MAX),
  changes: entryEditSchema,
});

export type EntryEditRequest = z.infer<typeof entryEditRequestSchema>;
