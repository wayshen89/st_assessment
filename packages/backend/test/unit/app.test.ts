import { ErrorCode } from '@app/shared';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { ApiError } from '../../src/errors.js';

/** Stand-in for the database client; unit tests never open a connection. */
const fakeDb = (behavior: 'up' | 'down' = 'up'): PrismaClient =>
  ({
    $queryRaw:
      behavior === 'up'
        ? vi.fn().mockResolvedValue([{ ok: 1 }])
        : vi.fn().mockRejectedValue(new Error('connection refused')),
  }) as unknown as PrismaClient;

describe('createApp', () => {
  it('serves GET /health as 200 JSON when the database responds', async () => {
    const app = createApp({ db: fakeDb() });

    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toMatchObject({ status: 'ok' });
  });

  it('serves the health check under /api as well (nginx proxy path)', async () => {
    const app = createApp({ db: fakeDb() });

    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ok' });
  });

  it('reports 503 when the database is unreachable, without leaking the cause', async () => {
    const app = createApp({ db: fakeDb('down') });

    const response = await request(app).get('/health');

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ status: 'unavailable' });
    expect(JSON.stringify(response.body)).not.toContain('connection refused');
  });

  it('answers unknown routes with 404 JSON', async () => {
    const app = createApp({ db: fakeDb() });

    const response = await request(app).get('/no/such/route');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: ErrorCode.NOT_FOUND, message: expect.any(String) },
    });
  });

  it('turns an unexpected throw into 500 structured JSON without a stack trace', async () => {
    const app = createApp({ db: fakeDb(),
      registerTestRoutes: (router) => {
        router.get('/boom', () => {
          throw new Error('secret internal detail');
        });
      },
    });

    const response = await request(app).get('/boom');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: { code: ErrorCode.INTERNAL_ERROR, message: expect.any(String) },
    });
    const raw = JSON.stringify(response.body);
    expect(raw).not.toContain('secret internal detail');
    expect(raw).not.toContain('at '); // no stack frames
  });

  it('turns a rejected async handler into the same safe 500 JSON', async () => {
    const app = createApp({ db: fakeDb(),
      registerTestRoutes: (router) => {
        router.get('/async-boom', async () => {
          throw new Error('async secret');
        });
      },
    });

    const response = await request(app).get('/async-boom');

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe(ErrorCode.INTERNAL_ERROR);
    expect(JSON.stringify(response.body)).not.toContain('async secret');
  });

  it('renders ApiError with its own status, code, and message', async () => {
    const app = createApp({ db: fakeDb(),
      registerTestRoutes: (router) => {
        router.get('/teapot', () => {
          throw new ApiError(409, ErrorCode.PENDING_CONFLICT, 'resolve the conflict first', {
            entryId: 7,
          });
        });
      },
    });

    const response = await request(app).get('/teapot');

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: {
        code: ErrorCode.PENDING_CONFLICT,
        message: 'resolve the conflict first',
        details: { entryId: 7 },
      },
    });
  });

  it('rejects malformed JSON bodies with a 400 error envelope, not a crash', async () => {
    const app = createApp({ db: fakeDb() });

    const response = await request(app)
      .post('/api/echo-nothing')
      .set('content-type', 'application/json')
      .send('{not json');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });
});

describe('body-parser error family', () => {
  it('maps an oversized JSON body to 413, not a generic 500', async () => {
    const app = createApp({ db: fakeDb() });
    const hugeBody = JSON.stringify({ padding: 'x'.repeat(200_000) });

    const response = await request(app)
      .post('/api/anything')
      .set('content-type', 'application/json')
      .send(hugeBody);

    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe(ErrorCode.FILE_TOO_LARGE);
  });

  it('maps an unsupported charset to its own 4xx status, not a 500', async () => {
    const app = createApp({ db: fakeDb() });

    const response = await request(app)
      .post('/api/anything')
      .set('content-type', 'application/json; charset=unknown-8bit')
      .send('{}');

    expect(response.status).toBe(415);
    expect(response.body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });
});
