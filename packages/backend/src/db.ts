import { PrismaClient } from '@prisma/client';
import { config } from './config.js';

export const createDbClient = (url: string = config.DATABASE_URL): PrismaClient =>
  new PrismaClient({ datasources: { db: { url } } });

let defaultClient: PrismaClient | undefined;

/** Lazily constructed process-wide client, so importing this module is free. */
export const getDb = (): PrismaClient => {
  defaultClient ??= createDbClient();
  return defaultClient;
};
