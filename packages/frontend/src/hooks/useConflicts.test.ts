import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';

import { useConflicts } from './useConflicts.js';

const mockFetch = vi.fn();

function createWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: qc }, children);
  return { wrapper };
}

describe('useConflicts', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches from /api/conflicts and returns the data', async () => {
    const conflicts = [
      { id: 1, entryId: 5, entryVersion: 1, oldValues: {}, newValues: {}, fieldDiffs: [], updatedAt: '', createdAt: '' },
    ];
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: conflicts }),
    });

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useConflicts(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const calledUrl = mockFetch.mock.calls[0]![0] as string;
    expect(calledUrl).toBe('/api/conflicts');
    expect((result.current.data as { data: unknown[] }).data).toEqual(conflicts);
  });

  it('surfaces fetch errors as query errors', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
      json: () => Promise.resolve({ error: { code: 'INTERNAL', message: 'boom' } }),
    });

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useConflicts(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeDefined();
  });
});
