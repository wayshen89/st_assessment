import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '../lib/api.js';
import type { Entry } from '../types.js';
import { EditDialog } from './EditDialog.js';

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

const makeEntry = (overrides: Partial<Entry> = {}): Entry => ({
  id: 42,
  postId: 5,
  name: 'Alice',
  email: 'alice@test.com',
  body: 'Hello world',
  version: 3,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...overrides,
});

describe('EditDialog', () => {
  it('displays entry id and postId as read-only info', () => {
    render(
      <EditDialog
        entry={makeEntry()}
        hasPendingConflict={false}
        onSave={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(/Entry #42/)).toBeInTheDocument();
    expect(screen.getByText(/Post ID: 5/)).toBeInTheDocument();
  });

  it('pre-fills form with entry values', () => {
    render(
      <EditDialog
        entry={makeEntry()}
        hasPendingConflict={false}
        onSave={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Name')).toHaveValue('Alice');
    expect(screen.getByLabelText('Email')).toHaveValue('alice@test.com');
    expect(screen.getByLabelText('Body')).toHaveValue('Hello world');
  });

  it('calls onSave with only changed fields', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue({});
    render(
      <EditDialog
        entry={makeEntry()}
        hasPendingConflict={false}
        onSave={onSave}
        onClose={vi.fn()}
      />,
    );

    const nameInput = screen.getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Bob');
    await user.click(screen.getByText('Save'));

    expect(onSave).toHaveBeenCalledWith({
      id: 42,
      version: 3,
      changes: { name: 'Bob' },
    });
  });

  it('closes without saving when no changes are made', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(
      <EditDialog
        entry={makeEntry()}
        hasPendingConflict={false}
        onSave={onSave}
        onClose={onClose}
      />,
    );

    await user.click(screen.getByText('Save'));
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('shows version conflict error on 409 VERSION_CONFLICT', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockRejectedValue(
      new ApiError(409, 'VERSION_CONFLICT', 'stale version'),
    );
    render(
      <EditDialog
        entry={makeEntry()}
        hasPendingConflict={false}
        onSave={onSave}
        onClose={vi.fn()}
      />,
    );

    const nameInput = screen.getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'X');
    await user.click(screen.getByText('Save'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /modified by another user/,
    );
  });

  it('shows pending conflict error on 409 PENDING_CONFLICT', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockRejectedValue(
      new ApiError(409, 'PENDING_CONFLICT', 'pending conflict'),
    );
    render(
      <EditDialog
        entry={makeEntry()}
        hasPendingConflict={false}
        onSave={onSave}
        onClose={vi.fn()}
      />,
    );

    const nameInput = screen.getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'X');
    await user.click(screen.getByText('Save'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /pending conflict/,
    );
  });

  it('disables all inputs and Save button when hasPendingConflict is true', () => {
    render(
      <EditDialog
        entry={makeEntry()}
        hasPendingConflict={true}
        onSave={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Name')).toBeDisabled();
    expect(screen.getByLabelText('Email')).toBeDisabled();
    expect(screen.getByLabelText('Body')).toBeDisabled();
    expect(screen.getByText('Save')).toBeDisabled();
  });

  it('shows the pending conflict warning banner', () => {
    render(
      <EditDialog
        entry={makeEntry()}
        hasPendingConflict={true}
        onSave={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(/pending conflict/i)).toBeInTheDocument();
  });

  it('calls onClose when Cancel is clicked', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <EditDialog
        entry={makeEntry()}
        hasPendingConflict={false}
        onSave={vi.fn()}
        onClose={onClose}
      />,
    );

    await user.click(screen.getByText('Cancel'));
    expect(onClose).toHaveBeenCalled();
  });
});
