import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { Socket } from 'socket.io-client';
import { toast } from 'sonner';

import type { UploadConflict } from '../lib/upload.js';

interface DatasetChangedPayload {
  type: string;
  [key: string]: unknown;
}

interface DatasetConflictPayload {
  conflicts: UploadConflict[];
}

interface DatasetResolvedPayload {
  conflictId: number;
  entryId: number;
  resolution: string;
}

export function useSocketEvents(socket: Socket | null) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!socket) return;

    const onChanged = (_payload: DatasetChangedPayload) => {
      qc.invalidateQueries({ queryKey: ['entries'] });
    };

    const onConflict = (_payload: DatasetConflictPayload) => {
      qc.invalidateQueries({ queryKey: ['conflicts'] });
      toast.info('New conflicts detected from another session');
    };

    const onResolved = (_payload: DatasetResolvedPayload) => {
      qc.invalidateQueries({ queryKey: ['entries'] });
      qc.invalidateQueries({ queryKey: ['conflicts'] });
    };

    socket.on('dataset:changed', onChanged);
    socket.on('dataset:conflict', onConflict);
    socket.on('dataset:resolved', onResolved);

    return () => {
      socket.off('dataset:changed', onChanged);
      socket.off('dataset:conflict', onConflict);
      socket.off('dataset:resolved', onResolved);
    };
  }, [socket, qc]);
}
