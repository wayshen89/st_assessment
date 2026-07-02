import { ErrorCode } from '@app/shared';
import { describe, expect, it } from 'vitest';
import type { ParsedCsv } from '../../src/services/csv-parser.js';
import { validateRows } from '../../src/services/validation.js';

const makeRow = (
  rowNumber: number,
  overrides: Partial<Record<'postId' | 'id' | 'name' | 'email' | 'body', string>> = {},
) => ({
  rowNumber,
  values: {
    postId: String(Math.ceil((rowNumber - 1) / 5)),
    id: String(rowNumber - 1),
    name: `name ${rowNumber}`,
    email: `user${rowNumber}@example.com`,
    body: `body ${rowNumber}`,
    ...overrides,
  },
});

const parsed = (rows: ReturnType<typeof makeRow>[], structuralErrors: ParsedCsv['structuralErrors'] = []): ParsedCsv => ({
  rows,
  structuralErrors,
});

describe('validateRows', () => {
  it('passes a clean batch through with zero errors', () => {
    const result = validateRows(parsed([makeRow(2), makeRow(3), makeRow(4)]));

    expect(result.errors).toHaveLength(0);
    expect(result.validRows).toHaveLength(3);
    expect(result.validRows[0]?.entry).toEqual({
      postId: 1,
      id: 1,
      name: 'name 2',
      email: 'user2@example.com',
      body: 'body 2',
    });
  });

  it('collects every schema error with row number and field instead of failing fast', () => {
    const rows = [
      makeRow(2),
      makeRow(3, { email: 'not-an-email' }),
      makeRow(4),
      makeRow(5, { postId: 'abc' }),
      makeRow(6),
    ];

    const result = validateRows(parsed(rows));

    expect(result.errors).toHaveLength(2);
    expect(result.errors[0]).toMatchObject({
      rowNumber: 3,
      field: 'email',
      code: ErrorCode.VALIDATION_ERROR,
    });
    expect(result.errors[1]).toMatchObject({
      rowNumber: 5,
      field: 'postId',
      code: ErrorCode.VALIDATION_ERROR,
    });
    expect(result.validRows).toHaveLength(3);
  });

  it('validates 500 rows and reports exactly the 2 broken ones', () => {
    const rows = Array.from({ length: 500 }, (_, i) => makeRow(i + 2));
    rows[41] = makeRow(43, { email: 'broken@' });
    rows[307] = makeRow(309, { id: '-9' });

    const result = validateRows(parsed(rows));

    expect(result.validRows).toHaveLength(498);
    expect(result.errors).toHaveLength(2);
    expect(result.errors.map((e) => e.rowNumber)).toEqual([43, 309]);
    expect(result.errors.map((e) => e.field)).toEqual(['email', 'id']);
  });

  it('reports duplicate ids naming both affected rows', () => {
    const rows = [makeRow(2), makeRow(3, { id: '1' }), makeRow(4)];

    const result = validateRows(parsed(rows));

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ code: ErrorCode.DUPLICATE_ID, field: 'id' });
    expect(result.errors[0]?.message).toContain('rows 2 and 3');
    expect(result.errors[0]?.message).toContain('id 1');
    expect(result.validRows).toHaveLength(1);
  });

  it('detects duplicates after numeric normalization, so 007 equals 7', () => {
    const rows = [makeRow(2, { id: '007' }), makeRow(3, { id: '7' })];

    const result = validateRows(parsed(rows));

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.code).toBe(ErrorCode.DUPLICATE_ID);
  });

  it('folds structural (field-count) errors into the same error list', () => {
    const result = validateRows(
      parsed(
        [makeRow(2)],
        [{ rowNumber: 3, message: 'Expected 5 fields but got 3', rawRow: ['2', '2', 'x'] }],
      ),
    );

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ rowNumber: 3, code: ErrorCode.VALIDATION_ERROR });
    expect(result.errors[0]?.message).toContain('Expected 5 fields');
  });

  it('orders mixed errors by row number', () => {
    const result = validateRows(
      parsed(
        [makeRow(2), makeRow(4, { email: 'bad' })],
        [{ rowNumber: 3, message: 'Expected 5 fields but got 2', rawRow: ['1', 'x'] }],
      ),
    );

    expect(result.errors.map((e) => e.rowNumber)).toEqual([3, 4]);
  });

  it('keeps formula-looking values exactly as uploaded in the rows headed for the db', () => {
    const rows = [makeRow(2, { name: '=SUM(1+1)', body: '@here +1 -now' })];

    const result = validateRows(parsed(rows));

    expect(result.errors).toHaveLength(0);
    expect(result.validRows[0]?.entry.name).toBe('=SUM(1+1)');
    expect(result.validRows[0]?.entry.body).toBe('@here +1 -now');
  });

  it('reports several issues on the same row as separate errors', () => {
    const rows = [makeRow(2, { email: 'nope', name: '' })];

    const result = validateRows(parsed(rows));

    expect(result.errors.length).toBeGreaterThanOrEqual(2);
    expect(result.errors.every((e) => e.rowNumber === 2)).toBe(true);
    expect(result.errors.map((e) => e.field)).toContain('email');
    expect(result.errors.map((e) => e.field)).toContain('name');
  });
});
