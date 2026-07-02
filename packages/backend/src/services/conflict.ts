import type { EntryRow } from '@app/shared';
import { ErrorCode } from '@app/shared';
import type { PrismaClient } from '@prisma/client';
import { ApiError } from '../errors.js';
import type { FieldDiff } from './reconciler.js';
import { UPLOAD_LOCK_KEY } from './upload.js';

export type Resolution = 'keep_incoming' | 'keep_current';

export interface ResolveConflictInput {
  conflictId: number;
  resolution: Resolution;
  updatedAt: Date;
}

export interface ResolvedEntry {
  id: number;
  postId: number;
  name: string;
  email: string;
  body: string;
  version: number;
  updatedAt: Date;
}

export interface ResolveConflictResult {
  resolution: Resolution;
  entryId: number;
  updatedEntry: ResolvedEntry;
}

export interface PendingConflict {
  id: number;
  entryId: number;
  entryVersion: number;
  oldValues: EntryRow;
  newValues: EntryRow;
  fieldDiffs: FieldDiff[];
  updatedAt: Date;
  createdAt: Date;
}

const ENTRY_SELECT = {
  id: true,
  postId: true,
  name: true,
  email: true,
  body: true,
  version: true,
  updatedAt: true,
} as const;

const RESOLVE_TRANSACTION_OPTIONS = {
  timeout: 15_000,
  isolationLevel: 'ReadCommitted',
} as const;

export const resolveConflict = async (
  db: PrismaClient,
  { conflictId, resolution, updatedAt }: ResolveConflictInput,
): Promise<ResolveConflictResult> =>
  db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${UPLOAD_LOCK_KEY})`;

    const conflict = await tx.conflict.findUnique({
      where: { id: conflictId },
      select: {
        id: true,
        entryId: true,
        entryVersion: true,
        newValues: true,
        status: true,
        updatedAt: true,
      },
    });

    if (!conflict) {
      throw new ApiError(404, ErrorCode.NOT_FOUND, `No conflict with id ${conflictId} exists.`);
    }

    if (conflict.status !== 'pending') {
      throw new ApiError(
        409,
        ErrorCode.CONFLICT_ALREADY_RESOLVED,
        'This conflict has already been resolved by another session.',
      );
    }

    if (conflict.updatedAt.getTime() !== updatedAt.getTime()) {
      throw new ApiError(
        409,
        ErrorCode.CONFLICT_ALREADY_RESOLVED,
        'This conflict was superseded by a newer upload; refresh and review the updated values.',
      );
    }

    const resolvedStatus =
      resolution === 'keep_incoming' ? 'resolved_keep_incoming' : 'resolved_keep_current';

    if (resolution === 'keep_incoming') {
      const newValues = conflict.newValues as EntryRow;

      await tx.post.createMany({
        data: [{ id: newValues.postId }],
        skipDuplicates: true,
      });

      const updated = await tx.entry.updateMany({
        where: { id: conflict.entryId, version: conflict.entryVersion },
        data: {
          postId: newValues.postId,
          name: newValues.name,
          email: newValues.email,
          body: newValues.body,
          version: { increment: 1 },
        },
      });

      if (updated.count === 0) {
        throw new ApiError(
          409,
          ErrorCode.VERSION_CONFLICT,
          'The entry was modified since this conflict was created; the conflict data is stale.',
        );
      }
    }

    await tx.conflict.update({
      where: { id: conflictId },
      data: { status: resolvedStatus, resolvedAt: new Date() },
    });

    const entry = await tx.entry.findUniqueOrThrow({
      where: { id: conflict.entryId },
      select: ENTRY_SELECT,
    });

    return { resolution, entryId: conflict.entryId, updatedEntry: entry };
  }, RESOLVE_TRANSACTION_OPTIONS);

export const listPendingConflicts = async (db: PrismaClient): Promise<PendingConflict[]> => {
  const rows = await db.conflict.findMany({
    where: { status: 'pending' },
    select: {
      id: true,
      entryId: true,
      entryVersion: true,
      oldValues: true,
      newValues: true,
      fieldDiffs: true,
      updatedAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  // Prisma types JSON columns as JsonValue; the actual shape is guaranteed
  // by the write path (reconciler + upload service). A runtime check here
  // would add cost with no benefit since the schema is frozen.
  return rows.map((row) => ({
    id: row.id,
    entryId: row.entryId,
    entryVersion: row.entryVersion,
    oldValues: row.oldValues as unknown as EntryRow,
    newValues: row.newValues as unknown as EntryRow,
    fieldDiffs: row.fieldDiffs as unknown as FieldDiff[],
    updatedAt: row.updatedAt,
    createdAt: row.createdAt,
  }));
};
