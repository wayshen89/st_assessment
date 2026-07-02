import { createServer, type Server as HttpServer } from 'node:http';
import { type AddressInfo } from 'node:net';
import { Server as IoServer } from 'socket.io';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { BroadcastService } from '../../src/services/broadcast.js';
import { attachSocketIo, ROOM_NAME } from '../../src/socket.js';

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

describe('socket.io routing', () => {
  let httpServer: HttpServer;
  let ioServer: IoServer;
  let broadcast: BroadcastService;
  let port: number;
  const clients: ClientSocket[] = [];

  beforeAll(async () => {
    httpServer = createServer();
    const result = attachSocketIo(httpServer);
    ioServer = result.io;
    broadcast = result.broadcast;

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

  afterAll(async () => {
    ioServer.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  });

  const createConnectedClient = async (): Promise<ClientSocket> => {
    const client = connectClient(port);
    clients.push(client);
    await new Promise<void>((resolve) => client.on('connect', resolve));
    return client;
  };

  it('joins the shared room on connection', async () => {
    const client = await createConnectedClient();
    // Give the server a tick to process the join
    await wait(50);
    const sockets = await ioServer.in(ROOM_NAME).fetchSockets();
    const ids = sockets.map((s) => s.id);
    expect(ids).toContain(client.id);
  });

  it('sends upload:progress only to the uploader', async () => {
    const uploader = await createConnectedClient();
    const bystander = await createConnectedClient();

    const uploaderEvents = collectEvents(uploader, 'upload:progress');
    const bystanderEvents = collectEvents(bystander, 'upload:progress');

    broadcast.uploadProgress(uploader.id!, { stage: 'parsing', percent: 50 });
    await wait(100);

    expect(uploaderEvents).toHaveLength(1);
    expect(uploaderEvents[0]).toEqual({ stage: 'parsing', percent: 50 });
    expect(bystanderEvents).toHaveLength(0);
  });

  it('sends dataset:changed to room except the sender', async () => {
    const sender = await createConnectedClient();
    const receiver = await createConnectedClient();

    const senderEvents = collectEvents(sender, 'dataset:changed');
    const receiverEvents = collectEvents(receiver, 'dataset:changed');

    const payload = { type: 'upload', inserted: 5 };
    broadcast.datasetChanged(sender.id!, payload);
    await wait(100);

    expect(senderEvents).toHaveLength(0);
    expect(receiverEvents).toHaveLength(1);
    expect(receiverEvents[0]).toEqual(payload);
  });

  it('sends dataset:conflict to room except the uploader', async () => {
    const uploader = await createConnectedClient();
    const viewer = await createConnectedClient();

    const uploaderEvents = collectEvents(uploader, 'dataset:conflict');
    const viewerEvents = collectEvents(viewer, 'dataset:conflict');

    const payload = { conflicts: [{ entryId: 1 }] };
    broadcast.datasetConflict(uploader.id!, payload);
    await wait(100);

    expect(uploaderEvents).toHaveLength(0);
    expect(viewerEvents).toHaveLength(1);
    expect(viewerEvents[0]).toEqual(payload);
  });

  it('sends dataset:resolved to the entire room INCLUDING the resolver', async () => {
    const resolver = await createConnectedClient();
    const viewer = await createConnectedClient();

    const resolverEvents = collectEvents(resolver, 'dataset:resolved');
    const viewerEvents = collectEvents(viewer, 'dataset:resolved');

    const payload = { conflictId: 42, resolution: 'keep_incoming' };
    broadcast.datasetResolved(payload);
    await wait(100);

    expect(resolverEvents).toHaveLength(1);
    expect(resolverEvents[0]).toEqual(payload);
    expect(viewerEvents).toHaveLength(1);
    expect(viewerEvents[0]).toEqual(payload);
  });

  it('does not leak events between rooms (only the shared room receives)', async () => {
    const inRoom = await createConnectedClient();
    // Create a raw client that does NOT join the room
    const outsider = connectClient(port);
    clients.push(outsider);
    await new Promise<void>((resolve) => outsider.on('connect', resolve));
    // Manually leave the room
    const serverSocket = (await ioServer.fetchSockets()).find(
      (s) => s.id === outsider.id,
    );
    serverSocket?.leave(ROOM_NAME);
    await wait(50);

    const inRoomEvents = collectEvents(inRoom, 'dataset:changed');
    const outsiderEvents = collectEvents(outsider, 'dataset:changed');

    broadcast.datasetChanged('nonexistent-socket', { type: 'test' });
    await wait(100);

    expect(inRoomEvents).toHaveLength(1);
    expect(outsiderEvents).toHaveLength(0);
  });

  it('handles broadcast when the sender socket id does not exist', async () => {
    const viewer = await createConnectedClient();
    const events = collectEvents(viewer, 'dataset:changed');

    // Sender socket does not exist — should still broadcast to room
    broadcast.datasetChanged('nonexistent-socket-id', { type: 'orphan' });
    await wait(100);

    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ type: 'orphan' });
  });
});
