import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

function surfaceError(error: unknown): void {
  if (error instanceof Error) {
    toast.error(error.message);
    return;
  }
  toast.error('An unexpected error occurred');
}

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: surfaceError,
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        if (mutation.meta?.errorHandler) return;
        surfaceError(error);
      },
    }),
    defaultOptions: {
      queries: {
        retry: 1,
        staleTime: 5_000,
      },
    },
  });
}
