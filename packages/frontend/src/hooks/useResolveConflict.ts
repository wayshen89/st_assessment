import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { ApiError, apiFetch } from '../lib/api.js';

interface ResolveInput {
  conflictId: number;
  resolution: 'keep_incoming' | 'keep_current';
  updatedAt: string;
}

export function useResolveConflict() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ conflictId, resolution, updatedAt }: ResolveInput) =>
      apiFetch(`/conflicts/${conflictId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ resolution, updatedAt }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['entries'] });
      qc.invalidateQueries({ queryKey: ['conflicts'] });
    },
    meta: { errorHandler: true },
    onError: (err: unknown) => {
      if (err instanceof ApiError && err.code === 'CONFLICT_ALREADY_RESOLVED') {
        toast.info('This conflict was already resolved by another session');
        qc.invalidateQueries({ queryKey: ['conflicts'] });
        return;
      }
      if (err instanceof Error) {
        toast.error(err.message);
      }
    },
  });
}
