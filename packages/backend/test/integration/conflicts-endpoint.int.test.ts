import { readFileSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import { type AddressInfo } from 'node:net';
import { join } from 'node:path';
import type { PrismaClient } from '@prisma/client';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { attachSocketIo } from '../../src/socket.js';
import { createTestDbClient } from '../helpers/test-db.js';
import { truncateAll } from '../helpers/truncate.js';

const DATA_DIR = join(__dirname, '..', '..', '..', '..', 'data');

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const collectEvents = (socket: ClientSocket, event: string): unknown[] => {
  const events: unknown[] = [];
  socket.on(event, (data: unknown) => events.push(data));
  return events;
};

describe('conflict resolution endpoints', () => {
  let db: PrismaClient;
  let httpServer: HttpServer;
  let port: number;
  const clients: ClientSocket[] = [];

  const url = (path: string): string => `http://localhost:${port}${path}`;

  const connectClient = async (): Promise<ClientSocket> => {
    const client = ioClient(url(''), { transports: ['websocket'], forceNew: true });
    clients.push(client);
    await new Promise<void>((resolve) => client.on('connect', resolve));
    return client;
  };

  const uploadFile = async (filePath: string): Promise<Record<string, unknown>> => {
    const fileBuffer = readFileSync(filePath);
    const boundary = '----Boundary' + Date.now();
    const fileName = filePath.split('/').pop()!;
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: text/csv\r\n\r\n`,
      ),
      fileBuffer,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const res = await fetch(url('/api/upload'), {
      method: 'POST',
      headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
      body,
    });
    return (await res.json()) as Record<string, unknown>;
  };

  const resolveConflict = async (
    conflictId: number,
    payload: Record<string, unknown>,
    socketId?: string,
  ): Promise<{ status: number; body: Record<string, unknown> }> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (socketId) headers['X-Socket-Id'] = socketId;
    const res = await fetch(url(`/api/conflicts/${conflictId}/resolve`), {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };

  beforeAll(async () => {
    db = createTestDbClient();
    httpServer = createServer();
    const { broadcast } = attachSocketIo(httpServer);
    const app = createApp({ db, broadcast });
    httpServer.on('request', app);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => {
        port = (httpServer.address() as AddressInfo).port;
        resolve();
      });
    });
  });

  beforeEach(async () => {
    await truncateAll(db);
  });

  afterEach(() => {
    for (const c of clients) {
      c.removeAllListeners();
      c.disconnect();
    }
    clients.length = 0;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await db.$disconnect();
  });

  const seedConflicts = async (): Promise<Record<string, unknown>[]> => {
    await uploadFile(join(DATA_DIR, 'data.csv'));
    const result = await uploadFile(join(DATA_DIR, 'data-modified.csv'));
    return result.conflicts as Record<string, unknown>[];
  };

  it('resolves with keep_incoming and updates the entry', async () => {
    const conflicts = await seedConflicts();
    const conflict = conflicts[0]!;

    const result = await resolveConflict(conflict.conflictId as number, {
      resolution: 'keep_incoming',
      updatedAt: conflict.updatedAt,
    });

    expect(result.status).toBe(200);
    const data = result.body.data as Record<string, unknown>;
    expect(data).toHaveProperty('resolution', 'keep_incoming');
    expect(data).toHaveProperty('updatedEntry');
    const entry = data.updatedEntry as Record<string, unknown>;
    expect(entry.version).toBe(2);

    // Verify entry actually updated in DB
    const dbEntry = await db.entry.findUnique({ where: { id: conflict.entryId as number } });
    expect(dbEntry?.version).toBe(2);
  });

  it('resolves with keep_current without updating the entry', async () => {
    const conflicts = await seedConflicts();
    const conflict = conflicts[0]!;

    const entryBefore = await db.entry.findUnique({
      where: { id: conflict.entryId as number },
    });

    const result = await resolveConflict(conflict.conflictId as number, {
      resolution: 'keep_current',
      updatedAt: conflict.updatedAt,
    });

    expect(result.status).toBe(200);
    const data = result.body.data as Record<string, unknown>;
    expect(data).toHaveProperty('resolution', 'keep_current');

    const entryAfter = await db.entry.findUnique({
      where: { id: conflict.entryId as number },
    });
    expect(entryAfter?.version).toBe(entryBefore?.version);
  });

  it('returns 409 when two sessions race to resolve the same conflict', async () => {
    const conflicts = await seedConflicts();
    const conflict = conflicts[0]!;

    const [res1, res2] = await Promise.all([
      resolveConflict(conflict.conflictId as number, {
        resolution: 'keep_incoming',
        updatedAt: conflict.updatedAt,
      }),
      resolveConflict(conflict.conflictId as number, {
        resolution: 'keep_current',
        updatedAt: conflict.updatedAt,
      }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const loser = res1.status === 409 ? res1 : res2;
    expect((loser.body as Record<string, unknown>).error).toHaveProperty(
      'code',
      'CONFLICT_ALREADY_RESOLVED',
    );
  });

  it('returns 409 when the conflict was superseded (updatedAt mismatch)', async () => {
    const conflicts = await seedConflicts();
    const conflict = conflicts[0]!;

    // A third upload supersedes the conflict
    await uploadFile(join(DATA_DIR, 'data-modified.csv'));

    const result = await resolveConflict(conflict.conflictId as number, {
      resolution: 'keep_incoming',
      updatedAt: conflict.updatedAt,
    });

    expect(result.status).toBe(409);
    expect((result.body as Record<string, unknown>).error).toHaveProperty(
      'code',
      'CONFLICT_ALREADY_RESOLVED',
    );
  });

  it('broadcasts dataset:resolved to the entire room', async () => {
    const conflicts = await seedConflicts();
    const conflict = conflicts[0]!;

    const resolver = await connectClient();
    const viewer = await connectClient();

    const resolverEvents = collectEvents(resolver, 'dataset:resolved');
    const viewerEvents = collectEvents(viewer, 'dataset:resolved');

    await resolveConflict(conflict.conflictId as number, {
      resolution: 'keep_incoming',
      updatedAt: conflict.updatedAt,
    });
    await wait(200);

    expect(resolverEvents).toHaveLength(1);
    expect(viewerEvents).toHaveLength(1);
    const payload = viewerEvents[0] as Record<string, unknown>;
    expect(payload).toHaveProperty('conflictId', conflict.conflictId);
    expect(payload).toHaveProperty('resolution', 'keep_incoming');
    expect(payload).toHaveProperty('entryId');
  });

  it('lists pending conflicts via GET /api/conflicts?status=pending', async () => {
    const conflicts = await seedConflicts();

    const res = await fetch(url('/api/conflicts?status=pending'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    const data = body.data as unknown[];
    expect(data.length).toBe(conflicts.length);

    // Resolve one and verify the list shrinks
    const first = conflicts[0]!;
    await resolveConflict(first.conflictId as number, {
      resolution: 'keep_current',
      updatedAt: first.updatedAt,
    });

    const res2 = await fetch(url('/api/conflicts?status=pending'));
    const body2 = (await res2.json()) as Record<string, unknown>;
    expect((body2.data as unknown[]).length).toBe(conflicts.length - 1);
  });

  it('returns 404 for a nonexistent conflict id', async () => {
    const result = await resolveConflict(999999, {
      resolution: 'keep_incoming',
      updatedAt: new Date().toISOString(),
    });
    expect(result.status).toBe(404);
  });

  it('returns 400 for invalid resolution value', async () => {
    const conflicts = await seedConflicts();
    const conflict = conflicts[0]!;
    const result = await resolveConflict(conflict.conflictId as number, {
      resolution: 'invalid_choice',
      updatedAt: conflict.updatedAt as string,
    });
    expect(result.status).toBe(400);
  });
});
