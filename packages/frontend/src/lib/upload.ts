import { ApiError } from './api.js';

const MAX_FILE_SIZE_MB = 10;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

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
  fieldDiffs: string[];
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

export function checkFileSize(file: File): string | null {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `File exceeds the ${MAX_FILE_SIZE_MB}MB limit. Choose a smaller file.`;
  }
  return null;
}

export function uploadFile(
  file: File,
  options?: {
    socketId?: string;
    onProgress?: (percent: number) => void;
  },
): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');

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
        const body = JSON.parse(xhr.responseText) as
          | UploadResult
          | { error?: { code?: string; message?: string; errors?: UploadErrorDetail[]; totalErrors?: number } };

        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(body as UploadResult);
        } else {
          const err = body as { error?: { code?: string; message?: string; errors?: UploadErrorDetail[]; totalErrors?: number } };
          const apiError = new ApiError(
            xhr.status,
            err.error?.code ?? 'UNKNOWN',
            err.error?.message ?? 'Upload failed',
          );
          (apiError as ApiError & { errors?: UploadErrorDetail[]; totalErrors?: number }).errors = err.error?.errors;
          (apiError as ApiError & { totalErrors?: number }).totalErrors = err.error?.totalErrors;
          reject(apiError);
        }
      } catch {
        reject(new ApiError(xhr.status, 'UNKNOWN', 'Failed to parse response'));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error during upload'));
    };

    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
  });
}
