import { QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { Toaster } from 'sonner';

import { DataTable } from './components/DataTable.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import { Layout } from './components/Layout.js';
import { PaginationControls } from './components/PaginationControls.js';
import { SearchBox } from './components/SearchBox.js';
import { useDebounce } from './hooks/useDebounce.js';
import { useEntries } from './hooks/useEntries.js';
import { createAppQueryClient } from './lib/query-client.js';

const queryClient = createAppQueryClient();

function EntriesPage() {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [rawSearch, setRawSearch] = useState('');
  const search = useDebounce(rawSearch, 300);

  const handleSearchChange = (value: string) => {
    setRawSearch(value);
    setPage(1);
  };

  const { data, isLoading } = useEntries({
    page,
    limit,
    search: search || undefined,
  });

  return (
    <div className="space-y-4">
      <SearchBox value={rawSearch} onChange={handleSearchChange} />
      <DataTable entries={data?.data ?? []} isLoading={isLoading} />
      <PaginationControls
        page={page}
        limit={limit}
        total={data?.meta.total ?? 0}
        onPageChange={setPage}
        onLimitChange={setLimit}
      />
    </div>
  );
}

export const App = () => (
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <Layout>
        <EntriesPage />
      </Layout>
      <Toaster position="top-right" richColors closeButton />
    </QueryClientProvider>
  </ErrorBoundary>
);
