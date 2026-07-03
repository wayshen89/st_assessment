import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, apiFetch } from './api.js';

describe('apiFetch', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns parsed JSON on success', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ data: [1, 2, 3] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await apiFetch<{ data: number[] }>('/entries');
    expect(result).toEqual({ data: [1, 2, 3] });
    expect(fetch).toHaveBeenCalledWith(
      '/api/entries',
      expect.objectContaining({
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
        }),
      }),
    );
  });

  it('throws ApiError with code and message from error body', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: 'VALIDATION_ERROR', message: 'bad row 3' },
        }),
        { status: 400 },
      ),
    );

    const err = await apiFetch('/upload').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(400);
    expect((err as ApiError).code).toBe('VALIDATION_ERROR');
    expect((err as ApiError).message).toBe('bad row 3');
  });

  it('falls back to statusText when body is unparseable', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response('not json', {
        status: 500,
        statusText: 'Internal Server Error',
      }),
    );

    const err = await apiFetch('/health').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(500);
    expect((err as ApiError).code).toBe('UNKNOWN');
    expect((err as ApiError).message).toBe('Internal Server Error');
  });
});
