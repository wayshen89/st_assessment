import { readFileSync } from 'node:fs';
import { ErrorCode } from '@app/shared';
import type { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { processUpload } from '../../src/services/upload.js';
import { createTestDbClient } from '../helpers/test-db.js';
import { truncateAll } from '../helpers/truncate.js';

const SAMPLE_CSV = readFileSync(new URL('../../../../data/data.csv', import.meta.url));
const MODIFIED_CSV = readFileSync(new URL('../../../../data/data-modified.csv', import.meta.url));

const csv = (text: string): Buffer => Buffer.from(text, 'utf8');

const TWO_BAD_ROWS = csv(
  'postId,id,name,email,body\n' +
    '1,1,alice,alice@example.com,fine\n' +
    '1,2,bob,not-an-email,fine\n' +
    '1,3,carol,carol@example.com,fine\n' +
    'abc,4,dave,dave@example.com,fine\n',
);

const DUPLICATE_IDS = csv(
  'postId,id,name,email,body\n' +
    '1,10,alice,alice@example.com,first\n' +
    '1,10,alice2,alice2@example.com,second\n',
);

describe('upload pipeline (single transaction)', () => {
  let db: PrismaClient;

  beforeAll(() => {
    db = createTestDbClient();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  beforeEach(async () => {
    await truncateAll(db);
  });

  const uploadSample = () =>
    processUpload(db, { filename: 'data.csv', file: SAMPLE_CSV, sessionId: 'session-a' });

  it('imports the 500-row sample into an empty database', async () => {
    const result = await uploadSample();

    expect(result.status).toBe('completed');
    expect(result).toMatchObject({ inserted: 500, skipped: 0, totalRows: 500 });
    expect(result.conflicts).toHaveLength(0);
    expect(result.errors).toHaveLength(0);

    expect(await db.entry.count()).toBe(500);
    expect(await db.post.count()).toBe(100);
    const first = await db.entry.findUniqueOrThrow({ where: { id: 1 } });
    expect(first.email).toBe('Eliseo@gardner.biz');
    expect(first.body).toContain('\n');
    expect(first.body).not.toContain('\\n');
  });

  it('archives the exact uploaded bytes with the batch', async () => {
    const result = await uploadSample();

    const batch = await db.uploadBatch.findUniqueOrThrow({ where: { id: result.batchId } });
    expect(Buffer.from(batch.rawFile).equals(SAMPLE_CSV)).toBe(true);
    expect(batch.sessionId).toBe('session-a');
    expect(batch.status).toBe('completed');
  });

  it('skips identical rows on a re-upload of the same file', async () => {
    await uploadSample();

    const second = await uploadSample();

    expect(second.status).toBe('completed');
    expect(second).toMatchObject({ inserted: 0, skipped: 500 });
    expect(second.conflicts).toHaveLength(0);
    expect(await db.entry.count()).toBe(500);
  });

  it('rejects a file with validation errors without writing any entries', async () => {
    const result = await processUpload(db, {
      filename: 'bad.csv',
      file: TWO_BAD_ROWS,
      sessionId: 'session-a',
    });

    expect(result.status).toBe('failed');
    expect(result.errors).toHaveLength(2);
    expect(result.errors.map((e) => e.rowNumber)).toEqual([3, 5]);

    expect(await db.entry.count()).toBe(0);
    const batch = await db.uploadBatch.findUniqueOrThrow({ where: { id: result.batchId } });
    expect(batch.status).toBe('failed');
    expect(batch.errorCount).toBe(2);
    const rowErrors = await db.rowError.findMany({ orderBy: { rowNumber: 'asc' } });
    expect(rowErrors).toHaveLength(2);
    expect(rowErrors[0]).toMatchObject({ rowNumber: 3, errorCode: ErrorCode.VALIDATION_ERROR });
  });

  it('persists duplicate-id failures with both row numbers in the message', async () => {
    const result = await processUpload(db, {
      filename: 'dupes.csv',
      file: DUPLICATE_IDS,
      sessionId: 'session-a',
    });

    expect(result.status).toBe('failed');
    const rowErrors = await db.rowError.findMany();
    expect(rowErrors).toHaveLength(1);
    expect(rowErrors[0]?.errorCode).toBe(ErrorCode.DUPLICATE_ID);
    expect(rowErrors[0]?.errorMessage).toContain('rows 2 and 3');
    expect(await db.entry.count()).toBe(0);
  });

  it('creates conflicts with the current entry version and full diff payload', async () => {
    await uploadSample();

    const result = await processUpload(db, {
      filename: 'data-modified.csv',
      file: MODIFIED_CSV,
      sessionId: 'session-b',
    });

    expect(result.status).toBe('completed_with_conflicts');
    expect(result).toMatchObject({ inserted: 5, skipped: 0 });
    expect(result.conflicts).toHaveLength(15);

    expect(await db.entry.count()).toBe(505);
    const stored = await db.conflict.findMany({ where: { status: 'pending' } });
    expect(stored).toHaveLength(15);
    const forEntry1 = stored.find((c) => c.entryId === 1);
    expect(forEntry1?.entryVersion).toBe(1);
    expect(forEntry1?.oldValues).toMatchObject({ email: 'Eliseo@gardner.biz' });
    expect(forEntry1?.newValues).toMatchObject({ name: expect.stringContaining('(rev)') });
    expect(Array.isArray(forEntry1?.fieldDiffs)).toBe(true);

    const returned = result.conflicts.find((c) => c.entryId === 1);
    expect(returned?.fieldDiffs).toEqual([
      expect.objectContaining({ field: 'name' }),
    ]);
  });

  it('supersedes an existing pending conflict in place instead of stacking a second one', async () => {
    await uploadSample();
    await processUpload(db, {
      filename: 'data-modified.csv',
      file: MODIFIED_CSV,
      sessionId: 'session-b',
    });

    const newerUpload = csv(
      'postId,id,name,email,body\n1,1,"an even newer name",Eliseo@gardner.biz,replacement body\n',
    );
    const result = await processUpload(db, {
      filename: 'newer.csv',
      file: newerUpload,
      sessionId: 'session-c',
    });

    expect(result.status).toBe('completed_with_conflicts');
    const pendingForEntry1 = await db.conflict.findMany({
      where: { entryId: 1, status: 'pending' },
    });
    expect(pendingForEntry1).toHaveLength(1);
    expect(pendingForEntry1[0]?.newValues).toMatchObject({ name: 'an even newer name' });
    expect(pendingForEntry1[0]?.batchId).toBe(result.batchId);
  });

  it('handles two concurrent uploads without duplicates or errors', async () => {
    await uploadSample();

    const [first, second] = await Promise.all([
      processUpload(db, { filename: 'a.csv', file: MODIFIED_CSV, sessionId: 'session-a' }),
      processUpload(db, { filename: 'b.csv', file: MODIFIED_CSV, sessionId: 'session-b' }),
    ]);

    expect(await db.entry.count()).toBe(505);
    const pending = await db.conflict.groupBy({
      by: ['entryId'],
      where: { status: 'pending' },
      _count: true,
    });
    expect(pending).toHaveLength(15);
    expect(pending.every((group) => group._count === 1)).toBe(true);
    // One upload inserted the 5 new rows; the other saw them as unchanged.
    expect([first.inserted, second.inserted].sort()).toEqual([0, 5]);
  });

  it('rolls back everything when the transaction fails mid-import', async () => {
    await expect(
      processUpload(
        db,
        { filename: 'data.csv', file: SAMPLE_CSV, sessionId: 'session-a' },
        {
          beforeCommit: async () => {
            throw new Error('injected failure standing in for a crash mid-import');
          },
        },
      ),
    ).rejects.toThrow('injected failure');

    expect(await db.entry.count()).toBe(0);
    expect(await db.post.count()).toBe(0);
    expect(await db.uploadBatch.count()).toBe(0);
    expect(await db.conflict.count()).toBe(0);
  });
});
