import { createServer } from 'node:http';
import { createApp } from './app.js';
import { config } from './config.js';
import { getDb } from './db.js';
import { logger } from './logger.js';
import { attachSocketIo } from './socket.js';

const httpServer = createServer();
const { io, broadcast } = attachSocketIo(httpServer);
const app = createApp({ broadcast });
httpServer.on('request', app);

httpServer.listen(config.PORT, () => {
  logger.info(`backend listening on port ${config.PORT}`);
});

const shutdown = (signal: string): void => {
  logger.info(`${signal} received, shutting down`);
  io.close();
  httpServer.close(() => {
    getDb()
      .$disconnect()
      .catch((error: unknown) => {
        logger.warn({ err: error }, 'error disconnecting from the database');
      })
      .finally(() => process.exit(0));
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
