import { ErrorCode, MAX_SEARCH_QUERY_LENGTH } from '@app/shared';
import type { PrismaClient } from '@prisma/client';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createTestDbClient } from '../helpers/test-db.js';
import { truncateAll } from '../helpers/truncate.js';

describe('GET /api/entries?q=', () => {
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
    await db.post.createMany({ data: [{ id: 1 }, { id: 4 }, { id: 5 }] });
    await db.entry.createMany({
      data: [
        {
          id: 1,
          postId: 1,
          name: 'id labore ex et quam laborum',
          email: 'Eliseo@gardner.biz',
          body: 'laudantium enim quasi est quidem magnam voluptate ipsam',
        },
        {
          id: 3,
          postId: 1,
          name: 'odio adipisci rerum',
          email: 'Nikita@garfield.biz',
          body: 'quia molestiae reprehenderit quasi aspernatur',
        },
        {
          id: 4,
          postId: 5,
          name: 'alias odio sit',
          email: 'Lew@alysha.tv',
          body: 'non et atque occaecati deserunt quas accusantium unde',
        },
        {
          id: 9,
          postId: 4,
          name: 'provident id voluptas',
          email: 'Meghan@juana.us',
          body: 'sapiente assumenda molestiae atque\nadipisci laborum distinctio',
        },
        {
          id: 42,
          postId: 4,
          name: 'the answer holder',
          email: 'holder@example.com',
          body: 'nothing numeric in here at all',
        },
      ],
    });
  });

  const search = (q: string) => request(app).get('/api/entries').query({ q });

  const ids = (response: { body: { data: Array<{ id: number }> } }): number[] =>
    response.body.data.map((entry) => entry.id);

  it('matches a single term case-insensitively across fields', async () => {
    const response = await search('eliseo');

    expect(response.status).toBe(200);
    expect(ids(response)).toEqual([1]);
    expect(response.body.meta.total).toBe(1);
  });

  it('requires every term to match, each in any field', async () => {
    // "Eliseo" only appears in the email, "laborum" in the name of entry 1
    // (and in the body of entry 9, which lacks "Eliseo").
    const response = await search('eliseo laborum');

    expect(ids(response)).toEqual([1]);
  });

  it('matches three terms spanning a newline in the body', async () => {
    const response = await search('molestiae atque adipisci');

    expect(ids(response)).toEqual([9]);
  });

  it('matches two terms separated by a real newline in the body', async () => {
    // Only entry 9 contains both: "atque" ends one line, "adipisci" starts
    // the next. A single-phrase pattern would miss it; term-splitting hits.
    const response = await search('atque adipisci');

    expect(ids(response)).toEqual([9]);
  });

  it('returns nothing when one term is absent everywhere', async () => {
    const response = await search('laborum absentterm');

    expect(response.body.data).toEqual([]);
    expect(response.body.meta.total).toBe(0);
  });

  it('finds a record by its id when the query is an integer', async () => {
    const response = await search('42');

    expect(ids(response)).toEqual([42]);
  });

  it('unions id and postId matches for an integer query', async () => {
    const response = await search('5');

    // id=4 has postId=5; no entry has id=5 here, and no text field contains "5".
    expect(ids(response)).toEqual([4]);
  });

  it('treats an all-whitespace query as no filter', async () => {
    const response = await search('   ');

    expect(response.body.meta.total).toBe(5);
  });

  it('paginates search results with the same meta contract', async () => {
    const response = await request(app)
      .get('/api/entries')
      .query({ q: 'quasi', page: 2, limit: 1 });

    expect(response.status).toBe(200);
    expect(response.body.meta).toEqual({ page: 2, limit: 1, total: 2 });
    expect(ids(response)).toEqual([3]);
  });

  it('survives an SQL injection attempt as a plain search string', async () => {
    const response = await search("'; DROP TABLE entries; --");

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(await db.entry.count()).toBe(5);
  });

  it('treats LIKE wildcards in the query as literal characters', async () => {
    const wildcard = await search('%');
    const underscore = await search('quasi_est');

    expect(wildcard.body.data).toEqual([]);
    expect(underscore.body.data).toEqual([]);
  });

  it('rejects invalid pagination on a search request too', async () => {
    const response = await request(app).get('/api/entries').query({ q: 'quasi', limit: -1 });

    expect(response.status).toBe(400);
  });

  it('rejects a query longer than the search budget', async () => {
    const response = await search('x'.repeat(MAX_SEARCH_QUERY_LENGTH + 1));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('treats backslashes in the query as literal characters', async () => {
    const response = await search('C:\\path\\to');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(await db.entry.count()).toBe(5);
  });

  it('handles a single-character search without errors', async () => {
    const response = await search('a');

    expect(response.status).toBe(200);
    expect(response.body.meta.total).toBeGreaterThan(0);
  });

  it('handles Unicode search terms correctly', async () => {
    await db.post.createMany({ data: [{ id: 99 }], skipDuplicates: true });
    await db.entry.create({
      data: {
        id: 900,
        postId: 99,
        name: 'Ünïcödé Tëst',
        email: 'uni@test.com',
        body: 'body with émojis 🎉 and accénts',
      },
    });

    const byName = await search('Ünïcödé');
    expect(ids(byName)).toContain(900);

    const byEmoji = await search('🎉');
    expect(ids(byEmoji)).toContain(900);
  });
});
