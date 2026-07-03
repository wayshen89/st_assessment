import { describe, expect, it } from 'vitest';

import { checkFileExtension, checkFileSize, MAX_FILE_SIZE_MB } from './upload.js';

describe('checkFileSize', () => {
  it('returns null for a file within the limit', () => {
    const file = new File(['x'], 'small.csv', { type: 'text/csv' });
    expect(checkFileSize(file)).toBeNull();
  });

  it('returns an error message for a file exceeding the limit', () => {
    const size = MAX_FILE_SIZE_MB * 1024 * 1024 + 1;
    const blob = new Blob([new ArrayBuffer(size)]);
    const file = new File([blob], 'big.csv', { type: 'text/csv' });

    const result = checkFileSize(file);
    expect(result).toContain(`${MAX_FILE_SIZE_MB}MB`);
  });

  it('returns null for a file exactly at the limit', () => {
    const size = MAX_FILE_SIZE_MB * 1024 * 1024;
    const blob = new Blob([new ArrayBuffer(size)]);
    const file = new File([blob], 'exact.csv', { type: 'text/csv' });

    expect(checkFileSize(file)).toBeNull();
  });
});

describe('checkFileExtension', () => {
  it('returns null for a .csv file', () => {
    const file = new File(['data'], 'test.csv', { type: 'text/csv' });
    expect(checkFileExtension(file)).toBeNull();
  });

  it('returns null for uppercase .CSV', () => {
    const file = new File(['data'], 'TEST.CSV', { type: 'text/csv' });
    expect(checkFileExtension(file)).toBeNull();
  });

  it('returns an error for non-csv extensions', () => {
    const file = new File(['data'], 'test.txt', { type: 'text/plain' });
    const result = checkFileExtension(file);
    expect(result).toContain('CSV');
  });

  it('returns an error for no extension', () => {
    const file = new File(['data'], 'noext', { type: '' });
    expect(checkFileExtension(file)).not.toBeNull();
  });
});
