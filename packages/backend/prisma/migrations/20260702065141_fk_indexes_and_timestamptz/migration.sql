-- AlterTable
ALTER TABLE "conflicts" ALTER COLUMN "resolved_at" SET DATA TYPE TIMESTAMPTZ(3),
ALTER COLUMN "created_at" SET DATA TYPE TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "entries" ALTER COLUMN "created_at" SET DATA TYPE TIMESTAMPTZ(3),
ALTER COLUMN "updated_at" SET DATA TYPE TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "posts" ALTER COLUMN "created_at" SET DATA TYPE TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "upload_batches" ALTER COLUMN "created_at" SET DATA TYPE TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX "conflicts_entry_id_idx" ON "conflicts"("entry_id");

-- CreateIndex
CREATE INDEX "conflicts_batch_id_idx" ON "conflicts"("batch_id");

-- CreateIndex
CREATE INDEX "entries_post_id_idx" ON "entries"("post_id");

-- CreateIndex
CREATE INDEX "row_errors_upload_id_idx" ON "row_errors"("upload_id");
