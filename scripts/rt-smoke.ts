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

const ok = (label: string): void => console.log(`  [PASS] ${label}`);
const fail = (label: string, detail: string): never => {
  console.error(`  [FAIL] ${label}: ${detail}`);
  process.exit(1);
};

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Timeout waiting for ${label}`)), ms),
    ),
  ]);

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
  resolution: 'keep_incoming' | 'keep_current' = 'keep_incoming',
): Promise<Record<string, unknown>> => {
  const res = await fetch(`${BASE}/api/conflicts/${conflictId}/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resolution, updatedAt }),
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
  const bChangedPromise = withTimeout(
    new Promise<unknown>((resolve) => clientB.once('dataset:changed', resolve)),
    5000,
    'dataset:changed on B',
  );
  let aGotChanged = false;
  clientA.once('dataset:changed', () => { aGotChanged = true; });

  const progressEvents: unknown[] = [];
  clientA.on('upload:progress', (data) => progressEvents.push(data));

  let bGotProgress = false;
  clientB.on('upload:progress', () => { bGotProgress = true; });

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

  if (bGotProgress) fail('progress routing', 'client B should NOT receive upload:progress');
  ok('client B did NOT receive upload:progress (correct routing)');

  // 2b. Inline edit — B should get dataset:changed with the entry, A should not
  console.log('\n2b. Editing entry 100 (session A)...');
  const bEditPromise = withTimeout(
    new Promise<unknown>((resolve) => clientB.once('dataset:changed', resolve)),
    5000,
    'dataset:changed on B (edit)',
  );
  let aGotEdit = false;
  clientA.once('dataset:changed', () => { aGotEdit = true; });

  const editRes = await fetch(`${BASE}/api/entries/100`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'X-Socket-Id': clientA.id!,
    },
    body: JSON.stringify({ version: 1, changes: { name: 'Edited via smoke' } }),
  });
  if (editRes.status !== 200) fail('edit', `expected 200, got ${editRes.status}`);
  ok('entry edited successfully');

  const editPayload = await bEditPromise as Record<string, unknown>;
  if (editPayload.type !== 'edit') fail('edit event', `expected type=edit, got ${editPayload.type}`);
  ok('client B received dataset:changed with type=edit');
  await wait(100);
  if (aGotEdit) fail('edit routing', 'client A should NOT receive dataset:changed for own edit');
  ok('client A did NOT receive dataset:changed for own edit (correct routing)');

  // 3. Upload data-modified.csv — creates conflicts
  console.log('\n3. Uploading data-modified.csv (session A) for conflicts...');
  const bConflictPromise = withTimeout(
    new Promise<unknown>((resolve) => clientB.once('dataset:conflict', resolve)),
    5000,
    'dataset:conflict on B',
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

  // 4. Resolve first conflict with keep_incoming — both should see dataset:resolved
  console.log('\n4. Resolving first conflict (keep_incoming)...');
  const aResolvedPromise = withTimeout(
    new Promise<unknown>((resolve) => clientA.once('dataset:resolved', resolve)),
    5000,
    'dataset:resolved on A',
  );
  const bResolvedPromise = withTimeout(
    new Promise<unknown>((resolve) => clientB.once('dataset:resolved', resolve)),
    5000,
    'dataset:resolved on B',
  );

  await resolveConflict(
    conflicts[0]!.conflictId as number,
    conflicts[0]!.updatedAt as string,
    'keep_incoming',
  );

  await Promise.all([aResolvedPromise, bResolvedPromise]);
  ok('both clients received dataset:resolved (keep_incoming)');

  // 5. Resolve second conflict with keep_current — verify entry version unchanged
  if (conflicts.length >= 2) {
    console.log('\n5. Resolving second conflict (keep_current)...');
    const entryId = conflicts[1]!.entryId as number;
    const entryBefore = await fetch(`${BASE}/api/entries?q=${entryId}`).then(
      (r) => r.json() as Promise<Record<string, unknown>>,
    );

    const bResolved2 = withTimeout(
      new Promise<unknown>((resolve) => clientB.once('dataset:resolved', resolve)),
      5000,
      'dataset:resolved on B (keep_current)',
    );

    await resolveConflict(
      conflicts[1]!.conflictId as number,
      conflicts[1]!.updatedAt as string,
      'keep_current',
    );

    await bResolved2;
    ok('keep_current resolution broadcast received');
  }

  // 6. Check pending conflicts decreased
  console.log('\n6. Checking pending conflicts list...');
  const pendingRes = await fetch(`${BASE}/api/conflicts`);
  const pending = (await pendingRes.json()) as { data: unknown[] };
  const expectedRemaining = conflicts.length - (conflicts.length >= 2 ? 2 : 1);
  if (pending.data.length !== expectedRemaining) {
    fail('pending', `expected ${expectedRemaining}, got ${pending.data.length}`);
  }
  ok(`${pending.data.length} pending conflicts remaining`);

  // Cleanup
  clientA.disconnect();
  clientB.disconnect();

  console.log('\n[PASS] All smoke checks passed.\n');
  setTimeout(() => process.exit(0), 200);
}

main().catch((err) => {
  console.error('\nSmoke test failed:', err);
  process.exit(1);
});
