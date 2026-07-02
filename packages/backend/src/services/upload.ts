import { MAX_REPORTED_ERRORS, type EntryRow } from '@app/shared';
import type { Prisma, PrismaClient } from '@prisma/client';
import { parseCsv } from './csv-parser.js';
import { reconcile, type ExistingEntry, type FieldDiff } from './reconciler.js';
import { validateRows, type RowValidationError } from './validation.js';

export interface UploadInput {
  filename: string;
  file: Buffer;
  sessionId?: string;
}

export interface UploadHooks {
  /** Test seam: runs inside the transaction right before it commits. */
  beforeCommit?: (tx: Prisma.TransactionClient) => Promise<void>;
  /** Called at each processing stage so the caller can relay progress. */
  onProgress?: (stage: string, percent: number) => void;
}

export type UploadStatus = 'completed' | 'completed_with_conflicts' | 'failed';

export interface ConflictPayload {
  id: number;
  entryId: number;
  batchId: number;
  entryVersion: number;
  /**
   * Content timestamp of the pending conflict; changes whenever a newer
   * upload supersedes the candidate values. Resolution requests must send
   * it back so the server can reject decisions made against stale values.
   */
  updatedAt: Date;
  oldValues: EntryRow;
  newValues: EntryRow;
  fieldDiffs: FieldDiff[];
}

export interface UploadResult {
  batchId: number;
  status: UploadStatus;
  totalRows: number;
  inserted: number;
  skipped: number;
  conflicts: ConflictPayload[];
  /** At most MAX_REPORTED_ERRORS entries; totalErrors carries the real count. */
  errors: RowValidationError[];
  totalErrors: number;
  /** Distinct data rows involved in errors, computed before truncation. */
  affectedRowCount: number;
}

/**
 * Concurrent uploads are serialized with a transaction-scoped advisory lock:
 * classification reads must see the previous upload's writes, or two uploads
 * of overlapping data would both classify the same rows as new. At demo scale
 * (single node, files under 10MB) serializing is simpler and strictly more
 * correct than optimistic retries.
 *
 * NOTE for the record-edit path: inline edits mutate the same rows this
 * transaction classifies without SELECT ... FOR UPDATE, so the edit endpoint
 * must take this same lock before writing (registered follow-up).
 */
export const UPLOAD_LOCK_KEY = 727_150;

const TRANSACTION_OPTIONS = {
  timeout: 15_000,
  // The lock-then-read pattern above assumes statement-level snapshots.
  // Pin the assumption instead of inheriting whatever the database defaults to.
  isolationLevel: 'ReadCommitted',
} as const;

const entryValues = (entry: ExistingEntry | EntryRow): EntryRow => ({
  postId: entry.postId,
  id: entry.id,
  name: entry.name,
  email: entry.email,
  body: entry.body,
});

/**
 * The whole upload is one decision followed by one transaction: either the
 * file is fully valid and every write (posts, entries, conflicts, batch)
 * lands atomically, or it is rejected and only the failed batch with its
 * per-row error report is stored. There is no partial import.
 */
