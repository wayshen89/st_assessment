import { useMutation, useQueryClient } from '@tanstack/react-query';

import { ApiError, apiFetch } from '../lib/api.js';
import type { Entry } from '../types.js';

interface EditInput {
  id: number;
  version: number;
  changes: Partial<Pick<Entry, 'name' | 'email' | 'body'>>;
  socketId?: string;
}

interface EditResponse {
  data: Entry;
}

export function useEditEntry() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ id, version, changes, socketId }: EditInput) => {
      const headers: Record<string, string> = {};
      if (socketId) headers['X-Socket-Id'] = socketId;

      return apiFetch<EditResponse>(`/entries/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ version, changes }),
        headers,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['entries'] });
    },
    meta: {
      errorHandler: (err: unknown) => {
        if (err instanceof ApiError) {
          return err;
        }
        return null;
      },
    },
  });
}
