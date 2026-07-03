import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { Conflict } from '../hooks/useConflicts.js';
import { ConflictPanel } from './ConflictPanel.js';

const makeConflict = (overrides: Partial<Conflict> = {}): Conflict => ({
  id: 1,
  entryId: 42,
  entryVersion: 1,
  oldValues: { postId: 1, id: 42, name: 'Old Name', email: 'old@test.com', body: 'old body' },
  newValues: { postId: 1, id: 42, name: 'New Name', email: 'old@test.com', body: 'new body' },
  fieldDiffs: [
    { field: 'name', oldValue: 'Old Name', newValue: 'New Name' },
    { field: 'body', oldValue: 'old body', newValue: 'new body' },
  ],
  updatedAt: '2026-01-01T00:00:00Z',
  createdAt: '2026-01-01T00:00:00Z',
  ...overrides,
});

describe('ConflictPanel', () => {
  it('renders nothing when there are no conflicts', () => {
    const { container } = render(
      <ConflictPanel conflicts={[]} onResolve={vi.fn()} resolvingIds={new Set()} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('shows the count of pending conflicts', () => {
    const conflicts = [makeConflict({ id: 1 }), makeConflict({ id: 2, entryId: 43 })];
    render(
      <ConflictPanel conflicts={conflicts} onResolve={vi.fn()} resolvingIds={new Set()} />,
    );
    expect(screen.getByText(/2 pending conflicts/)).toBeInTheDocument();
  });

  it('shows singular "conflict" for one item', () => {
    render(
      <ConflictPanel conflicts={[makeConflict()]} onResolve={vi.fn()} resolvingIds={new Set()} />,
    );
    expect(screen.getByText(/1 pending conflict$/)).toBeInTheDocument();
  });

  it('highlights changed fields and de-emphasizes unchanged ones', () => {
    render(
      <ConflictPanel conflicts={[makeConflict()]} onResolve={vi.fn()} resolvingIds={new Set()} />,
    );
    expect(screen.getByText('Old Name')).toBeInTheDocument();
    expect(screen.getByText('New Name')).toBeInTheDocument();
    expect(screen.getByText('old body')).toBeInTheDocument();
    expect(screen.getByText('new body')).toBeInTheDocument();
  });

  it('highlights changed fields with bg-yellow-50 and de-emphasizes unchanged (FR-505)', () => {
    render(
      <ConflictPanel conflicts={[makeConflict()]} onResolve={vi.fn()} resolvingIds={new Set()} />,
    );
    const nameRow = screen.getByText('Old Name').closest('tr')!;
    expect(nameRow.className).toContain('bg-yellow-50');

    const emailRow = screen.getAllByText('old@test.com')[0]!.closest('tr')!;
    expect(emailRow.className).toContain('text-gray-400');
    expect(emailRow.className).not.toContain('bg-yellow-50');
  });

  it('escapes script tags in diff values (FR-407)', () => {
    const conflict = makeConflict({
      oldValues: { postId: 1, id: 42, name: 'safe', email: 'a@b.com', body: '<script>alert(1)</script>' },
      newValues: { postId: 1, id: 42, name: 'safe', email: 'a@b.com', body: 'clean' },
      fieldDiffs: [{ field: 'body', oldValue: '<script>alert(1)</script>', newValue: 'clean' }],
    });
    render(
      <ConflictPanel conflicts={[conflict]} onResolve={vi.fn()} resolvingIds={new Set()} />,
    );
    expect(screen.getByText('<script>alert(1)</script>')).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
  });

  it('calls onResolve with keep_current when Keep Current is clicked', async () => {
    const user = userEvent.setup();
    const onResolve = vi.fn();
    render(
      <ConflictPanel conflicts={[makeConflict()]} onResolve={onResolve} resolvingIds={new Set()} />,
    );

    await user.click(screen.getByText('Keep Current'));
    expect(onResolve).toHaveBeenCalledWith(1, 'keep_current', '2026-01-01T00:00:00Z');
  });

  it('calls onResolve with keep_incoming when Keep Incoming is clicked', async () => {
    const user = userEvent.setup();
    const onResolve = vi.fn();
    render(
      <ConflictPanel conflicts={[makeConflict()]} onResolve={onResolve} resolvingIds={new Set()} />,
    );

    await user.click(screen.getByText('Keep Incoming'));
    expect(onResolve).toHaveBeenCalledWith(1, 'keep_incoming', '2026-01-01T00:00:00Z');
  });

  it('disables buttons when the conflict is being resolved', () => {
    render(
      <ConflictPanel
        conflicts={[makeConflict()]}
        onResolve={vi.fn()}
        resolvingIds={new Set([1])}
      />,
    );
    expect(screen.getByText('Keep Current')).toBeDisabled();
    expect(screen.getByText('Keep Incoming')).toBeDisabled();
  });
});
