import { ErrorCode, entryRowSchema, type EntryRow } from '@app/shared';
import type { ParsedCsv } from './csv-parser.js';

/**
 * One shape for the offending-row snapshot regardless of where the error
 * came from, discriminated by `kind`, so error report consumers never have
 * to guess what they are looking at.
 */
export type OffendingRow =
  | { kind: 'structural'; fields: string[] }
  | { kind: 'schema'; values: Record<string, string> }
  | { kind: 'duplicate_id'; entries: EntryRow[] };

export interface RowValidationError {
  rowNumber: number;
  /** All rows involved when one error spans several (duplicate ids). */
  rowNumbers?: number[];
  field?: string;
  code: typeof ErrorCode.VALIDATION_ERROR | typeof ErrorCode.DUPLICATE_ID;
  message: string;
  rawRow: OffendingRow;
}

export interface ValidatedRow {
  rowNumber: number;
  entry: EntryRow;
}

export interface ValidationResult {
  validRows: ValidatedRow[];
  errors: RowValidationError[];
}

/**
 * Full up-front validation: every row is checked against the shared schema
 * and every problem is collected — schema violations, wrong field counts,
 * and in-file duplicate ids — so one upload attempt reports the complete
 * picture instead of stopping at the first broken row. Values are never
 * rewritten on the way through.
 *
 * Duplicate detection runs on the parsed numeric ids (after "007" has
 * become 7), not on the raw strings.
 */
export const validateRows = (parsed: ParsedCsv): ValidationResult => {
  const errors: RowValidationError[] = parsed.structuralErrors.map((structural) => ({
    rowNumber: structural.rowNumber,
    code: ErrorCode.VALIDATION_ERROR,
    message: structural.message,
    rawRow: { kind: 'structural', fields: structural.rawRow },
  }));

  const schemaPassed: ValidatedRow[] = [];
  for (const row of parsed.rows) {
    const result = entryRowSchema.safeParse(row.values);
    if (result.success) {
      schemaPassed.push({ rowNumber: row.rowNumber, entry: result.data });
      continue;
    }
    for (const issue of result.error.issues) {
      errors.push({
        rowNumber: row.rowNumber,
        field: issue.path.map(String).join('.') || undefined,
        code: ErrorCode.VALIDATION_ERROR,
        message: issue.message,
        rawRow: { kind: 'schema', values: row.values },
      });
    }
  }

  const rowsById = new Map<number, ValidatedRow[]>();
  for (const row of schemaPassed) {
    const bucket = rowsById.get(row.entry.id) ?? [];
    bucket.push(row);
    rowsById.set(row.entry.id, bucket);
  }

  const validRows: ValidatedRow[] = [];
  for (const [id, bucket] of rowsById) {
    if (bucket.length === 1) {
      validRows.push(bucket[0] as ValidatedRow);
      continue;
    }
    const rowNumbers = bucket.map((row) => row.rowNumber);
    errors.push({
      rowNumber: rowNumbers[0] as number,
      rowNumbers,
      field: 'id',
      code: ErrorCode.DUPLICATE_ID,
      message: `Duplicate id ${id} in rows ${formatRowList(rowNumbers)}`,
      rawRow: { kind: 'duplicate_id', entries: bucket.map((row) => row.entry) },
    });
  }

  validRows.sort((a, b) => a.rowNumber - b.rowNumber);
  errors.sort((a, b) => a.rowNumber - b.rowNumber);

  return { validRows, errors };
};

const formatRowList = (rowNumbers: number[]): string => {
  if (rowNumbers.length === 2) {
    return `${rowNumbers[0]} and ${rowNumbers[1]}`;
  }
  return rowNumbers.join(', ');
};
