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
    const onConnect = () => {
      if (wasConnectedRef.current) {
        qc.invalidateQueries({ queryKey: ['entries'] });
        qc.invalidateQueries({ queryKey: ['conflicts'] });
      }
      wasConnectedRef.current = true;
      setStatus('connected');
    };

    const onDisconnect = () => {
      setStatus('disconnected');
    };

    const onReconnectAttempt = () => {
      setStatus('connecting');
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.io.on('reconnect_attempt', onReconnectAttempt);

    socket.connect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.io.off('reconnect_attempt', onReconnectAttempt);
      socket.disconnect();
    };
  }, [socket, qc]);

  return { socket, status };
}
