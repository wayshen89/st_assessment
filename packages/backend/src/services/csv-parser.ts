import { ErrorCode, EXPECTED_HEADERS, MAX_ROWS, type ExpectedHeader } from '@app/shared';
import { parse } from 'csv-parse/sync';
import { ApiError } from '../errors.js';
import { logger } from '../logger.js';

export interface CsvRow {
  /**
   * Physical line in the file on which the record ends (the header is
   * line 1). For ordinary single-line records this is exactly the line a
   * human would point at; for quoted multiline records it is the record's
   * last line, which keeps subsequent numbering aligned with the file.
   */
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
 * The source data encodes newlines in `body` as the literal two characters
 * "\n". They are converted to real newlines here, at ingest, and nowhere
 * else; only the body column is touched, and the original file bytes are
 * archived with the upload batch, so the transformation stays recoverable.
 */
const decodeLiteralNewlines = (value: string): string => value.replaceAll('\\n', '\n');

interface RecordWithInfo {
  record: string[];
  info: { lines: number };
}

const decodeUtf8Strict = (file: Buffer): string => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(file);
  } catch {
    throw new ApiError(400, ErrorCode.INVALID_CSV, 'The file is not valid UTF-8 text');
  }
};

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
 * Parse an uploaded CSV file: enforce UTF-8, strip the BOM, apply RFC 4180
 * quoting rules, validate the header, and decode literal newline sequences
 * in body. Structural problems with the whole file throw; per-row
 * field-count problems are collected so later validation can report every
 * broken row at once.
 */
export const parseCsv = (file: Buffer): ParsedCsv => {
  const text = decodeUtf8Strict(file);

  let records: RecordWithInfo[];
  try {
    records = parse(text, {
      bom: true,
      relax_column_count: true,
      skip_empty_lines: true,
      info: true,
    }) as unknown as RecordWithInfo[];
  } catch (error) {
    logger.warn({ err: error }, 'rejected a file csv-parse could not read');
    throw new ApiError(400, ErrorCode.INVALID_CSV, 'The file could not be parsed as CSV');
  }

  if (records.length === 0) {
    throw new ApiError(400, ErrorCode.INVALID_CSV, 'The file is empty');
  }

  const [header, ...dataRows] = records;
  validateHeader(header?.record ?? []);

  if (dataRows.length === 0) {
    throw new ApiError(400, ErrorCode.INVALID_CSV, 'The file has a header but no data rows');
  }

  if (dataRows.length > MAX_ROWS) {
    throw new ApiError(
      400,
      ErrorCode.INVALID_CSV,
      `The file has ${dataRows.length} data rows; the maximum is ${MAX_ROWS}`,
    );
  }

  const rows: CsvRow[] = [];
  const structuralErrors: StructuralRowError[] = [];

  for (const { record, info } of dataRows) {
    const rowNumber = info.lines;
    if (record.length !== EXPECTED_HEADERS.length) {
      structuralErrors.push({
        rowNumber,
        message: `Expected ${EXPECTED_HEADERS.length} fields but got ${record.length}`,
        rawRow: record,
      });
      continue;
    }

    const values = Object.fromEntries(
      EXPECTED_HEADERS.map((column, columnIndex) => {
        const raw = record[columnIndex] ?? '';
        return [column, column === 'body' ? decodeLiteralNewlines(raw) : raw];
      }),
    ) as Record<ExpectedHeader, string>;
    rows.push({ rowNumber, values });
  }

  return { rows, structuralErrors };
};
