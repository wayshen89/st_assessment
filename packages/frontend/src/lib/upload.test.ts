import { describe, expect, it } from 'vitest';

import { checkFileSize, MAX_FILE_SIZE_MB } from './upload.js';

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
