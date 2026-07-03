import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';

import { ErrorBoundary } from './components/ErrorBoundary.js';
import { Layout } from './components/Layout.js';
import { createAppQueryClient } from './lib/query-client.js';

const queryClient = createAppQueryClient();

export const App = () => (
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <Layout>
        <p className="text-gray-500">
          Data table, search, upload, and collaboration features land here.
        </p>
      </Layout>
      <Toaster position="top-right" richColors closeButton />
    </QueryClientProvider>
  </ErrorBoundary>
);
