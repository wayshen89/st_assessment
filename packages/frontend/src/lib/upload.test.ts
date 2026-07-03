import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

import { ApiError } from './api.js';
import {
  checkFileExtension,
  checkFileSize,
  MAX_FILE_SIZE_MB,
  uploadFile,
  UploadApiError,
} from './upload.js';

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

class MockXHR {
  status = 0;
  responseText = '';
  timeout = 0;
  upload = { onprogress: null as ((e: Partial<ProgressEvent>) => void) | null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  headers: Record<string, string> = {};
  sentBody: FormData | null = null;
  openArgs: unknown[] = [];

  open(...args: unknown[]) {
    this.openArgs = args;
  }
  setRequestHeader(key: string, value: string) {
    this.headers[key] = value;
  }
  send(body: FormData) {
    this.sentBody = body;
  }
  abort() {
    this.onabort?.();
  }
}

describe('uploadFile', () => {
  let mockXhr: MockXHR;

  beforeEach(() => {
    mockXhr = new MockXHR();
    vi.stubGlobal('XMLHttpRequest', vi.fn(() => mockXhr));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves with the parsed result on a 201 response', async () => {
    const file = new File(['data'], 'test.csv');
    const { promise } = uploadFile(file);

    mockXhr.status = 201;
    mockXhr.responseText = JSON.stringify({
      status: 'completed',
      batchId: 1,
      imported: 500,
      unchanged: 0,
      conflicts: [],
    });
    mockXhr.onload?.();

    const result = await promise;
    expect(result.imported).toBe(500);
    expect(result.status).toBe('completed');
  });

  it('rejects with UploadApiError on a 400 response', async () => {
    const file = new File(['data'], 'test.csv');
    const { promise } = uploadFile(file);

    mockXhr.status = 400;
    mockXhr.responseText = JSON.stringify({
      error: {
        code: 'VALIDATION_ERROR',
        message: '2 rows have validation errors',
        errors: [{ rowNumber: 3, field: 'email', code: 'VALIDATION_ERROR', message: 'Invalid email' }],
        totalErrors: 2,
      },
    });
    mockXhr.onload?.();

    await expect(promise).rejects.toThrow(UploadApiError);
    try {
      await promise;
    } catch (err) {
      const e = err as UploadApiError;
      expect(e.code).toBe('VALIDATION_ERROR');
      expect(e.errors).toHaveLength(1);
      expect(e.totalErrors).toBe(2);
    }
  });

  it('sends X-Socket-Id header when socketId is provided', () => {
    const file = new File(['data'], 'test.csv');
    uploadFile(file, { socketId: 'abc-123' });

    expect(mockXhr.headers['X-Socket-Id']).toBe('abc-123');
  });

  it('calls onProgress with percentage during upload', () => {
    const onProgress = vi.fn();
    const file = new File(['data'], 'test.csv');
    uploadFile(file, { onProgress });

    mockXhr.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 });

    expect(onProgress).toHaveBeenCalledWith(50);
  });

  it('rejects with NETWORK_ERROR on xhr.onerror', async () => {
    const file = new File(['data'], 'test.csv');
    const { promise } = uploadFile(file);

    mockXhr.onerror?.();

    await expect(promise).rejects.toThrow(ApiError);
    try {
      await promise;
    } catch (err) {
      expect((err as ApiError).code).toBe('NETWORK_ERROR');
    }
  });

  it('rejects with TIMEOUT on xhr.ontimeout', async () => {
    const file = new File(['data'], 'test.csv');
    const { promise } = uploadFile(file);

    mockXhr.ontimeout?.();

    await expect(promise).rejects.toThrow(ApiError);
    try {
      await promise;
    } catch (err) {
      expect((err as ApiError).code).toBe('TIMEOUT');
    }
  });

  it('rejects with ABORTED when abort() is called', async () => {
    const file = new File(['data'], 'test.csv');
    const { promise, abort } = uploadFile(file);

    abort();

    await expect(promise).rejects.toThrow(ApiError);
    try {
      await promise;
    } catch (err) {
      expect((err as ApiError).code).toBe('ABORTED');
    }
  });

  it('handles unparseable response body gracefully', async () => {
    const file = new File(['data'], 'test.csv');
    const { promise } = uploadFile(file);

    mockXhr.status = 200;
    mockXhr.responseText = 'not json';
    mockXhr.onload?.();

    await expect(promise).rejects.toThrow(ApiError);
  });
});
