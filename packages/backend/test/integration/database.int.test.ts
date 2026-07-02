import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createTestDbClient } from '../helpers/test-db.js';
import { truncateAll } from '../helpers/truncate.js';

describe('database schema and health wiring', () => {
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

  it('has the trigram search indexes and pg_trgm extension in place', async () => {
    const extensions = await db.$queryRaw<
      { extname: string }[]
    >`SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'`;
    expect(extensions).toHaveLength(1);

    const indexes = await db.$queryRaw<
      { indexname: string }[]
    >`SELECT indexname FROM pg_indexes WHERE tablename = 'entries' AND indexname LIKE '%trgm%' ORDER BY indexname`;
    expect(indexes.map((row) => row.indexname)).toEqual([
      'entries_body_trgm_idx',
      'entries_email_trgm_idx',
      'entries_name_trgm_idx',
    ]);
  });

  it('inserts and reads back a post with an entry', async () => {
    await db.post.create({ data: { id: 1 } });
    await db.entry.create({
      data: { id: 1, postId: 1, name: 'n', email: 'a@b.co', body: 'hello' },
    });

    const entry = await db.entry.findUniqueOrThrow({ where: { id: 1 } });

    expect(entry).toMatchObject({ id: 1, postId: 1, name: 'n', version: 1 });
  });

  it('rejects a second pending conflict for the same entry', async () => {
    const { batch } = await seedEntryWithBatch(db);
    const conflictData = {
      entryId: 1,
      batchId: batch.id,
      entryVersion: 1,
      oldValues: {},
      newValues: {},
      fieldDiffs: {},
    };

    await db.conflict.create({ data: conflictData });

    await expect(db.conflict.create({ data: conflictData })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('allows a new pending conflict once the previous one is resolved', async () => {
    const { batch } = await seedEntryWithBatch(db);
    const conflictData = {
      entryId: 1,
      batchId: batch.id,
      entryVersion: 1,
      oldValues: {},
      newValues: {},
      fieldDiffs: {},
    };

    await db.conflict.create({
      data: { ...conflictData, status: 'resolved_keep_current', resolvedAt: new Date() },
    });

    await expect(db.conflict.create({ data: conflictData })).resolves.toMatchObject({
      status: 'pending',
    });
  });

  it('reports healthy over HTTP when the database is reachable', async () => {
    const app = createApp({ db });

    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ok' });
  });
});

const seedEntryWithBatch = async (db: PrismaClient) => {
  await db.post.create({ data: { id: 1 } });
  await db.entry.create({
    data: { id: 1, postId: 1, name: 'n', email: 'a@b.co', body: 'b' },
  });
  const batch = await db.uploadBatch.create({
    data: { filename: 'x.csv', rawFile: Buffer.from('postId,id,name,email,body\n') },
  });
  return { batch };
};
