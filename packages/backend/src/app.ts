import type { PrismaClient } from '@prisma/client';
import express, { type Express, Router } from 'express';
import { pinoHttp } from 'pino-http';
import { getDb } from './db.js';
import { logger } from './logger.js';
import { errorHandler, notFoundHandler } from './middleware/error-handling.js';
import type { BroadcastService } from './services/broadcast.js';
import { createConflictsRouter } from './routes/conflicts.js';
import { createEntriesRouter } from './routes/entries.js';
import { createHealthRouter } from './routes/health.js';
import { createUploadRouter } from './routes/upload.js';

/** The slice of the database client the health check depends on. */
export type HealthDb = Pick<PrismaClient, '$queryRaw'>;

export interface CreateAppOptions {
  /** Database client; tests inject a fake or a client bound to the test database. */
  db?: PrismaClient;
  /** Broadcast service for real-time events; absent in HTTP-only tests. */
  broadcast?: BroadcastService;
  /** Test hook: register throwing/fixture routes before the 404 and error handlers. */
  registerTestRoutes?: (router: Router) => void;
}

/**
 * App factory so tests can build isolated instances (no shared listener,
 * no port). All API routes live under /api — the same path nginx proxies —
 * while bare /health serves the container healthcheck.
 */
export const createApp = (options: CreateAppOptions = {}): Express => {
  const app = express();
  const db = options.db ?? getDb();

  app.use(
    pinoHttp({
      logger,
      // The container healthcheck polls /health every few seconds; logging
      // each probe would drown out real traffic.
      autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/api/health' },
    }),
  );
  app.use(express.json());

  const healthRouter = createHealthRouter(db);
  const api = Router();
  api.use(healthRouter);
  api.use(createUploadRouter(db, options.broadcast));
  api.use(createEntriesRouter(db, options.broadcast));
  api.use(createConflictsRouter(db, options.broadcast));

  app.use(healthRouter);
  app.use('/api', api);

  if (options.registerTestRoutes) {
    const testRouter = Router();
    options.registerTestRoutes(testRouter);
    app.use(testRouter);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
