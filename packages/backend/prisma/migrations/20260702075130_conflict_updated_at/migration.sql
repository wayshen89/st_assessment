-- AlterTable
-- DEFAULT CURRENT_TIMESTAMP backfills any pre-existing rows; the application
-- (Prisma @updatedAt) maintains the value from here on.
ALTER TABLE "conflicts" ADD COLUMN "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
