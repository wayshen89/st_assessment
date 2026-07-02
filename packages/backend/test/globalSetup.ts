import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { getTestDatabaseUrl } from './helpers/test-db.js';

const BACKEND_ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * Integration test bootstrap: create the dedicated test database if it does
 * not exist yet, then bring its schema up to date with the checked-in
 * migrations. Runs once per vitest invocation, before any integration suite.
 */
export default async function setup(): Promise<void> {
  const testUrl = new URL(getTestDatabaseUrl());
  const testDbName = testUrl.pathname.slice(1);

  // CREATE DATABASE must run from a connection to another database.
  const adminUrl = new URL(testUrl.href);
  adminUrl.pathname = '/postgres';
  const admin = new PrismaClient({ datasources: { db: { url: adminUrl.href } } });

  // Preflight with a readable failure instead of a raw driver stack trace.
  try {
    await admin.$queryRaw`SELECT 1`;
  } catch {
    await admin.$disconnect();
    throw new Error(
      `Integration tests need postgres on ${testUrl.host} - start it with:\n` +
        '  docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres',
    );
  }

  try {
    const existing = await admin.$queryRaw<
      unknown[]
    >`SELECT 1 FROM pg_database WHERE datname = ${testDbName}`;
    if (existing.length === 0) {
      await admin.$executeRawUnsafe(`CREATE DATABASE "${testDbName}"`);
    }
  } finally {
    await admin.$disconnect();
  }

  execSync('pnpm exec prisma migrate deploy', {
    cwd: BACKEND_ROOT,
    env: { ...process.env, DATABASE_URL: testUrl.href },
    stdio: 'inherit',
  });
}
