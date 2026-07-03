import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { type ReactNode, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as apiModule from '../lib/api.js';
import { useResolveConflict } from './useResolveConflict.js';

vi.mock('../lib/api.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../lib/api.js')>();
  return { ...original, apiFetch: vi.fn() };
});

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

function createWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return {
    qc,
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: qc }, children),
  };
}

describe('useResolveConflict', () => {
  beforeEach(() => {
    vi.mocked(apiModule.apiFetch).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls the resolve API with correct path and body', async () => {
    vi.mocked(apiModule.apiFetch).mockResolvedValue({ data: {} });
    const { wrapper } = createWrapper();

    const { result } = renderHook(() => useResolveConflict(), { wrapper });

    result.current.mutate({
      conflictId: 5,
      resolution: 'keep_incoming',
      updatedAt: '2026-01-01T00:00:00Z',
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(apiModule.apiFetch).toHaveBeenCalledWith(
      '/conflicts/5/resolve',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          resolution: 'keep_incoming',
          updatedAt: '2026-01-01T00:00:00Z',
        }),
      }),
    );
  });

  it('invalidates entries and conflicts on success', async () => {
    vi.mocked(apiModule.apiFetch).mockResolvedValue({ data: {} });
    const { wrapper, qc } = createWrapper();
    const spy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useResolveConflict(), { wrapper });

    result.current.mutate({
      conflictId: 1,
      resolution: 'keep_current',
      updatedAt: '2026-01-01T00:00:00Z',
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const calledKeys = spy.mock.calls.map((c) => (c[0] as { queryKey: string[] }).queryKey);
    expect(calledKeys).toContainEqual(['entries']);
    expect(calledKeys).toContainEqual(['conflicts']);
  });
});
