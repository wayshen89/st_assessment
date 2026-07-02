#!/usr/bin/env npx tsx
/**
 * Real-time smoke test: connects two Socket.IO clients through nginx,
 * verifies the WebSocket transport is in use, and exercises the key
 * event routing paths (upload progress, dataset changed, conflict
 * resolution broadcast).
 *
 * Usage:
 *   npx tsx scripts/rt-smoke.ts [base-url]
 *
 * Default base URL: http://localhost:8080
 */

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { io, type Socket } from 'socket.io-client';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] ?? 'http://localhost:8080';

const ok = (label: string): void => console.log(`  ✓ ${label}`);
const fail = (label: string, detail: string): never => {
  console.error(`  ✗ ${label}: ${detail}`);
  process.exit(1);
};

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const connect = (): Promise<Socket> =>
  new Promise((resolve, reject) => {
    const s = io(BASE, { transports: ['websocket'], forceNew: true });
    const timer = setTimeout(() => reject(new Error('connection timeout')), 5000);
    s.on('connect', () => {
      clearTimeout(timer);
      resolve(s);
    });
    s.on('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

const uploadFile = async (filePath: string, socketId?: string): Promise<Record<string, unknown>> => {
  const fileBuffer = readFileSync(filePath);
  const boundary = '----Smoke' + Date.now();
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

  const res = await fetch(`${BASE}/api/upload`, { method: 'POST', headers, body });
  return (await res.json()) as Record<string, unknown>;
};

const resolveConflict = async (
  conflictId: number,
  updatedAt: string,
): Promise<Record<string, unknown>> => {
  const res = await fetch(`${BASE}/api/conflicts/${conflictId}/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resolution: 'keep_incoming', updatedAt }),
  });
  return (await res.json()) as Record<string, unknown>;
};

async function main(): Promise<void> {
  console.log(`\nrt-smoke against ${BASE}\n`);

  // 1. Connect two clients
  console.log('1. Connecting two WebSocket clients...');
  const clientA = await connect();
  const clientB = await connect();

  const transportA = (clientA as unknown as { io: { engine: { transport: { name: string } } } }).io
    .engine.transport.name;
  console.log(`   transport: ${transportA}`);
  if (transportA !== 'websocket') fail('transport', `expected websocket, got ${transportA}`);
  ok('both clients connected via websocket');

  // 2. Upload data.csv — B should get dataset:changed, A should not
  console.log('\n2. Uploading data.csv (session A)...');
  const bChangedPromise = new Promise<unknown>((resolve) =>
    clientB.once('dataset:changed', resolve),
  );
  let aGotChanged = false;
  clientA.once('dataset:changed', () => { aGotChanged = true; });

  const progressEvents: unknown[] = [];
  clientA.on('upload:progress', (data) => progressEvents.push(data));

  const upload1 = await uploadFile(join(__dirname, '..', 'data', 'data.csv'), clientA.id!);
  if (upload1.status !== 'completed') fail('upload', `expected completed, got ${upload1.status}`);
  ok(`uploaded ${upload1.imported} rows`);

  await bChangedPromise;
  ok('client B received dataset:changed');
  await wait(100);
  if (aGotChanged) fail('routing', 'client A should NOT receive dataset:changed for own upload');
  ok('client A did NOT receive dataset:changed (correct routing)');

  if (progressEvents.length >= 3) {
    ok(`client A received ${progressEvents.length} progress events`);
  } else {
    fail('progress', `expected >= 3 events, got ${progressEvents.length}`);
  }

  // 3. Upload data-modified.csv — creates conflicts
  console.log('\n3. Uploading data-modified.csv (session A) for conflicts...');
  const bConflictPromise = new Promise<unknown>((resolve) =>
    clientB.once('dataset:conflict', resolve),
  );

  const upload2 = await uploadFile(
    join(__dirname, '..', 'data', 'data-modified.csv'),
    clientA.id!,
  );
  if (upload2.status !== 'completed_with_conflicts') {
    fail('upload2', `expected completed_with_conflicts, got ${upload2.status}`);
  }
  const conflicts = upload2.conflicts as Record<string, unknown>[];
  ok(`${conflicts.length} conflicts detected`);

  await bConflictPromise;
  ok('client B received dataset:conflict');

  // 4. Resolve one conflict — both should see dataset:resolved
  console.log('\n4. Resolving first conflict...');
  const aResolvedPromise = new Promise<unknown>((resolve) =>
    clientA.once('dataset:resolved', resolve),
  );
  const bResolvedPromise = new Promise<unknown>((resolve) =>
    clientB.once('dataset:resolved', resolve),
  );

  await resolveConflict(
    conflicts[0].conflictId as number,
    conflicts[0].updatedAt as string,
  );

  const [aResolved, bResolved] = await Promise.all([aResolvedPromise, bResolvedPromise]);
  ok('both clients received dataset:resolved');

  // 5. Check pending conflicts decreased
  console.log('\n5. Checking pending conflicts list...');
  const pendingRes = await fetch(`${BASE}/api/conflicts?status=pending`);
  const pending = (await pendingRes.json()) as { data: unknown[] };
  if (pending.data.length !== conflicts.length - 1) {
    fail('pending', `expected ${conflicts.length - 1}, got ${pending.data.length}`);
  }
  ok(`${pending.data.length} pending conflicts remaining`);

  // Cleanup
  clientA.disconnect();
  clientB.disconnect();

  console.log('\n✓ All smoke checks passed.\n');
  process.exit(0);
}

main().catch((err) => {
  console.error('\nSmoke test failed:', err);
  process.exit(1);
});
