import { type EntryEdit, ErrorCode } from '@app/shared';
import type { PrismaClient } from '@prisma/client';
import { ApiError } from '../errors.js';
import { UPLOAD_LOCK_KEY } from './upload.js';

/**
 * Explicit column list for every entry read. Keeps the wire format stable
 * and the "no implicit all-columns reads" discipline visible at the query.
 */
const ENTRY_SELECT = {
  id: true,
  postId: true,
  name: true,
  email: true,
  body: true,
  version: true,
  updatedAt: true,
} as const;

export interface ListEntriesInput {
  /** 1-based page number. */
  page: number;
  /** Page size, already clamped by the route layer. */
  limit: number;
}

export interface ListEntriesResult {
  entries: Array<{
    id: number;
    postId: number;
    name: string;
    email: string;
    body: string;
    version: number;
    updatedAt: Date;
  }>;
  total: number;
}

export const listEntries = async (
  db: PrismaClient,
  { page, limit }: ListEntriesInput,
): Promise<ListEntriesResult> => {
  const [entries, total] = await Promise.all([
    db.entry.findMany({
      select: ENTRY_SELECT,
      orderBy: { id: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.entry.count(),
  ]);

  return { entries, total };
};

const EDIT_TRANSACTION_OPTIONS = {
  timeout: 15_000,
  // Same reasoning as the upload transaction: the lock-then-read pattern
  // assumes statement-level snapshots, so pin the isolation level.
  isolationLevel: 'ReadCommitted',
} as const;

export interface EditEntryInput {
  id: number;
  /** The version the client based its edit on (optimistic lock token). */
  version: number;
  changes: EntryEdit;
}

/**
 * Applies an inline edit under the same advisory lock uploads take: upload
 * classification reads entries without row locks, so every writer of the
 * entries table must serialize on that key or conflicts could be detected
 * against state that changed mid-transaction.
 */
export const editEntry = async (
  db: PrismaClient,
  { id, version, changes }: EditEntryInput,
): Promise<ListEntriesResult['entries'][number]> =>
  db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${UPLOAD_LOCK_KEY})`;

    const pending = await tx.conflict.findFirst({
      where: { entryId: id, status: 'pending' },
      select: { id: true },
    });
    if (pending) {
      throw new ApiError(
        409,
        ErrorCode.PENDING_CONFLICT,
        'This record has a pending upload conflict; resolve it before editing.',
        { conflictId: pending.id },
      );
    }

    // Optimistic locking: the UPDATE only applies if the version the client
    // saw is still current. Zero rows means stale version or missing record.
    const updated = await tx.entry.updateMany({
      where: { id, version },
      data: { ...changes, version: { increment: 1 } },
    });

    if (updated.count === 1) {
      return tx.entry.findUniqueOrThrow({ where: { id }, select: ENTRY_SELECT });
    }

    const current = await tx.entry.findUnique({ where: { id }, select: ENTRY_SELECT });
    if (!current) {
      throw new ApiError(404, ErrorCode.NOT_FOUND, `No record with id ${id} exists.`);
    }
    throw new ApiError(
      409,
      ErrorCode.VERSION_CONFLICT,
      'The record was modified by another session; review the current values and re-apply.',
      { current },
    );
  }, EDIT_TRANSACTION_OPTIONS);
