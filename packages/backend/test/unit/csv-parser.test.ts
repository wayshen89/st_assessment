import { readFileSync } from 'node:fs';
import { ErrorCode, MAX_ROWS } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/errors.js';
import { parseCsv } from '../../src/services/csv-parser.js';

const SAMPLE_CSV = readFileSync(new URL('../../../../data/data.csv', import.meta.url));
const STRESS_CSV = readFileSync(new URL('../fixtures/stress.csv', import.meta.url));

const csv = (text: string): Buffer => Buffer.from(text, 'utf8');

describe('parseCsv', () => {
  it('parses the provided 500-row sample file, BOM and all', () => {
    const result = parseCsv(SAMPLE_CSV);

    expect(result.rows).toHaveLength(500);
    expect(result.structuralErrors).toHaveLength(0);
    expect(result.rows[0]?.values).toMatchObject({
      postId: '1',
      id: '1',
      email: 'Eliseo@gardner.biz',
    });
  });

  it('strips a UTF-8 BOM so the first header is read as postId', () => {
    const bom = Buffer.from([0xef, 0xbb, 0xbf]);
    const body = csv('postId,id,name,email,body\n1,1,n,a@b.co,text\n');

    const result = parseCsv(Buffer.concat([bom, body]));

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.values.postId).toBe('1');
  });

  describe('RFC 4180 quoting (stress fixture)', () => {
    const rows = parseCsv(STRESS_CSV).rows;

    it('keeps a comma inside a quoted field', () => {
      expect(rows[0]?.values.name).toBe('Smith, John');
    });

    it('unescapes doubled quotes', () => {
      expect(rows[0]?.values.body).toBe('He said "hello, world" and left');
      expect(rows[2]?.values.name).toBe('quoted "nick" name');
    });

    it('keeps a real newline inside a quoted field', () => {
      expect(rows[1]?.values.body).toBe('line one\nline two, still row two');
    });

    it('handles commas, quotes, and newlines mixed in one field', () => {
      expect(rows[3]?.values.body).toBe('comma, "quotes", and\na newline all in one field');
    });

    it('parses all four data rows', () => {
      expect(rows).toHaveLength(4);
    });
  });

  it('converts literal backslash-n sequences to real newlines (single conversion point)', () => {
    const result = parseCsv(csv('postId,id,name,email,body\n1,1,n,a@b.co,tempora\\nquo\n'));

    expect(result.rows[0]?.values.body).toBe('tempora\nquo');
  });

  it('converts literal backslash-n inside quoted fields too', () => {
    const result = parseCsv(csv('postId,id,name,email,body\n1,1,n,a@b.co,"first\\nsecond, part"\n'));

    expect(result.rows[0]?.values.body).toBe('first\nsecond, part');
  });

  it('handles CRLF line endings', () => {
    const result = parseCsv(csv('postId,id,name,email,body\r\n1,1,n,a@b.co,text\r\n'));

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.values.body).toBe('text');
  });

  it('numbers data rows starting at 2 (header is line 1)', () => {
    const result = parseCsv(csv('postId,id,name,email,body\n1,1,n,a@b.co,x\n2,2,m,c@d.co,y\n'));

    expect(result.rows.map((row) => row.rowNumber)).toEqual([2, 3]);
  });

  it('keeps row numbers aligned with physical lines across multiline quoted fields', () => {
    const result = parseCsv(
      csv('postId,id,name,email,body\n1,1,n,a@b.co,"first\nsecond"\n2,2,m,c@d.co,y\n'),
    );

    // The two-line record ends on line 3; the next record sits on line 4.
    expect(result.rows.map((row) => row.rowNumber)).toEqual([3, 4]);
  });

  it('keeps row numbers aligned with physical lines when blank lines are skipped', () => {
    const result = parseCsv(csv('postId,id,name,email,body\n\n1,1,n,a@b.co,x\n2,2,m,c@d.co,y\n'));

    // The blank line after the header is skipped as a record but still
    // occupies line 2, so the data rows sit on lines 3 and 4.
    expect(result.rows.map((row) => row.rowNumber)).toEqual([3, 4]);
  });

  it('rejects a file that is not valid UTF-8', () => {
    const latin1 = Buffer.from('postId,id,name,email,body\n1,1,Jos\xe9,a@b.co,x\n', 'latin1');

    try {
      parseCsv(latin1);
      expect.unreachable('should have thrown');
    } catch (error) {
      expect((error as ApiError).code).toBe(ErrorCode.INVALID_CSV);
      expect((error as ApiError).message).toContain('UTF-8');
    }
  });

  it('rejects a file with more data rows than the cap', () => {
    const rows = Array.from({ length: MAX_ROWS + 1 }, (_, i) => `1,${i + 1},n,a@b.co,x`);
    const oversized = csv(`postId,id,name,email,body\n${rows.join('\n')}\n`);

    try {
      parseCsv(oversized);
      expect.unreachable('should have thrown');
    } catch (error) {
      expect((error as ApiError).code).toBe(ErrorCode.INVALID_CSV);
      expect((error as ApiError).message).toContain(String(MAX_ROWS));
    }
  });

  it('rejects an empty file', () => {
    expect(() => parseCsv(csv(''))).toThrowError(ApiError);
    try {
      parseCsv(csv(''));
    } catch (error) {
      expect((error as ApiError).code).toBe(ErrorCode.INVALID_CSV);
      expect((error as ApiError).status).toBe(400);
    }
  });

  it('rejects a file with a header but no data rows', () => {
    try {
      parseCsv(csv('postId,id,name,email,body\n'));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect((error as ApiError).code).toBe(ErrorCode.INVALID_CSV);
      expect((error as ApiError).message).toContain('no data rows');
    }
  });

  it('rejects a header missing one column, naming it', () => {
    try {
      parseCsv(csv('postId,id,name,email\n1,1,n,a@b.co\n'));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect((error as ApiError).code).toBe(ErrorCode.MISSING_COLUMN);
      expect((error as ApiError).message).toBe('Missing column: body');
    }
  });

  it('names every missing column when several are absent', () => {
    try {
      parseCsv(csv('postId,id\n1,1\n'));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect((error as ApiError).code).toBe(ErrorCode.MISSING_COLUMN);
      expect((error as ApiError).message).toBe('Missing columns: name, email, body');
    }
  });

  it('rejects a renamed text file with no CSV structure', () => {
    try {
      parseCsv(csv('just some prose that is definitely not a csv file'));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect([ErrorCode.INVALID_CSV, ErrorCode.MISSING_COLUMN]).toContain((error as ApiError).code);
    }
  });

  it('rejects extra unexpected columns', () => {
    try {
      parseCsv(csv('postId,id,name,email,body,extra\n1,1,n,a@b.co,x,boom\n'));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect((error as ApiError).code).toBe(ErrorCode.INVALID_CSV);
      expect((error as ApiError).message).toContain('extra');
    }
  });

  it('reports rows with the wrong field count as structural errors, keeping good rows', () => {
    const result = parseCsv(
      csv('postId,id,name,email,body\n1,1,n,a@b.co,x\n2,2,short-row\n3,3,m,c@d.co,y\n'),
    );

    expect(result.rows.map((row) => row.rowNumber)).toEqual([2, 4]);
    expect(result.structuralErrors).toHaveLength(1);
    expect(result.structuralErrors[0]).toMatchObject({ rowNumber: 3 });
    expect(result.structuralErrors[0]?.message).toContain('3');
  });

  it('rejects binary garbage as invalid CSV', () => {
    const garbage = Buffer.from([0x00, 0xff, 0x13, 0x37, 0x00, 0x22, 0x22, 0x0a, 0x22]);

    expect(() => parseCsv(garbage)).toThrowError(ApiError);
  });
});
