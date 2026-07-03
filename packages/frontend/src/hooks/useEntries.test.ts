import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';

import { useEntries } from './useEntries.js';

const mockFetch = vi.fn();

function createWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: qc }, children);
  return { wrapper, qc };
}

describe('useEntries', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches entries with correct page and limit params', async () => {
    const responseBody = { data: [], meta: { page: 1, limit: 25, total: 0 } };
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(responseBody),
    });

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useEntries({ page: 2, limit: 50 }), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const calledUrl = mockFetch.mock.calls[0]![0] as string;
    expect(calledUrl).toContain('/api/entries');
    expect(calledUrl).toContain('page=2');
    expect(calledUrl).toContain('limit=50');
    expect(calledUrl).not.toContain('q=');
  });

  it('includes the search query as the q param', async () => {
    const responseBody = { data: [], meta: { page: 1, limit: 25, total: 0 } };
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(responseBody),
    });

    const { wrapper } = createWrapper();
    const { result } = renderHook(
      () => useEntries({ page: 1, limit: 25, search: 'Eliseo' }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const calledUrl = mockFetch.mock.calls[0]![0] as string;
    expect(calledUrl).toContain('q=Eliseo');
  });

  it('omits q param when search is empty', async () => {
    const responseBody = { data: [], meta: { page: 1, limit: 25, total: 0 } };
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(responseBody),
    });

    const { wrapper } = createWrapper();
    const { result } = renderHook(
      () => useEntries({ page: 1, limit: 25, search: '' }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const calledUrl = mockFetch.mock.calls[0]![0] as string;
    expect(calledUrl).not.toContain('q=');
  });
});
