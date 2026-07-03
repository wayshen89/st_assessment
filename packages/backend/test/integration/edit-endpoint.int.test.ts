import { ErrorCode } from '@app/shared';
import type { PrismaClient } from '@prisma/client';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createTestDbClient } from '../helpers/test-db.js';
import { truncateAll } from '../helpers/truncate.js';

describe('PATCH /api/entries/:id', () => {
  let db: PrismaClient;
  let app: Express;

  beforeAll(() => {
    db = createTestDbClient();
    app = createApp({ db });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  beforeEach(async () => {
    await truncateAll(db);
    await db.post.create({ data: { id: 1 } });
    await db.entry.create({
      data: {
        id: 7,
        postId: 1,
        name: 'Original Name',
        email: 'original@example.com',
        body: 'original body text',
      },
    });
  });

  const patch = (id: number | string, payload: object) =>
    request(app).patch(`/api/entries/${id}`).send(payload);

  const seedPendingConflict = async () => {
    const batch = await db.uploadBatch.create({
      data: { filename: 'other.csv', rawFile: Buffer.from('') },
      select: { id: true },
    });
    await db.conflict.create({
      data: {
        entryId: 7,
        batchId: batch.id,
        entryVersion: 1,
        oldValues: { name: 'Original Name' },
        newValues: { name: 'Candidate Name' },
        fieldDiffs: [],
      },
    });
  };

  it('applies a valid edit, bumping the version', async () => {
    const response = await patch(7, { version: 1, changes: { name: 'Edited Name' } });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      id: 7,
      postId: 1,
      name: 'Edited Name',
      email: 'original@example.com',
      body: 'original body text',
      version: 2,
    });

    const stored = await db.entry.findUniqueOrThrow({ where: { id: 7 } });
    expect(stored.name).toBe('Edited Name');
    expect(stored.version).toBe(2);
  });

  it('accepts a follow-up edit carrying the incremented version', async () => {
    await patch(7, { version: 1, changes: { body: 'first edit' } });

    const response = await patch(7, { version: 2, changes: { body: 'second edit' } });

    expect(response.status).toBe(200);
    expect(response.body.data.version).toBe(3);
  });

  it('rejects a stale version with 409 and the current record', async () => {
    await patch(7, { version: 1, changes: { name: 'First Writer' } });

    const response = await patch(7, { version: 1, changes: { name: 'Second Writer' } });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe(ErrorCode.VERSION_CONFLICT);
    expect(response.body.error.details.current).toMatchObject({
      id: 7,
      name: 'First Writer',
      version: 2,
    });

    const stored = await db.entry.findUniqueOrThrow({ where: { id: 7 } });
    expect(stored.name).toBe('First Writer');
  });

  it('blocks edits on an entry with a pending conflict', async () => {
    await seedPendingConflict();

    const response = await patch(7, { version: 1, changes: { name: 'Should Not Apply' } });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe(ErrorCode.PENDING_CONFLICT);

    const stored = await db.entry.findUniqueOrThrow({ where: { id: 7 } });
    expect(stored.name).toBe('Original Name');
    expect(stored.version).toBe(1);
  });

  it('allows editing again once the conflict is no longer pending', async () => {
    await seedPendingConflict();
    await db.conflict.updateMany({
      where: { entryId: 7 },
      data: { status: 'resolved_keep_current' },
    });

    const response = await patch(7, { version: 1, changes: { name: 'Now Allowed' } });

    expect(response.status).toBe(200);
  });

  it('rejects attempts to change id or postId, naming the offending field', async () => {
    const response = await patch(7, { version: 1, changes: { id: 99, name: 'x' } });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    expect(response.body.error.details.errors).toEqual([expect.objectContaining({ field: 'id' })]);

    const stored = await db.entry.findUniqueOrThrow({ where: { id: 7 } });
    expect(stored.version).toBe(1);
  });

  it('rejects an id beyond the 32-bit column range as a client error', async () => {
    const response = await patch(99_999_999_999, { version: 1, changes: { name: 'x' } });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('rejects a version beyond the 32-bit column range as a client error', async () => {
    const response = await patch(7, { version: 9_007_199_254_740_991, changes: { name: 'x' } });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('rejects an invalid email with the same error shape as uploads', async () => {
    const response = await patch(7, { version: 1, changes: { email: 'not-an-email' } });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    expect(response.body.error.details.errors).toEqual([
      expect.objectContaining({
        field: 'email',
        code: ErrorCode.VALIDATION_ERROR,
        message: expect.stringContaining('email'),
      }),
    ]);
  });

  it('rejects a payload without a version', async () => {
    const response = await patch(7, { changes: { name: 'No Version' } });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('rejects an empty change set', async () => {
    const response = await patch(7, { version: 1, changes: {} });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('answers 404 for an entry that does not exist', async () => {
    const response = await patch(999, { version: 1, changes: { name: 'Ghost' } });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe(ErrorCode.NOT_FOUND);
  });

  it('rejects a non-numeric id parameter', async () => {
    const response = await patch('abc', { version: 1, changes: { name: 'x' } });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('rejects an empty name through the HTTP endpoint', async () => {
    const response = await patch(7, { version: 1, changes: { name: '' } });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    expect(response.body.error.details.errors).toEqual([
      expect.objectContaining({ field: 'name' }),
    ]);

    const stored = await db.entry.findUniqueOrThrow({ where: { id: 7 } });
    expect(stored.name).toBe('Original Name');
  });

  it('rejects an empty body through the HTTP endpoint', async () => {
    const response = await patch(7, { version: 1, changes: { body: '' } });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    expect(response.body.error.details.errors).toEqual([
      expect.objectContaining({ field: 'body' }),
    ]);
  });

  it('handles two truly concurrent edits without corruption', async () => {
    const [r1, r2] = await Promise.all([
      patch(7, { version: 1, changes: { name: 'Writer A' } }),
      patch(7, { version: 1, changes: { name: 'Writer B' } }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const winner = r1.status === 200 ? r1 : r2;
    const loser = r1.status === 409 ? r1 : r2;

    expect(winner.body.data.version).toBe(2);
    expect(loser.body.error.code).toBe(ErrorCode.VERSION_CONFLICT);
    expect(loser.body.error.details.current.name).toBe(winner.body.data.name);

    const stored = await db.entry.findUniqueOrThrow({ where: { id: 7 } });
    expect(stored.version).toBe(2);
  });
});
