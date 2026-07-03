import { renderHook, act } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

import type { ConnectionStatus } from './useSocket.js';

const mockSocket = {
  on: vi.fn(),
  off: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
  removeAllListeners: vi.fn(),
  id: 'test-socket-id',
};

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => mockSocket),
}));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({
    invalidateQueries: vi.fn(),
  }),
}));

describe('useSocket', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts in connecting state and connects the socket', async () => {
    const { useSocket } = await import('./useSocket.js');
    const { result } = renderHook(() => useSocket());

    expect(result.current.status).toBe('connecting');
    expect(mockSocket.connect).toHaveBeenCalled();
  });

  it('transitions to connected on connect event', async () => {
    const { useSocket } = await import('./useSocket.js');
    const { result } = renderHook(() => useSocket());

    const connectHandler = mockSocket.on.mock.calls.find(
      (call: unknown[]) => call[0] === 'connect',
    )?.[1] as (() => void) | undefined;

    act(() => {
      connectHandler?.();
    });

    expect(result.current.status).toBe('connected' as ConnectionStatus);
  });

  it('transitions to disconnected on disconnect event', async () => {
    const { useSocket } = await import('./useSocket.js');
    const { result } = renderHook(() => useSocket());

    const disconnectHandler = mockSocket.on.mock.calls.find(
      (call: unknown[]) => call[0] === 'disconnect',
    )?.[1] as (() => void) | undefined;

    act(() => {
      disconnectHandler?.();
    });

    expect(result.current.status).toBe('disconnected' as ConnectionStatus);
  });
});
