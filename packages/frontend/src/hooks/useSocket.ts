import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';

export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected';

export function useSocket() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const wasConnectedRef = useRef(false);

  const socket: Socket = useMemo(
    () =>
      io({
        autoConnect: false,
        transports: ['websocket', 'polling'],
      }),
    [],
  );

  useEffect(() => {
    socket.on('connect', () => {
      if (wasConnectedRef.current) {
        qc.invalidateQueries({ queryKey: ['entries'] });
        qc.invalidateQueries({ queryKey: ['conflicts'] });
      }
      wasConnectedRef.current = true;
      setStatus('connected');
    });

    socket.on('disconnect', () => {
      setStatus('disconnected');
    });

    socket.on('reconnect_attempt', () => {
      setStatus('connecting');
    });

    socket.connect();

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [socket, qc]);

  return { socket, status };
}