export const processUpload = async (
  db: PrismaClient,
  input: UploadInput,
  hooks: UploadHooks = {},
): Promise<UploadResult> => {
  hooks.onProgress?.('parsing', 0);
  const parsed = parseCsv(input.file);
  const totalRows = parsed.rows.length + parsed.structuralErrors.length;
  hooks.onProgress?.('validating', 33);
  const { validRows, errors } = validateRows(parsed);

  if (errors.length > 0) {
    const affectedRowCount = new Set(
      errors.flatMap((error) => error.rowNumbers ?? [error.rowNumber]),
    ).size;
    const reportedErrors = errors.slice(0, MAX_REPORTED_ERRORS);

    const batch = await db.$transaction(async (tx) => {
      const failedBatch = await tx.uploadBatch.create({
        data: {
          filename: input.filename,
          rawFile: new Uint8Array(input.file),
          status: 'failed',
          totalRows,
          errorCount: errors.length,
          sessionId: input.sessionId,
        },
        select: { id: true },
      });
      await tx.rowError.createMany({
        data: reportedErrors.map((error) => ({
          uploadId: failedBatch.id,
          rowNumber: error.rowNumber,
          rawRow: error.rawRow,
          errorCode: error.code,
          errorMessage: error.message,
        })),
      });
      return failedBatch;
    }, TRANSACTION_OPTIONS);

    return {
      batchId: batch.id,
      status: 'failed',
      totalRows,
      inserted: 0,
      skipped: 0,
      conflicts: [],
      errors: reportedErrors,
      totalErrors: errors.length,
      affectedRowCount,
    };
  }

  hooks.onProgress?.('storing', 66);
  const result = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${UPLOAD_LOCK_KEY})`;

    const incomingIds = validRows.map((row) => row.entry.id);
    const existing = await tx.entry.findMany({
      where: { id: { in: incomingIds } },
      select: { id: true, postId: true, name: true, email: true, body: true, version: true },
    });
    const { newRows, unchanged, conflicts } = reconcile(validRows, existing);

    // Posts only for rows that are actually inserted. A conflict row that
    // points at a brand-new postId gets its post created when (and only
    // when) the conflict is resolved as keep-incoming; creating it here
    // would leave orphaned posts behind rejected candidates.
    const postIds = [...new Set(newRows.map((row) => row.entry.postId))];
    await tx.post.createMany({
      data: postIds.map((id) => ({ id })),
      skipDuplicates: true,
    });

    await tx.entry.createMany({ data: newRows.map((row) => row.entry) });

    const status: UploadStatus =
      conflicts.length > 0 ? 'completed_with_conflicts' : 'completed';
    const batch = await tx.uploadBatch.create({
      data: {
        filename: input.filename,
        rawFile: new Uint8Array(input.file),
        status,
        totalRows,
        insertedCount: newRows.length,
        skippedCount: unchanged.length,
        conflictCount: conflicts.length,
        sessionId: input.sessionId,
      },
      select: { id: true },
    });

    const conflictPayloads: ConflictPayload[] = [];
    for (const candidate of conflicts) {
      const data = {
        batchId: batch.id,
        entryVersion: candidate.existing.version,
        oldValues: entryValues(candidate.existing),
        newValues: entryValues(candidate.incoming.entry),
        fieldDiffs: candidate.fieldDiffs,
      };

      // Supersede in place: a newer overlapping upload replaces the pending
      // conflict's candidate values instead of stacking a second decision.
      const superseded = await tx.conflict.updateMany({
        where: { entryId: candidate.existing.id, status: 'pending' },
        data,
      });
      const stored =
        superseded.count > 0
          ? await tx.conflict.findFirstOrThrow({
              where: { entryId: candidate.existing.id, status: 'pending' },
              select: { id: true, entryId: true, updatedAt: true },
            })
          : await tx.conflict.create({
              data: { entryId: candidate.existing.id, ...data },
              select: { id: true, entryId: true, updatedAt: true },
            });

      conflictPayloads.push({
        id: stored.id,
        entryId: stored.entryId,
        batchId: batch.id,
        entryVersion: candidate.existing.version,
        updatedAt: stored.updatedAt,
        oldValues: entryValues(candidate.existing),
        newValues: entryValues(candidate.incoming.entry),
        fieldDiffs: candidate.fieldDiffs,
      });
    }

    await hooks.beforeCommit?.(tx);

    return {
      batchId: batch.id,
      status,
      totalRows,
      inserted: newRows.length,
      skipped: unchanged.length,
      conflicts: conflictPayloads,
      errors: [],
      totalErrors: 0,
      affectedRowCount: 0,
    };
  }, TRANSACTION_OPTIONS);
  hooks.onProgress?.('complete', 100);
  return result;
};
