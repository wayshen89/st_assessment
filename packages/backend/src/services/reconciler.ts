import type { ValidatedRow } from './validation.js';

/** The slice of a stored entry the reconciler compares against. */
export interface ExistingEntry {
  id: number;
  postId: number;
  name: string;
  email: string;
  body: string;
  /** Current version, captured into the conflict for optimistic locking. */
  version: number;
}

export type ComparedField = 'postId' | 'name' | 'email' | 'body';

// A type alias (not an interface) so diff arrays are structurally assignable
// to JSON column inputs without casts.
export type FieldDiff = {
  field: ComparedField;
  oldValue: string | number;
  newValue: string | number;
};

export interface ConflictCandidate {
  incoming: ValidatedRow;
  existing: ExistingEntry;
  /** Only the fields that actually changed; the UI greys out the rest. */
  fieldDiffs: FieldDiff[];
}

export interface ReconciliationResult {
  newRows: ValidatedRow[];
  unchanged: ValidatedRow[];
  conflicts: ConflictCandidate[];
}

const COMPARED_FIELDS: ComparedField[] = ['postId', 'name', 'email', 'body'];

/**
 * Pure classification of validated rows against the current dataset:
 * unknown id -> new; known id with identical fields -> unchanged (skipped);
 * known id with any differing field -> conflict, with the per-field diff
 * pre-computed for the diff UI.
 */
export const reconcile = (
  incoming: ValidatedRow[],
  existing: ExistingEntry[],
): ReconciliationResult => {
  const existingById = new Map(existing.map((entry) => [entry.id, entry]));

  const result: ReconciliationResult = { newRows: [], unchanged: [], conflicts: [] };

  for (const row of incoming) {
    const current = existingById.get(row.entry.id);
    if (!current) {
      result.newRows.push(row);
      continue;
    }

    const fieldDiffs: FieldDiff[] = COMPARED_FIELDS.filter(
      (field) => row.entry[field] !== current[field],
    ).map((field) => ({
      field,
      oldValue: current[field],
      newValue: row.entry[field],
    }));

    if (fieldDiffs.length === 0) {
      result.unchanged.push(row);
    } else {
      result.conflicts.push({ incoming: row, existing: current, fieldDiffs });
    }
  }

  return result;
};
