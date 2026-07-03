import { useQuery } from '@tanstack/react-query';

import { apiFetch } from '../lib/api.js';

export interface Conflict {
  id: number;
  entryId: number;
  entryVersion: number;
  oldValues: Record<string, string | number>;
  newValues: Record<string, string | number>;
  fieldDiffs: string[];
  updatedAt: string;
  createdAt: string;
}

interface ConflictsResponse {
  data: Conflict[];
}

export function useConflicts() {
  return useQuery({
    queryKey: ['conflicts'],
    queryFn: () => apiFetch<ConflictsResponse>('/conflicts'),
  });
}
