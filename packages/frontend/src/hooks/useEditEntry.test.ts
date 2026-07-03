import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';

import { useEditEntry } from './useEditEntry.js';

const mockFetch = vi.fn();

function createWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = vi.spyOn(qc, 'invalidateQueries');
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: qc }, children);
  return { wrapper, invalidate };
}

describe('useEditEntry', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends PATCH with version, changes, and X-Socket-Id header', async () => {
    const entry = { id: 7, postId: 1, name: 'Edited', email: 'a@b.c', body: 'b', version: 2, updatedAt: '' };
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: entry }),
    });

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useEditEntry(), { wrapper });

    await act(async () => {
      result.current.mutate({
        id: 7,
        version: 1,
        changes: { name: 'Edited' },
        socketId: 'sock-123',
      });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/entries/7');
    expect(init.method).toBe('PATCH');

    const body = JSON.parse(init.body as string);
    expect(body.version).toBe(1);
    expect(body.changes).toEqual({ name: 'Edited' });

    const headers = init.headers as Record<string, string>;
    expect(headers['X-Socket-Id']).toBe('sock-123');
  });

  it('invalidates entries cache on success', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: {} }),
    });

    const { wrapper, invalidate } = createWrapper();
    const { result } = renderHook(() => useEditEntry(), { wrapper });

    await act(async () => {
      result.current.mutate({ id: 1, version: 1, changes: { name: 'X' } });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['entries'] });
  });

  it('omits X-Socket-Id header when socketId is not provided', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: {} }),
    });

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useEditEntry(), { wrapper });

    await act(async () => {
      result.current.mutate({ id: 1, version: 1, changes: { name: 'X' } });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const headers = (mockFetch.mock.calls[0] as [string, RequestInit])[1].headers as Record<string, string>;
    expect(headers['X-Socket-Id']).toBeUndefined();
  });
});
