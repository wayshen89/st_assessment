import { Pencil } from 'lucide-react';
import { type KeyboardEvent, useState } from 'react';

import { truncateText } from '../lib/truncate.js';
import type { Entry } from '../types.js';

interface DataTableProps {
  entries: Entry[];
  isLoading: boolean;
  isError?: boolean;
  errorMessage?: string;
  onEdit?: (entry: Entry) => void;
  pendingConflictEntryIds?: Set<number>;
}

const COLUMN_COUNT = 6;

function SkeletonRows({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <tr key={i} className="animate-pulse">
          {Array.from({ length: COLUMN_COUNT }, (_, j) => (
            <td key={j} className="px-3 py-2">
              <div className="h-4 rounded bg-gray-200" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function DataTable({
  entries,
  isLoading,
  isError,
  errorMessage,
  onEdit,
  pendingConflictEntryIds,
}: DataTableProps) {
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const toggleExpand = (id: number) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const handleKeyDown = (e: KeyboardEvent, id: number) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleExpand(id);
    }
  };

  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
      <table className="w-full text-left text-sm">
        <thead className="border-b bg-gray-50 text-xs uppercase text-gray-500">
          <tr>
            <th className="px-3 py-2 font-medium">ID</th>
            <th className="px-3 py-2 font-medium">Post ID</th>
            <th className="px-3 py-2 font-medium">Name</th>
            <th className="px-3 py-2 font-medium">Email</th>
            <th className="px-3 py-2 font-medium">Body</th>
            <th className="w-10 px-3 py-2 font-medium" />
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {isLoading ? (
            <SkeletonRows count={10} />
          ) : isError ? (
            <tr>
              <td
                colSpan={COLUMN_COUNT}
                className="px-3 py-8 text-center text-red-500"
              >
                {errorMessage ?? 'Failed to load entries.'}
              </td>
            </tr>
          ) : entries.length === 0 ? (
            <tr>
              <td
                colSpan={COLUMN_COUNT}
                className="px-3 py-8 text-center text-gray-400"
              >
                No entries found.
              </td>
            </tr>
          ) : (
            entries.map((entry) => {
              const isExpanded = expandedId === entry.id;
              const hasPending = pendingConflictEntryIds?.has(entry.id) ?? false;
              return (
                <tr
                  key={entry.id}
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  onClick={() => toggleExpand(entry.id)}
                  onKeyDown={(e) => handleKeyDown(e, entry.id)}
                  className="cursor-pointer hover:bg-gray-50 focus:bg-blue-50 focus:outline-none"
                >
                  <td className="px-3 py-2 tabular-nums">{entry.id}</td>
                  <td className="px-3 py-2 tabular-nums">{entry.postId}</td>
                  <td className="px-3 py-2">{entry.name}</td>
                  <td className="px-3 py-2">{entry.email}</td>
                  <td className="px-3 py-2 whitespace-pre-wrap break-words">
                    {isExpanded ? entry.body : truncateText(entry.body)}
                  </td>
                  <td className="px-3 py-2">
                    {onEdit && (
                      <button
                        type="button"
                        title={hasPending ? 'Resolve conflict first' : 'Edit'}
                        disabled={hasPending}
                        onClick={(e) => {
                          e.stopPropagation();
                          onEdit(entry);
                        }}
                        className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
