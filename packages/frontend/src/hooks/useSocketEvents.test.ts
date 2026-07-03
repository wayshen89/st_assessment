import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import React from 'react';

import { useSocketEvents } from './useSocketEvents.js';

function createWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(qc, 'invalidateQueries');
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: qc }, children);
  return { wrapper, invalidate };
}

function createMockSocket() {
  const handlers = new Map<string, Function>();
  return {
    on: vi.fn((event: string, handler: Function) => {
      handlers.set(event, handler);
    }),
    off: vi.fn(),
    emit: (event: string, payload?: unknown) => {
      handlers.get(event)?.(payload);
    },
    handlers,
  };
}

describe('useSocketEvents', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('subscribes to the three dataset events on mount', () => {
    const { wrapper } = createWrapper();
    const socket = createMockSocket();

    renderHook(() => useSocketEvents(socket as never), { wrapper });

    const subscribed = socket.on.mock.calls.map((c: unknown[]) => c[0]);
    expect(subscribed).toContain('dataset:changed');
    expect(subscribed).toContain('dataset:conflict');
    expect(subscribed).toContain('dataset:resolved');
  });

  it('unsubscribes from all events on unmount', () => {
    const { wrapper } = createWrapper();
    const socket = createMockSocket();

    const { unmount } = renderHook(() => useSocketEvents(socket as never), { wrapper });
    unmount();

    const unsubscribed = socket.off.mock.calls.map((c: unknown[]) => c[0]);
    expect(unsubscribed).toContain('dataset:changed');
    expect(unsubscribed).toContain('dataset:conflict');
    expect(unsubscribed).toContain('dataset:resolved');
  });

  it('invalidates entries on dataset:changed', () => {
    const { wrapper, invalidate } = createWrapper();
    const socket = createMockSocket();

    renderHook(() => useSocketEvents(socket as never), { wrapper });
    socket.emit('dataset:changed', { type: 'upload' });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['entries'] });
  });

  it('invalidates conflicts on dataset:conflict', () => {
    const { wrapper, invalidate } = createWrapper();
    const socket = createMockSocket();

    renderHook(() => useSocketEvents(socket as never), { wrapper });
    socket.emit('dataset:conflict', { conflicts: [] });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['conflicts'] });
  });

  it('invalidates both entries and conflicts on dataset:resolved', () => {
    const { wrapper, invalidate } = createWrapper();
    const socket = createMockSocket();

    renderHook(() => useSocketEvents(socket as never), { wrapper });
    socket.emit('dataset:resolved', { conflictId: 1, entryId: 1, resolution: 'keep_current' });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['entries'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['conflicts'] });
  });

  it('does nothing when socket is null', () => {
    const { wrapper, invalidate } = createWrapper();

    renderHook(() => useSocketEvents(null), { wrapper });

    expect(invalidate).not.toHaveBeenCalled();
  });
});
