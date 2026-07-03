import { ApiError } from './api.js';

const MAX_FILE_SIZE_MB = 10;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const UPLOAD_TIMEOUT_MS = 120_000;

export { MAX_FILE_SIZE_MB };

export type UploadStage = 'uploading' | 'parsing' | 'validating' | 'storing';

export interface UploadProgress {
  stage: UploadStage;
  percent: number;
}

export interface UploadConflict {
  conflictId: number;
  entryId: number;
  entryVersion: number;
  updatedAt: string;
  oldValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
  fieldDiffs: { field: string; oldValue: unknown; newValue: unknown }[];
}

export interface UploadResult {
  status: string;
  batchId: number;
  imported: number;
  unchanged: number;
  conflicts: UploadConflict[];
}

export interface UploadErrorDetail {
  rowNumber?: number;
  rowNumbers?: number[];
  field: string;
  code: string;
  message: string;
}

export class UploadApiError extends ApiError {
  constructor(
    status: number,
    code: string,
    message: string,
    public readonly errors: UploadErrorDetail[],
    public readonly totalErrors: number,
  ) {
    super(status, code, message);
    this.name = 'UploadApiError';
  }
}

export function checkFileSize(file: File): string | null {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `File exceeds the ${MAX_FILE_SIZE_MB}MB limit. Choose a smaller file.`;
  }
  return null;
}

export function checkFileExtension(file: File): string | null {
  if (!file.name.toLowerCase().endsWith('.csv')) {
    return 'Only CSV files are accepted.';
  }
  return null;
}

interface UploadFileOptions {
  socketId?: string;
  onProgress?: (percent: number) => void;
}

interface UploadErrorBody {
  error?: {
    code?: string;
    message?: string;
    errors?: UploadErrorDetail[];
    totalErrors?: number;
  };
}

export function uploadFile(
  file: File,
  options?: UploadFileOptions,
): { promise: Promise<UploadResult>; abort: () => void } {
  const xhr = new XMLHttpRequest();

  const promise = new Promise<UploadResult>((resolve, reject) => {
    xhr.open('POST', '/api/upload');
    xhr.timeout = UPLOAD_TIMEOUT_MS;

    if (options?.socketId) {
      xhr.setRequestHeader('X-Socket-Id', options.socketId);
    }

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && options?.onProgress) {
        options.onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText) as UploadResult | UploadErrorBody;

        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(body as UploadResult);
        } else {
          const errBody = body as UploadErrorBody;
          reject(
            new UploadApiError(
              xhr.status,
              errBody.error?.code ?? 'UNKNOWN',
              errBody.error?.message ?? 'Upload failed',
              errBody.error?.errors ?? [],
              errBody.error?.totalErrors ?? 0,
            ),
          );
        }
      } catch {
        reject(new ApiError(xhr.status, 'UNKNOWN', 'Failed to parse response'));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError(0, 'NETWORK_ERROR', 'Network error during upload'));
    };

    xhr.ontimeout = () => {
      reject(new ApiError(0, 'TIMEOUT', 'Upload timed out'));
    };

    xhr.onabort = () => {
      reject(new ApiError(0, 'ABORTED', 'Upload was cancelled'));
    };

    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
  });

  return { promise, abort: () => xhr.abort() };
}
