import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { apiFetch } from '../lib/api.js';
import type { EntriesResponse } from '../types.js';

interface UseEntriesOptions {
  page: number;
  limit: number;
  search?: string;
}

export function useEntries({ page, limit, search }: UseEntriesOptions) {
  return useQuery({
    queryKey: ['entries', { page, limit, search }],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });
      if (search) params.set('q', search);
      return apiFetch<EntriesResponse>(`/entries?${params.toString()}`);
    },
    placeholderData: keepPreviousData,
  });
}
