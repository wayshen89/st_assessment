import type { Server as IoServer } from 'socket.io';

export const ROOM_NAME = 'dataset';

export interface UploadProgressPayload {
  stage: string;
  percent: number;
}

export interface DatasetChangedPayload {
  type: string;
  [key: string]: unknown;
}

export interface DatasetConflictPayload {
  conflicts: readonly Record<string, unknown>[];
}

export interface DatasetResolvedPayload {
  conflictId: number;
  entryId: number;
  resolution: string;
  [key: string]: unknown;
}

export class BroadcastService {
  constructor(private readonly io: IoServer) {}

  /** Processing progress — uploader only. */
  uploadProgress(socketId: string, payload: UploadProgressPayload): void {
    this.io.to(socketId).emit('upload:progress', payload);
  }

  /** New or updated rows — room except the mutator (if known). */
  datasetChanged(senderSocketId: string | undefined, payload: DatasetChangedPayload): void {
    if (senderSocketId) {
      this.io.to(ROOM_NAME).except(senderSocketId).emit('dataset:changed', payload);
    } else {
      this.io.to(ROOM_NAME).emit('dataset:changed', payload);
    }
  }

  /** New or superseded pending conflicts — room except the uploader (if known). */
  datasetConflict(senderSocketId: string | undefined, payload: DatasetConflictPayload): void {
    if (senderSocketId) {
      this.io.to(ROOM_NAME).except(senderSocketId).emit('dataset:conflict', payload);
    } else {
      this.io.to(ROOM_NAME).emit('dataset:conflict', payload);
    }
  }

  /** Conflict resolved — entire room INCLUDING the resolver. */
  datasetResolved(payload: DatasetResolvedPayload): void {
    this.io.to(ROOM_NAME).emit('dataset:resolved', payload);
  }
}
