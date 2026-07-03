import type { Conflict } from '../hooks/useConflicts.js';
import { cn } from '../lib/utils.js';

const DIFF_FIELDS = ['postId', 'id', 'name', 'email', 'body'] as const;

interface ConflictCardProps {
  conflict: Conflict;
  onResolve: (conflictId: number, resolution: 'keep_incoming' | 'keep_current', updatedAt: string) => void;
  isResolving: boolean;
}

function DiffField({
  field,
  oldValue,
  newValue,
  changed,
}: {
  field: string;
  oldValue: string | number;
  newValue: string | number;
  changed: boolean;
}) {
  const oldStr = String(oldValue);
  const newStr = String(newValue);

  return (
    <tr className={cn(changed ? 'bg-yellow-50' : 'text-gray-400')}>
      <td className="px-2 py-1 text-xs font-medium uppercase">{field}</td>
      <td
        className={cn(
          'px-2 py-1 whitespace-pre-wrap break-words',
          changed && 'bg-red-50 text-red-800',
        )}
      >
        {oldStr}
      </td>
      <td
        className={cn(
          'px-2 py-1 whitespace-pre-wrap break-words',
          changed && 'bg-green-50 text-green-800',
        )}
      >
        {newStr}
      </td>
    </tr>
  );
}

function ConflictCard({ conflict, onResolve, isResolving }: ConflictCardProps) {
  return (
    <div className="rounded-lg border border-yellow-200 bg-white shadow-sm">
      <div className="border-b border-yellow-100 px-4 py-2">
        <span className="text-sm font-medium">
          Entry #{conflict.entryId}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-gray-50 text-xs uppercase text-gray-500">
              <th className="px-2 py-1 text-left font-medium">Field</th>
              <th className="px-2 py-1 text-left font-medium">Current</th>
              <th className="px-2 py-1 text-left font-medium">Incoming</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {DIFF_FIELDS.map((field) => (
              <DiffField
                key={field}
                field={field}
                oldValue={conflict.oldValues[field] ?? ''}
                newValue={conflict.newValues[field] ?? ''}
                changed={conflict.fieldDiffs.some((d) => d.field === field)}
              />
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex gap-2 border-t border-yellow-100 px-4 py-2">
        <button
          type="button"
          disabled={isResolving}
          onClick={() => onResolve(conflict.id, 'keep_current', conflict.updatedAt)}
          className="rounded bg-gray-100 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-200 disabled:opacity-50"
        >
          Keep Current
        </button>
        <button
          type="button"
          disabled={isResolving}
          onClick={() => onResolve(conflict.id, 'keep_incoming', conflict.updatedAt)}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
        >
          Keep Incoming
        </button>
      </div>
    </div>
  );
}

interface ConflictPanelProps {
  conflicts: Conflict[];
  onResolve: (conflictId: number, resolution: 'keep_incoming' | 'keep_current', updatedAt: string) => void;
  resolvingIds: Set<number>;
}

export function ConflictPanel({ conflicts, onResolve, resolvingIds }: ConflictPanelProps) {
  if (conflicts.length === 0) return null;

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold text-yellow-800">
        {conflicts.length} pending {conflicts.length === 1 ? 'conflict' : 'conflicts'}
      </h2>
      {conflicts.map((conflict) => (
        <ConflictCard
          key={conflict.id}
          conflict={conflict}
          onResolve={onResolve}
          isResolving={resolvingIds.has(conflict.id)}
        />
      ))}
    </div>
  );
}
