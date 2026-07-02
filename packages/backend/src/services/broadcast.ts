import type { Server as IoServer } from 'socket.io';

export const ROOM_NAME = 'dataset';

export class BroadcastService {
  constructor(private readonly io: IoServer) {}

  /** Processing progress — uploader only. */
  uploadProgress(socketId: string, payload: unknown): void {
    this.io.to(socketId).emit('upload:progress', payload);
  }

  /** New or updated rows — room except the mutator. */
  datasetChanged(senderSocketId: string, payload: unknown): void {
    this.io.to(ROOM_NAME).except(senderSocketId).emit('dataset:changed', payload);
  }

  /** New or superseded pending conflicts — room except the uploader. */
  datasetConflict(senderSocketId: string, payload: unknown): void {
    this.io.to(ROOM_NAME).except(senderSocketId).emit('dataset:conflict', payload);
  }

  /** Conflict resolved — entire room INCLUDING the resolver. */
  datasetResolved(payload: unknown): void {
    this.io.to(ROOM_NAME).emit('dataset:resolved', payload);
  }
}
