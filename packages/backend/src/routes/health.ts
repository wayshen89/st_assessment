import { Router } from 'express';
import type { HealthDb } from '../app.js';
import { logger } from '../logger.js';

/**
 * Health check that actually touches the database, so container orchestration
 * (and anyone curling it) sees the whole chain, not just a live process.
 */
export const createHealthRouter = (db: HealthDb): Router => {
  const router = Router();

  router.get('/health', async (_req, res) => {
    try {
      await db.$queryRaw`SELECT 1`;
      res.json({ status: 'ok' });
    } catch (error) {
      logger.warn({ err: error }, 'health check failed to reach the database');
      res.status(503).json({ status: 'unavailable' });
    }
  });

  return router;
};
