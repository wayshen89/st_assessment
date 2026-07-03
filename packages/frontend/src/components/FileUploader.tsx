import { Upload, X } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { toast } from 'sonner';

import type { UploadErrorDetail, UploadResult, UploadStage } from '../lib/upload.js';
import { UploadApiError, checkFileExtension, checkFileSize, uploadFile } from '../lib/upload.js';
import { cn } from '../lib/utils.js';
import { ValidationErrorList } from './ValidationErrorList.js';

type UploadState =
  | { phase: 'idle' }
  | { phase: 'uploading'; percent: number }
  | { phase: 'processing'; stage: UploadStage }
  | { phase: 'done'; result: UploadResult }
  | { phase: 'failed'; message: string; errors?: UploadErrorDetail[]; totalErrors?: number };

interface FileUploaderProps {
  socketId?: string;
  onUploadComplete?: () => void;
}

export function FileUploader({ socketId, onUploadComplete }: FileUploaderProps) {
  const [state, setState] = useState<UploadState>({ phase: 'idle' });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<(() => void) | null>(null);

  const handleUpload = useCallback(
    async (file: File) => {
      const extError = checkFileExtension(file);
      if (extError) {
        setState({ phase: 'failed', message: extError });
        return;
      }

      const sizeError = checkFileSize(file);
      if (sizeError) {
        setState({ phase: 'failed', message: sizeError });
        return;
      }

      setState({ phase: 'uploading', percent: 0 });

      const { promise, abort } = uploadFile(file, {
        socketId,
        onProgress: (percent) =>
          setState({ phase: 'uploading', percent }),
      });
      abortRef.current = abort;

      try {
        const result = await promise;

        setState({ phase: 'done', result });
        toast.success(
          `Imported ${result.imported} rows` +
            (result.conflicts.length > 0
              ? `, ${result.conflicts.length} conflicts detected`
              : ''),
        );
        onUploadComplete?.();
      } catch (err: unknown) {
        if (err instanceof UploadApiError) {
          setState({
            phase: 'failed',
            message: err.message,
            errors: err.errors,
            totalErrors: err.totalErrors,
          });
        } else if (err instanceof Error) {
          setState({ phase: 'failed', message: err.message });
        } else {
          setState({ phase: 'failed', message: 'Upload failed' });
        }
      } finally {
        abortRef.current = null;
      }
    },
    [socketId, onUploadComplete],
  );

  const handleCancel = useCallback(() => {
    abortRef.current?.();
    setState({ phase: 'idle' });
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleUpload(file);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const busy = state.phase === 'uploading' || state.phase === 'processing';

  return (
    <div className="space-y-2">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv"
        onChange={handleFileChange}
        className="sr-only"
        aria-label="Upload CSV file"
      />
      <div
        className={cn(
          'flex items-center gap-3 rounded-lg border-2 border-dashed p-4 transition-colors',
          busy
            ? 'border-blue-300 bg-blue-50'
            : 'border-gray-300 hover:border-gray-400',
        )}
      >
        <Upload className="h-5 w-5 shrink-0 text-gray-400" />
        <div className="flex-1">
          {state.phase === 'idle' && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="text-sm text-gray-600"
            >
              <span className="font-medium text-blue-600 hover:text-blue-500">
                Choose a CSV file
              </span>{' '}
              to upload
            </button>
          )}

          {state.phase === 'uploading' && (
            <div className="space-y-1">
              <p className="text-sm text-blue-700">
                Uploading… {state.percent}%
              </p>
              <div className="h-2 overflow-hidden rounded-full bg-blue-100">
                <div
                  className="h-full rounded-full bg-blue-500 transition-all"
                  style={{ width: `${state.percent}%` }}
                  role="progressbar"
                  aria-valuenow={state.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                />
              </div>
            </div>
          )}

          {state.phase === 'processing' && (
            <p className="text-sm text-blue-700">
              Processing: {state.stage}…
            </p>
          )}

          {state.phase === 'done' && (
            <div className="text-sm text-green-700">
              <p className="font-medium">Upload complete</p>
              <p>
                {state.result.imported} imported, {state.result.unchanged}{' '}
                unchanged
                {state.result.conflicts.length > 0 &&
                  `, ${state.result.conflicts.length} conflicts`}
              </p>
            </div>
          )}

          {state.phase === 'failed' && (
            <p className="text-sm font-medium text-red-600">
              {state.message}
            </p>
          )}
        </div>

        {busy && (
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Cancel upload"
            className="shrink-0 rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <X className="h-5 w-5" />
          </button>
        )}

        {(state.phase === 'done' || state.phase === 'failed') && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="shrink-0 rounded-md bg-gray-100 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-200"
          >
            Upload another
          </button>
        )}
      </div>

      {state.phase === 'failed' && state.errors && (
        <ValidationErrorList
          errors={state.errors}
          totalErrors={state.totalErrors}
        />
      )}
    </div>
  );
}
