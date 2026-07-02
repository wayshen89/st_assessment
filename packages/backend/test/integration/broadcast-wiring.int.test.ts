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

const connectClient = (port: number): ClientSocket =>
  ioClient(`http://localhost:${port}`, {
    transports: ['websocket'],
    forceNew: true,
  });

const collectEvents = (socket: ClientSocket, event: string): unknown[] => {
  const events: unknown[] = [];
  socket.on(event, (data: unknown) => events.push(data));
  return events;
};

describe('broadcast wiring (upload + edit → socket events)', () => {
  let db: PrismaClient;
  let httpServer: HttpServer;
  let port: number;
  const clients: ClientSocket[] = [];

  const createConnectedClient = async (): Promise<ClientSocket> => {
    const client = connectClient(port);
    clients.push(client);
    await new Promise<void>((resolve) => client.on('connect', resolve));
    return client;
  };

  const uploadFile = async (
    filePath: string,
    socketId?: string,
  ): Promise<{ status: number; body: Record<string, unknown> }> => {
    const fileBuffer = readFileSync(filePath);
    const boundary = '----TestBoundary' + Date.now();
    const fileName = filePath.split('/').pop()!;
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: text/csv\r\n\r\n`),
      fileBuffer,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const headers: Record<string, string> = {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    };
    if (socketId) headers['X-Socket-Id'] = socketId;

    const res = await fetch(`http://localhost:${port}/api/upload`, {
      method: 'POST',
      headers,
      body,
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };

  const patchEntry = async (
    id: number,
    payload: Record<string, unknown>,
    socketId?: string,
  ): Promise<{ status: number; body: Record<string, unknown> }> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (socketId) headers['X-Socket-Id'] = socketId;

    const res = await fetch(`http://localhost:${port}/api/entries/${id}`, {
      method: 'PATCH',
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

  afterEach(() => {
    for (const c of clients) {
      c.removeAllListeners();
      c.disconnect();
    }
    clients.length = 0;
  });

  beforeEach(async () => {
    await truncateAll(db);
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await db.$disconnect();
  });

  it('broadcasts dataset:changed to others on fresh upload (uploader excluded)', async () => {
    const uploader = await createConnectedClient();
    const viewer = await createConnectedClient();

    const uploaderChanged = collectEvents(uploader, 'dataset:changed');
    const viewerChanged = collectEvents(viewer, 'dataset:changed');

    const result = await uploadFile(join(DATA_DIR, 'data.csv'), uploader.id!);
    expect(result.status).toBe(201);
    await wait(200);

    expect(uploaderChanged).toHaveLength(0);
    expect(viewerChanged).toHaveLength(1);
    const payload = viewerChanged[0] as Record<string, unknown>;
    expect(payload).toHaveProperty('type', 'upload');
    expect(payload).toHaveProperty('inserted', 500);
  });

  it('broadcasts dataset:conflict on upload with conflicts (uploader excluded)', async () => {
    // First upload to establish baseline
    await uploadFile(join(DATA_DIR, 'data.csv'));
    await wait(100);

    const uploader = await createConnectedClient();
    const viewer = await createConnectedClient();

    const uploaderConflict = collectEvents(uploader, 'dataset:conflict');
    const viewerConflict = collectEvents(viewer, 'dataset:conflict');
    const viewerChanged = collectEvents(viewer, 'dataset:changed');

    const result = await uploadFile(join(DATA_DIR, 'data-modified.csv'), uploader.id!);
    expect(result.status).toBe(201);
    expect(result.body.status).toBe('completed_with_conflicts');
    await wait(200);

    expect(uploaderConflict).toHaveLength(0);
    expect(viewerConflict).toHaveLength(1);
    const conflictPayload = viewerConflict[0] as Record<string, unknown>;
    expect(conflictPayload).toHaveProperty('conflicts');
    expect(Array.isArray(conflictPayload.conflicts)).toBe(true);
    expect((conflictPayload.conflicts as unknown[]).length).toBeGreaterThan(0);

    // Also emits dataset:changed for the newly inserted rows
    expect(viewerChanged).toHaveLength(1);
  });

  it('broadcasts updated conflict payload on supersede upload', async () => {
    // Two uploads to create then supersede conflicts
    await uploadFile(join(DATA_DIR, 'data.csv'));
    await uploadFile(join(DATA_DIR, 'data-modified.csv'));
    await wait(100);

    const uploader = await createConnectedClient();
    const viewer = await createConnectedClient();

    const viewerConflict = collectEvents(viewer, 'dataset:conflict');

    // Third upload of same modified file → supersede the pending conflicts
    const result = await uploadFile(join(DATA_DIR, 'data-modified.csv'), uploader.id!);
    expect(result.status).toBe(201);
    await wait(200);

    expect(viewerConflict).toHaveLength(1);
    const payload = viewerConflict[0] as Record<string, unknown>;
    expect(payload).toHaveProperty('conflicts');
  });

  it('broadcasts dataset:changed on inline edit (editor excluded)', async () => {
    await uploadFile(join(DATA_DIR, 'data.csv'));
    await wait(100);

    const editor = await createConnectedClient();
    const viewer = await createConnectedClient();

    const editorChanged = collectEvents(editor, 'dataset:changed');
    const viewerChanged = collectEvents(viewer, 'dataset:changed');

    const result = await patchEntry(
      100,
      { version: 1, changes: { name: 'Edited Name' } },
      editor.id!,
    );
    expect(result.status).toBe(200);
    await wait(200);

    expect(editorChanged).toHaveLength(0);
    expect(viewerChanged).toHaveLength(1);
    const payload = viewerChanged[0] as Record<string, unknown>;
    expect(payload).toHaveProperty('type', 'edit');
    expect(payload).toHaveProperty('entry');
    expect((payload.entry as Record<string, unknown>).name).toBe('Edited Name');
  });

  it('emits upload:progress to the uploader during processing stages', async () => {
    const uploader = await createConnectedClient();
    const viewer = await createConnectedClient();

    const uploaderProgress = collectEvents(uploader, 'upload:progress');
    const viewerProgress = collectEvents(viewer, 'upload:progress');

    await uploadFile(join(DATA_DIR, 'data.csv'), uploader.id!);
    await wait(200);

    // The upload pipeline emits progress at parse, validate, store, and complete stages
    expect(uploaderProgress.length).toBeGreaterThanOrEqual(4);
    const stages = uploaderProgress.map((e) => (e as Record<string, unknown>).stage);
    expect(stages).toContain('parsing');
    expect(stages).toContain('validating');
    expect(stages).toContain('storing');
    expect(stages).toContain('complete');

    expect(viewerProgress).toHaveLength(0);
  });
});
