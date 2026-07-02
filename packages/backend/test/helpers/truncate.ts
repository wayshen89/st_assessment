import type { PrismaClient } from '@prisma/client';

/** Wipe all data between suites; child tables first via CASCADE. */
export const truncateAll = async (db: PrismaClient): Promise<void> => {
  await db.$executeRawUnsafe(
    'TRUNCATE TABLE "conflicts", "row_errors", "upload_batches", "entries", "posts" RESTART IDENTITY CASCADE',
  );
};
