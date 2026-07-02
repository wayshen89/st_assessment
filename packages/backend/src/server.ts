import { createApp } from './app.js';
import { config } from './config.js';
import { getDb } from './db.js';
import { logger } from './logger.js';

const app = createApp();

const server = app.listen(config.PORT, () => {
  logger.info(`backend listening on port ${config.PORT}`);
});

// Graceful shutdown: stop accepting connections, let in-flight requests
// finish, release the database pool, then exit. Without this, every
// `docker compose down` waits for the kill timeout.
const shutdown = (signal: string): void => {
  logger.info(`${signal} received, shutting down`);
  server.close(() => {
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
