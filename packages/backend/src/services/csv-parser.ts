import { ErrorCode, EXPECTED_HEADERS, type ExpectedHeader } from '@app/shared';
import { parse } from 'csv-parse/sync';
import { ApiError } from '../errors.js';

export interface CsvRow {
  /** 1-based line number as a human would count it; the header is line 1. */
  rowNumber: number;
  values: Record<ExpectedHeader, string>;
}

export interface StructuralRowError {
  rowNumber: number;
  message: string;
  rawRow: string[];
}

export interface ParsedCsv {
  rows: CsvRow[];
  /** Rows with the wrong field count; validation reports them alongside schema errors. */
  structuralErrors: StructuralRowError[];
}

/**
 * The source data encodes newlines as the literal two characters "\n".
 * They are converted to real newlines here, at ingest, and nowhere else;
 * the original file bytes are archived with the upload batch, so the
 * transformation stays recoverable.
 */
const decodeLiteralNewlines = (value: string): string => value.replaceAll('\\n', '\n');

const validateHeader = (header: string[]): void => {
  const missing = EXPECTED_HEADERS.filter((expected) => !header.includes(expected));
  if (missing.length > 0) {
    const label = missing.length === 1 ? 'column' : 'columns';
    throw new ApiError(400, ErrorCode.MISSING_COLUMN, `Missing ${label}: ${missing.join(', ')}`);
  }

  const unexpected = header.filter(
    (actual) => !EXPECTED_HEADERS.includes(actual as ExpectedHeader),
  );
  if (unexpected.length > 0) {
    throw new ApiError(
      400,
      ErrorCode.INVALID_CSV,
      `Unexpected column(s): ${unexpected.join(', ')}`,
    );
  }

  const isCanonicalOrder =
    header.length === EXPECTED_HEADERS.length &&
    EXPECTED_HEADERS.every((expected, index) => header[index] === expected);
  if (!isCanonicalOrder) {
    throw new ApiError(
      400,
      ErrorCode.INVALID_CSV,
      `Header must be exactly: ${EXPECTED_HEADERS.join(',')}`,
    );
  }
};

/**
 * Parse an uploaded CSV file: strip the BOM, apply RFC 4180 quoting rules,
 * validate the header, and decode literal newline sequences. Structural
 * problems with the whole file throw; per-row field-count problems are
 * collected so later validation can report every broken row at once.
 */
export const parseCsv = (file: Buffer): ParsedCsv => {
  let records: string[][];
  try {
    records = parse(file, {
      bom: true,
      relax_column_count: true,
      skip_empty_lines: true,
    }) as string[][];
  } catch {
    throw new ApiError(400, ErrorCode.INVALID_CSV, 'The file could not be parsed as CSV');
  }

  if (records.length === 0) {
    throw new ApiError(400, ErrorCode.INVALID_CSV, 'The file is empty');
  }

  const [header, ...dataRows] = records;
  validateHeader(header ?? []);

  if (dataRows.length === 0) {
    throw new ApiError(400, ErrorCode.INVALID_CSV, 'The file has a header but no data rows');
  }

  const rows: CsvRow[] = [];
  const structuralErrors: StructuralRowError[] = [];

  dataRows.forEach((record, index) => {
    const rowNumber = index + 2;
    if (record.length !== EXPECTED_HEADERS.length) {
      structuralErrors.push({
        rowNumber,
        message: `Expected ${EXPECTED_HEADERS.length} fields but got ${record.length}`,
        rawRow: record,
      });
      return;
    }

    const values = Object.fromEntries(
      EXPECTED_HEADERS.map((column, columnIndex) => [
        column,
        decodeLiteralNewlines(record[columnIndex] ?? ''),
      ]),
    ) as Record<ExpectedHeader, string>;
    rows.push({ rowNumber, values });
  });

  return { rows, structuralErrors };
};
