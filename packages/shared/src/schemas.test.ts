import { describe, expect, it } from 'vitest';
import { EXPECTED_HEADERS, FIELD_LIMITS } from './constants.js';
import { ErrorCode } from './errors.js';
import { entryEditRequestSchema, entryEditSchema, entryRowSchema } from './schemas.js';

const validRow = {
  postId: '1',
  id: '1',
  name: 'id labore ex et quam laborum',
  email: 'Eliseo@gardner.biz',
  body: 'laudantium enim quasi est',
};

describe('entryRowSchema', () => {
  it('accepts a valid row and coerces postId/id to numbers', () => {
    const result = entryRowSchema.safeParse(validRow);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        postId: 1,
        id: 1,
        name: validRow.name,
        email: validRow.email,
        body: validRow.body,
      });
    }
  });

  describe('postId and id must be positive integers', () => {
    const invalidIds = [
      ['non-numeric', 'abc'],
      ['negative', '-5'],
      ['non-integer', '1.5'],
      ['zero', '0'],
      ['empty', ''],
      ['scientific notation', '1e3'],
    ] as const;

    for (const field of ['postId', 'id'] as const) {
      for (const [label, value] of invalidIds) {
        it(`rejects ${label} ${field} "${value}"`, () => {
          const result = entryRowSchema.safeParse({ ...validRow, [field]: value });

          expect(result.success).toBe(false);
          if (!result.success) {
            expect(result.error.issues[0]?.path).toEqual([field]);
          }
        });
      }
    }
  });

  it('rejects an empty name', () => {
    const result = entryRowSchema.safeParse({ ...validRow, name: '' });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['name']);
    }
  });

  it('rejects an empty body', () => {
    const result = entryRowSchema.safeParse({ ...validRow, body: '' });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['body']);
    }
  });

  it('rejects a malformed email', () => {
    const result = entryRowSchema.safeParse({ ...validRow, email: 'not-an-email' });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['email']);
    }
  });

  describe('formula-looking values pass through unchanged', () => {
    const formulaValues = ['=SUM(1+1)', '+1234567', '-cmd|calc', '@mention'];

    for (const value of formulaValues) {
      it(`keeps name "${value}" exactly as given`, () => {
        const result = entryRowSchema.safeParse({ ...validRow, name: value });

        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.data.name).toBe(value);
        }
      });

      it(`keeps body "${value}" exactly as given`, () => {
        const result = entryRowSchema.safeParse({ ...validRow, body: value });

        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.data.body).toBe(value);
        }
      });
    }
  });

  it('preserves multiline body text without rewriting it', () => {
    const body = 'tempora\nquo necessitatibus';
    const result = entryRowSchema.safeParse({ ...validRow, body });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.body).toBe(body);
    }
  });
});

describe('entryEditSchema', () => {
  it('accepts a single-field name edit', () => {
    const result = entryEditSchema.safeParse({ name: 'new name' });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({ name: 'new name' });
    }
  });

  it('accepts a combined name/email/body edit', () => {
    const edit = { name: 'n', email: 'a@b.co', body: 'b' };
    const result = entryEditSchema.safeParse(edit);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual(edit);
    }
  });

  it('rejects an empty edit with no fields', () => {
    expect(entryEditSchema.safeParse({}).success).toBe(false);
  });

  it('rejects attempts to change id', () => {
    expect(entryEditSchema.safeParse({ id: 2, name: 'n' }).success).toBe(false);
  });

  it('rejects attempts to change postId', () => {
    expect(entryEditSchema.safeParse({ postId: 2, name: 'n' }).success).toBe(false);
  });

  it('rejects unknown fields', () => {
    expect(entryEditSchema.safeParse({ name: 'n', version: 3 }).success).toBe(false);
  });

  it('rejects a malformed email with the same rule as CSV upload', () => {
    const result = entryEditSchema.safeParse({ email: 'nope' });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['email']);
    }
  });

  it('rejects an empty name', () => {
    expect(entryEditSchema.safeParse({ name: '' }).success).toBe(false);
  });
});

describe('shared contracts', () => {
  it('expects the CSV headers in canonical order', () => {
    expect(EXPECTED_HEADERS).toEqual(['postId', 'id', 'name', 'email', 'body']);
  });

  it('exposes the error codes the API contract names explicitly', () => {
    expect(ErrorCode.VERSION_CONFLICT).toBe('VERSION_CONFLICT');
    expect(ErrorCode.PENDING_CONFLICT).toBe('PENDING_CONFLICT');
  });
});

describe('database boundary limits', () => {
  it('accepts the largest 32-bit integer id', () => {
    const result = entryRowSchema.safeParse({ ...validRow, id: '2147483647' });

    expect(result.success).toBe(true);
  });

  it('rejects ids beyond the 32-bit integer column limit', () => {
    const result = entryRowSchema.safeParse({ ...validRow, id: '2147483648' });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['id']);
    }
  });

  it('accepts values exactly at the field length caps', () => {
    const result = entryRowSchema.safeParse({
      ...validRow,
      name: 'x'.repeat(FIELD_LIMITS.name),
      body: 'x'.repeat(FIELD_LIMITS.body),
    });

    expect(result.success).toBe(true);
  });

  it('rejects a name longer than its cap', () => {
    const result = entryRowSchema.safeParse({ ...validRow, name: 'x'.repeat(FIELD_LIMITS.name + 1) });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['name']);
    }
  });

  it('rejects a body longer than its cap', () => {
    const result = entryRowSchema.safeParse({ ...validRow, body: 'x'.repeat(FIELD_LIMITS.body + 1) });

    expect(result.success).toBe(false);
  });

  it('rejects an email longer than the RFC ceiling', () => {
    const local = 'x'.repeat(FIELD_LIMITS.email);
    const result = entryRowSchema.safeParse({ ...validRow, email: `${local}@example.com` });

    expect(result.success).toBe(false);
  });
});

describe('entryEditRequestSchema', () => {
  it('accepts a version plus field changes', () => {
    const result = entryEditRequestSchema.safeParse({
      version: 3,
      changes: { name: 'new name' },
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({ version: 3, changes: { name: 'new name' } });
    }
  });

  it('rejects a missing version', () => {
    expect(entryEditRequestSchema.safeParse({ changes: { name: 'n' } }).success).toBe(false);
  });

  it('rejects a non-positive version', () => {
    expect(
      entryEditRequestSchema.safeParse({ version: 0, changes: { name: 'n' } }).success,
    ).toBe(false);
  });

  it('rejects unknown top-level fields', () => {
    expect(
      entryEditRequestSchema.safeParse({ version: 1, changes: { name: 'n' }, id: 9 }).success,
    ).toBe(false);
  });

  it('applies the same field rules inside changes', () => {
    expect(
      entryEditRequestSchema.safeParse({ version: 1, changes: { email: 'nope' } }).success,
    ).toBe(false);
  });
});
