import type { UploadErrorDetail } from '../lib/upload.js';

interface ValidationErrorListProps {
  errors: UploadErrorDetail[];
  totalErrors?: number;
}

export function ValidationErrorList({
  errors,
  totalErrors,
}: ValidationErrorListProps) {
  if (errors.length === 0) return null;

  return (
    <div className="mt-3 max-h-60 overflow-y-auto rounded border border-red-200 bg-red-50 p-3 text-sm">
      <p className="mb-2 font-medium text-red-700">
        {totalErrors ?? errors.length} validation{' '}
        {(totalErrors ?? errors.length) === 1 ? 'error' : 'errors'} found
        {totalErrors && totalErrors > errors.length
          ? ` (showing first ${errors.length})`
          : ''}
      </p>
      <ul className="space-y-1 text-red-600">
        {errors.map((err, i) => {
          const location = err.rowNumbers
            ? `Rows ${err.rowNumbers.join(', ')}`
            : err.rowNumber
              ? `Row ${err.rowNumber}`
              : null;
          return (
            <li key={i}>
              {location && (
                <span className="font-mono text-red-800">{location}</span>
              )}
              {location && ' · '}
              <span className="font-medium">{err.field}</span>: {err.message}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
