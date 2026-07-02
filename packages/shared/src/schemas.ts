import { z } from 'zod';

/**
 * Positive-integer id carried as a CSV string ("1", "42").
 * The digits-only regex rejects negatives, decimals, scientific notation,
 * and empty strings before the numeric conversion.
 */
const positiveIntFromString = z
  .string()
  .regex(/^\d+$/, 'must be a positive integer')
  .transform(Number)
  .refine((n) => n > 0 && Number.isSafeInteger(n), 'must be a positive integer');

/**
 * Text fields are validated but never rewritten: no trimming, no escaping,
 * no formula neutralization. Rendering safety is the UI's job.
 */
const nonEmptyText = z.string().min(1, 'must not be empty');

const emailField = z.email('must be a valid email address');

/** One CSV data row, as parsed strings in, typed record out. */
export const entryRowSchema = z.object({
  postId: positiveIntFromString,
  id: positiveIntFromString,
  name: nonEmptyText,
  email: emailField,
  body: nonEmptyText,
});

export type EntryRow = z.infer<typeof entryRowSchema>;

/**
 * Inline edit payload: only name/email/body are editable;
 * id/postId or any unknown key is rejected outright, and at least one
 * editable field must be present.
 */
export const entryEditSchema = z
  .strictObject({
    name: nonEmptyText.optional(),
    email: emailField.optional(),
    body: nonEmptyText.optional(),
  })
  .refine(
    (edit) => edit.name !== undefined || edit.email !== undefined || edit.body !== undefined,
    'at least one of name, email, or body is required',
  );

export type EntryEdit = z.infer<typeof entryEditSchema>;
