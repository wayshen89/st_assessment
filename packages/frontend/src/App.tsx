import { QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Toaster } from 'sonner';

import { DataTable } from './components/DataTable.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import { FileUploader } from './components/FileUploader.js';
import { Layout } from './components/Layout.js';
import { PaginationControls } from './components/PaginationControls.js';
import { SearchBox } from './components/SearchBox.js';
import { useDebounce } from './hooks/useDebounce.js';
import { useEntries } from './hooks/useEntries.js';
import { useSocket } from './hooks/useSocket.js';
import { useSocketEvents } from './hooks/useSocketEvents.js';
import { createAppQueryClient } from './lib/query-client.js';

const queryClient = createAppQueryClient();

function EntriesPage() {
  const qc = useQueryClient();
  const { socket, status } = useSocket();
  useSocketEvents(socket);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [rawSearch, setRawSearch] = useState('');
  const search = useDebounce(rawSearch, 300);

  const prevSearchRef = useRef(search);
  useEffect(() => {
    if (prevSearchRef.current !== search) {
      prevSearchRef.current = search;
      setPage(1);
    }
  }, [search]);

  const handleSearchChange = useCallback((value: string) => {
    setRawSearch(value);
  }, []);

  const handleUploadComplete = useCallback(() => {
    qc.invalidateQueries({ queryKey: ['entries'] });
  }, [qc]);

  const { data, isLoading, isError, error } = useEntries({
    page,
    limit,
    search: search || undefined,
  });

  return (
    <Layout connectionStatus={status}>
      <div className="space-y-4">
        <FileUploader
          socketId={socket?.id}
          onUploadComplete={handleUploadComplete}
        />
        <SearchBox value={rawSearch} onChange={handleSearchChange} />
        <DataTable
          entries={data?.data ?? []}
          isLoading={isLoading}
          isError={isError}
          errorMessage={error instanceof Error ? error.message : undefined}
        />
        <PaginationControls
          page={page}
          limit={limit}
          total={data?.meta.total ?? 0}
          onPageChange={setPage}
          onLimitChange={setLimit}
        />
      </div>
    </Layout>
  );
}

export const App = () => (
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <EntriesPage />
      <Toaster position="top-right" richColors closeButton />
    </QueryClientProvider>
  </ErrorBoundary>
);
