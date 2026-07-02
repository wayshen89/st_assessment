import type { Server as HttpServer } from 'node:http';
import { Server as IoServer } from 'socket.io';
import { BroadcastService, ROOM_NAME } from './services/broadcast.js';
import { logger } from './logger.js';

export { ROOM_NAME } from './services/broadcast.js';

export interface SocketSetup {
  io: IoServer;
  broadcast: BroadcastService;
}

export const attachSocketIo = (httpServer: HttpServer): SocketSetup => {
  const io = new IoServer(httpServer, {
    cors: {
      origin: process.env.ALLOWED_ORIGINS?.split(',') ?? '*',
    },
    serveClient: false,
    maxHttpBufferSize: 64 * 1024,
  });

  io.on('connection', (socket) => {
    socket.join(ROOM_NAME);
    logger.info({ socketId: socket.id }, 'client connected and joined room');

    socket.on('disconnect', (reason) => {
      logger.info({ socketId: socket.id, reason }, 'client disconnected');
    });
  });

  const broadcast = new BroadcastService(io);
  return { io, broadcast };
};
