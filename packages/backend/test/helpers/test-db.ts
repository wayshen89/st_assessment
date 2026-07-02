import { PrismaClient } from '@prisma/client';

/**
 * Single source of truth for the integration test database URL, shared by
 * the vitest global setup and the test suites (they run in separate
 * processes, so an env default defined in only one of them would drift).
 */
export const getTestDatabaseUrl = (): string =>
  process.env.TEST_DATABASE_URL ?? 'postgresql://app:app@localhost:5433/app_test';

export const createTestDbClient = (): PrismaClient =>
  new PrismaClient({ datasources: { db: { url: getTestDatabaseUrl() } } });
