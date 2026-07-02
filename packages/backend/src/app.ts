import express, { type Express, Router } from 'express';
import { pinoHttp } from 'pino-http';
import { logger } from './logger.js';
import { errorHandler, notFoundHandler } from './middleware/error-handling.js';
import { healthRouter } from './routes/health.js';

export interface CreateAppOptions {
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

  app.use(pinoHttp({ logger }));
  app.use(express.json());

  const api = Router();
  api.use(healthRouter);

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
