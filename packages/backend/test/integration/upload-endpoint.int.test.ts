import { readFileSync } from 'node:fs';
import { ErrorCode } from '@app/shared';
import type { PrismaClient } from '@prisma/client';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createTestDbClient } from '../helpers/test-db.js';
import { truncateAll } from '../helpers/truncate.js';

const SAMPLE_CSV = readFileSync(new URL('../../../../data/data.csv', import.meta.url));
const MODIFIED_CSV = readFileSync(new URL('../../../../data/data-modified.csv', import.meta.url));

describe('POST /api/upload', () => {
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
  });

  const upload = (file: Buffer, filename: string) =>
    request(app).post('/api/upload').attach('file', file, filename);

  it('imports the sample file and answers 201 with the counts', async () => {
    const response = await upload(SAMPLE_CSV, 'data.csv');

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      status: 'completed',
      imported: 500,
      unchanged: 0,
      conflicts: [],
    });
    expect(await db.entry.count()).toBe(500);
  });

  it('stores the X-Socket-Id header as the batch session id', async () => {
    await request(app)
      .post('/api/upload')
      .set('X-Socket-Id', 'socket-abc-123')
      .attach('file', SAMPLE_CSV, 'data.csv');

    const batch = await db.uploadBatch.findFirstOrThrow();
    expect(batch.sessionId).toBe('socket-abc-123');
  });

  it('rejects a prose .txt file pretending to be CSV', async () => {
    const response = await upload(Buffer.from('this is not a csv at all'), 'fake.csv');

    expect(response.status).toBe(400);
    expect([ErrorCode.INVALID_CSV, ErrorCode.MISSING_COLUMN]).toContain(response.body.error.code);
    expect(await db.uploadBatch.count()).toBe(0);
  });

  it('rejects a file with a missing column, naming it', async () => {
    const response = await upload(
      Buffer.from('postId,id,name,email\n1,1,n,a@b.co\n'),
      'missing.csv',
    );

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.MISSING_COLUMN);
    expect(response.body.error.message).toBe('Missing column: body');
  });

  it('rejects duplicate ids with both row numbers in the error report', async () => {
    const response = await upload(
      Buffer.from('postId,id,name,email,body\n1,7,a,a@b.co,x\n1,7,b,b@c.co,y\n'),
      'dupes.csv',
    );

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    const errors = response.body.error.details.errors;
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ code: ErrorCode.DUPLICATE_ID });
    expect(errors[0].message).toContain('rows 2 and 3');
  });

  it('reports every broken row with number and field, storing nothing', async () => {
    const response = await upload(
      Buffer.from(
        'postId,id,name,email,body\n' +
          '1,1,a,a@b.co,x\n' +
          '1,2,b,not-an-email,y\n' +
          'abc,3,c,c@d.co,z\n',
      ),
      'two-bad.csv',
    );

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe('Upload failed: 2 rows have validation errors');
    const errors = response.body.error.details.errors;
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatchObject({ rowNumber: 3, field: 'email' });
    expect(errors[1]).toMatchObject({ rowNumber: 4, field: 'postId' });
    expect(await db.entry.count()).toBe(0);
  });

  it('rejects a file over the size limit with a message naming the cap', async () => {
    const oversized = Buffer.alloc(11 * 1024 * 1024, 'x');

    const response = await upload(oversized, 'huge.csv');

    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe(ErrorCode.FILE_TOO_LARGE);
    expect(response.body.error.message).toContain('10MB');
  });

  it('rejects a request with no file attached', async () => {
    const response = await request(app).post('/api/upload');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('returns full conflict payloads when re-uploading modified data', async () => {
    await upload(SAMPLE_CSV, 'data.csv');

    const response = await upload(MODIFIED_CSV, 'data-modified.csv');

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      status: 'completed_with_conflicts',
      imported: 5,
      unchanged: 0,
    });
    expect(response.body.conflicts).toHaveLength(15);

    const conflict = response.body.conflicts.find(
      (c: { entryId: number }) => c.entryId === 1,
    );
    expect(conflict.conflictId).toEqual(expect.any(Number));
    expect(conflict.oldValues).toMatchObject({ id: 1, email: 'Eliseo@gardner.biz' });
    expect(conflict.newValues.name).toContain('(rev)');
    expect(conflict.fieldDiffs).toEqual([
      { field: 'name', oldValue: expect.any(String), newValue: expect.stringContaining('(rev)') },
    ]);
  });
});
