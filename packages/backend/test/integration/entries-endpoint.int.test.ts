import { DEFAULT_PAGE_SIZE, ErrorCode, MAX_PAGE_SIZE } from '@app/shared';
import type { PrismaClient } from '@prisma/client';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createTestDbClient } from '../helpers/test-db.js';
import { truncateAll } from '../helpers/truncate.js';

describe('GET /api/entries', () => {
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

  const seedEntries = async (count: number) => {
    await db.post.create({ data: { id: 1 } });
    // Insert in reverse so a correct ORDER BY is observable, not accidental.
    const rows = Array.from({ length: count }, (_, i) => ({
      id: count - i,
      postId: 1,
      name: `Person ${count - i}`,
      email: `person${count - i}@example.com`,
      body: `Body text ${count - i}`,
    }));
    await db.entry.createMany({ data: rows });
  };

  it('lists the first page sorted by id ascending with pagination meta', async () => {
    await seedEntries(30);

    const response = await request(app).get('/api/entries');

    expect(response.status).toBe(200);
    expect(response.body.meta).toEqual({ page: 1, limit: DEFAULT_PAGE_SIZE, total: 30 });
    expect(response.body.data).toHaveLength(DEFAULT_PAGE_SIZE);
    expect(response.body.data.map((entry: { id: number }) => entry.id)).toEqual(
      Array.from({ length: DEFAULT_PAGE_SIZE }, (_, i) => i + 1),
    );
  });

  it('returns full records including version and updatedAt', async () => {
    await seedEntries(1);

    const response = await request(app).get('/api/entries');

    expect(response.body.data[0]).toMatchObject({
      id: 1,
      postId: 1,
      name: 'Person 1',
      email: 'person1@example.com',
      body: 'Body text 1',
      version: 1,
    });
    expect(response.body.data[0].updatedAt).toEqual(expect.any(String));
  });

  it('serves later pages without repeating or skipping records', async () => {
    await seedEntries(30);

    const response = await request(app).get('/api/entries?page=2&limit=10');

    expect(response.status).toBe(200);
    expect(response.body.meta).toEqual({ page: 2, limit: 10, total: 30 });
    expect(response.body.data.map((entry: { id: number }) => entry.id)).toEqual([
      11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
    ]);
  });

  it('returns an empty page past the end, keeping the total', async () => {
    await seedEntries(5);

    const response = await request(app).get('/api/entries?page=3&limit=5');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.meta.total).toBe(5);
  });

  it('falls back to the default page size when limit is 0', async () => {
    await seedEntries(30);

    const response = await request(app).get('/api/entries?limit=0');

    expect(response.status).toBe(200);
    expect(response.body.meta.limit).toBe(DEFAULT_PAGE_SIZE);
    expect(response.body.data).toHaveLength(DEFAULT_PAGE_SIZE);
  });

  it('treats empty page and limit parameters as absent', async () => {
    await seedEntries(3);

    const response = await request(app).get('/api/entries?page=&limit=');

    expect(response.status).toBe(200);
    expect(response.body.meta).toEqual({ page: 1, limit: DEFAULT_PAGE_SIZE, total: 3 });
  });

  it('rejects a negative limit', async () => {
    const response = await request(app).get('/api/entries?limit=-1');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('rejects a non-numeric page', async () => {
    const response = await request(app).get('/api/entries?page=abc');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('rejects page zero', async () => {
    const response = await request(app).get('/api/entries?page=0');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('caps an oversized limit at the maximum page size', async () => {
    await seedEntries(MAX_PAGE_SIZE + 20);

    const response = await request(app).get('/api/entries?limit=10000');

    expect(response.status).toBe(200);
    expect(response.body.meta).toEqual({ page: 1, limit: MAX_PAGE_SIZE, total: MAX_PAGE_SIZE + 20 });
    expect(response.body.data).toHaveLength(MAX_PAGE_SIZE);
  });
});
