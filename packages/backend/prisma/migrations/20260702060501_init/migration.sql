-- CreateEnum
CREATE TYPE "batch_status" AS ENUM ('processing', 'completed', 'completed_with_conflicts', 'failed');

-- CreateEnum
CREATE TYPE "conflict_status" AS ENUM ('pending', 'resolved_keep_current', 'resolved_keep_incoming');

-- CreateTable
CREATE TABLE "posts" (
    "id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entries" (
    "id" INTEGER NOT NULL,
    "post_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upload_batches" (
    "id" SERIAL NOT NULL,
    "filename" TEXT NOT NULL,
    "raw_file" BYTEA NOT NULL,
    "status" "batch_status" NOT NULL DEFAULT 'processing',
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "inserted_count" INTEGER NOT NULL DEFAULT 0,
    "skipped_count" INTEGER NOT NULL DEFAULT 0,
    "conflict_count" INTEGER NOT NULL DEFAULT 0,
    "error_count" INTEGER NOT NULL DEFAULT 0,
    "session_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "upload_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "row_errors" (
    "id" SERIAL NOT NULL,
    "upload_id" INTEGER NOT NULL,
    "row_number" INTEGER NOT NULL,
    "raw_row" JSONB NOT NULL,
    "error_code" TEXT NOT NULL,
    "error_message" TEXT NOT NULL,

    CONSTRAINT "row_errors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conflicts" (
    "id" SERIAL NOT NULL,
    "entry_id" INTEGER NOT NULL,
    "batch_id" INTEGER NOT NULL,
    "entry_version" INTEGER NOT NULL,
    "old_values" JSONB NOT NULL,
    "new_values" JSONB NOT NULL,
    "field_diffs" JSONB NOT NULL,
    "status" "conflict_status" NOT NULL DEFAULT 'pending',
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conflicts_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "row_errors" ADD CONSTRAINT "row_errors_upload_id_fkey" FOREIGN KEY ("upload_id") REFERENCES "upload_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conflicts" ADD CONSTRAINT "conflicts_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conflicts" ADD CONSTRAINT "conflicts_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "upload_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written additions (not expressible in Prisma schema language)
-- ---------------------------------------------------------------------------

-- Trigram matching for fast ILIKE '%term%' search across text fields
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX "entries_name_trgm_idx" ON "entries" USING GIN ("name" gin_trgm_ops);
CREATE INDEX "entries_email_trgm_idx" ON "entries" USING GIN ("email" gin_trgm_ops);
CREATE INDEX "entries_body_trgm_idx" ON "entries" USING GIN ("body" gin_trgm_ops);

-- At most one pending conflict per entry (a newer overlapping upload supersedes it in place)
CREATE UNIQUE INDEX "uq_conflicts_pending" ON "conflicts"("entry_id") WHERE "status" = 'pending';
