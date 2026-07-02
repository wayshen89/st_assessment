import type { EntryRow } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { reconcile, type ExistingEntry } from '../../src/services/reconciler.js';
import type { ValidatedRow } from '../../src/services/validation.js';

const incomingRow = (id: number, overrides: Partial<EntryRow> = {}): ValidatedRow => ({
  rowNumber: id + 1,
  entry: {
    postId: Math.ceil(id / 5),
    id,
    name: `name ${id}`,
    email: `user${id}@example.com`,
    body: `body ${id}`,
    ...overrides,
  },
});

const existingEntry = (id: number, overrides: Partial<ExistingEntry> = {}): ExistingEntry => ({
  postId: Math.ceil(id / 5),
  id,
  name: `name ${id}`,
  email: `user${id}@example.com`,
  body: `body ${id}`,
  version: 1,
  ...overrides,
});

describe('reconcile', () => {
  it('classifies everything as new when the database is empty', () => {
    const result = reconcile([incomingRow(1), incomingRow(2)], []);

    expect(result.newRows).toHaveLength(2);
    expect(result.unchanged).toHaveLength(0);
    expect(result.conflicts).toHaveLength(0);
  });

  it('classifies an identical row as unchanged', () => {
    const result = reconcile([incomingRow(1)], [existingEntry(1)]);

    expect(result.newRows).toHaveLength(0);
    expect(result.unchanged).toHaveLength(1);
    expect(result.conflicts).toHaveLength(0);
  });

  it('classifies a row with one changed field as a conflict with a single field diff', () => {
    const result = reconcile(
      [incomingRow(1, { name: 'renamed' })],
      [existingEntry(1)],
    );

    expect(result.conflicts).toHaveLength(1);
    const conflict = result.conflicts[0];
    expect(conflict?.existing.id).toBe(1);
    expect(conflict?.incoming.entry.name).toBe('renamed');
    expect(conflict?.fieldDiffs).toEqual([
      { field: 'name', oldValue: 'name 1', newValue: 'renamed' },
    ]);
  });

  it('lists every changed field in the diff, in a stable order', () => {
    const result = reconcile(
      [incomingRow(1, { email: 'new@example.com', body: 'rewritten', name: 'renamed' })],
      [existingEntry(1)],
    );

    expect(result.conflicts[0]?.fieldDiffs).toEqual([
      { field: 'name', oldValue: 'name 1', newValue: 'renamed' },
      { field: 'email', oldValue: 'user1@example.com', newValue: 'new@example.com' },
      { field: 'body', oldValue: 'body 1', newValue: 'rewritten' },
    ]);
  });

  it('treats a changed postId as a conflicting field too', () => {
    const result = reconcile([incomingRow(1, { postId: 99 })], [existingEntry(1)]);

    expect(result.conflicts[0]?.fieldDiffs).toEqual([
      { field: 'postId', oldValue: 1, newValue: 99 },
    ]);
  });

  it('carries the existing version into the conflict for optimistic locking', () => {
    const result = reconcile(
      [incomingRow(1, { name: 'renamed' })],
      [existingEntry(1, { version: 7 })],
    );

    expect(result.conflicts[0]?.existing.version).toBe(7);
  });

  it('splits 500 rows into 490 new, 5 unchanged, and 5 conflicts', () => {
    const incoming = Array.from({ length: 500 }, (_, i) => incomingRow(i + 1));
    const untouchedCopies = Array.from({ length: 5 }, (_, i) => existingEntry(i + 1));
    const editedCopies = Array.from({ length: 5 }, (_, i) =>
      existingEntry(i + 6, { body: 'edited elsewhere' }),
    );

    const result = reconcile(incoming, [...untouchedCopies, ...editedCopies]);

    expect(result.newRows).toHaveLength(490);
    expect(result.unchanged).toHaveLength(5);
    expect(result.conflicts).toHaveLength(5);
    expect(result.conflicts.map((c) => c.existing.id)).toEqual([6, 7, 8, 9, 10]);
    expect(result.conflicts.every((c) => c.fieldDiffs.length === 1)).toBe(true);
  });
});
