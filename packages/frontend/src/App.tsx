import { QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Toaster } from 'sonner';

import { ConflictPanel } from './components/ConflictPanel.js';
import { DataTable } from './components/DataTable.js';
import { EditDialog } from './components/EditDialog.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import { FileUploader } from './components/FileUploader.js';
import { Layout } from './components/Layout.js';
import { PaginationControls } from './components/PaginationControls.js';
import { SearchBox } from './components/SearchBox.js';
import { useConflicts } from './hooks/useConflicts.js';
import { useDebounce } from './hooks/useDebounce.js';
import { useEditEntry } from './hooks/useEditEntry.js';
import { useEntries } from './hooks/useEntries.js';
import { useResolveConflict } from './hooks/useResolveConflict.js';
import { useSocket } from './hooks/useSocket.js';
import { useSocketEvents } from './hooks/useSocketEvents.js';
import { createAppQueryClient } from './lib/query-client.js';
import type { Entry } from './types.js';

const queryClient = createAppQueryClient();

function EntriesPage() {
  const qc = useQueryClient();
  const { socket, status } = useSocket();
  useSocketEvents(socket);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [rawSearch, setRawSearch] = useState('');
  const search = useDebounce(rawSearch, 300);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);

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
    qc.invalidateQueries({ queryKey: ['conflicts'] });
  }, [qc]);

  const { data, isLoading, isError, error } = useEntries({
    page,
    limit,
    search: search || undefined,
  });

  const { data: conflictsData } = useConflicts();
  const conflicts = conflictsData?.data ?? [];

  const pendingConflictEntryIds = useMemo(
    () => new Set(conflicts.map((c) => c.entryId)),
    [conflicts],
  );

  const resolveMutation = useResolveConflict();
  const resolvingIds = new Set(
    resolveMutation.isPending && resolveMutation.variables
      ? [resolveMutation.variables.conflictId]
      : [],
  );

  const handleResolve = useCallback(
    (conflictId: number, resolution: 'keep_incoming' | 'keep_current') => {
      const conflict = conflicts.find((c) => c.id === conflictId);
      if (!conflict) return;
      resolveMutation.mutate({
        conflictId,
        resolution,
        updatedAt: conflict.updatedAt,
      });
    },
    [conflicts, resolveMutation],
  );

  const editMutation = useEditEntry();

  const handleSave = useCallback(
    async (data: {
      id: number;
      version: number;
      changes: Partial<Pick<Entry, 'name' | 'email' | 'body'>>;
    }) => {
      await editMutation.mutateAsync({
        ...data,
        socketId: socket?.id,
      });
    },
    [editMutation, socket],
  );

  return (
    <Layout connectionStatus={status}>
      <div className="space-y-4">
        <FileUploader
          socketId={socket?.id}
          onUploadComplete={handleUploadComplete}
        />
        {conflicts.length > 0 && (
          <ConflictPanel
            conflicts={conflicts}
            onResolve={handleResolve}
            resolvingIds={resolvingIds}
          />
        )}
        <SearchBox value={rawSearch} onChange={handleSearchChange} />
        <DataTable
          entries={data?.data ?? []}
          isLoading={isLoading}
          isError={isError}
          errorMessage={error instanceof Error ? error.message : undefined}
          onEdit={setEditingEntry}
          pendingConflictEntryIds={pendingConflictEntryIds}
        />
        <PaginationControls
          page={page}
          limit={limit}
          total={data?.meta.total ?? 0}
          onPageChange={setPage}
          onLimitChange={setLimit}
        />
      </div>

      {editingEntry && (
        <EditDialog
          entry={editingEntry}
          hasPendingConflict={pendingConflictEntryIds.has(editingEntry.id)}
          onSave={handleSave}
          onClose={() => setEditingEntry(null)}
        />
      )}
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
