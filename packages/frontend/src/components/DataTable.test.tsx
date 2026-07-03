import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { Entry } from '../types.js';
import { DataTable } from './DataTable.js';

const makeEntry = (overrides: Partial<Entry> = {}): Entry => ({
  id: 1,
  postId: 1,
  name: 'Test User',
  email: 'test@example.com',
  body: 'A short body',
  version: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...overrides,
});

describe('DataTable', () => {
  it('renders column headers', () => {
    render(<DataTable entries={[]} isLoading={false} />);
    expect(screen.getByText('ID')).toBeInTheDocument();
    expect(screen.getByText('Post ID')).toBeInTheDocument();
    expect(screen.getByText('Name')).toBeInTheDocument();
    expect(screen.getByText('Email')).toBeInTheDocument();
    expect(screen.getByText('Body')).toBeInTheDocument();
  });

  it('shows "No entries found" when entries is empty', () => {
    render(<DataTable entries={[]} isLoading={false} />);
    expect(screen.getByText('No entries found.')).toBeInTheDocument();
  });

  it('renders skeleton rows when loading', () => {
    render(<DataTable entries={[]} isLoading={true} />);
    expect(screen.queryByText('No entries found.')).not.toBeInTheDocument();
    const rows = document.querySelectorAll('tbody tr');
    expect(rows.length).toBe(10);
  });

  it('renders entry data in table cells', () => {
    const entry = makeEntry({ id: 42, postId: 5, name: 'Alice', email: 'alice@test.com' });
    render(<DataTable entries={[entry]} isLoading={false} />);
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('alice@test.com')).toBeInTheDocument();
  });

  it('truncates body text longer than 100 chars with ellipsis', () => {
    const longBody = 'a'.repeat(150);
    const entry = makeEntry({ body: longBody });
    render(<DataTable entries={[entry]} isLoading={false} />);
    const cell = screen.getByText(/^a+…$/);
    expect(cell.textContent!.length).toBe(101);
  });

  it('shows short body text as-is', () => {
    const entry = makeEntry({ body: 'short body' });
    render(<DataTable entries={[entry]} isLoading={false} />);
    expect(screen.getByText('short body')).toBeInTheDocument();
  });

  it('expands body on row click and collapses on second click', async () => {
    const user = userEvent.setup();
    const fullBody = 'b'.repeat(150);
    const entry = makeEntry({ body: fullBody });
    render(<DataTable entries={[entry]} isLoading={false} />);

    const truncated = screen.getByText(/^b+…$/);
    expect(truncated.textContent!.length).toBe(101);

    await user.click(truncated.closest('tr')!);
    expect(screen.getByText(fullBody)).toBeInTheDocument();

    await user.click(screen.getByText(fullBody).closest('tr')!);
    expect(screen.getByText(/^b+…$/).textContent!.length).toBe(101);
  });

  it('renders body containing <script> as escaped text, never as HTML (FR-407)', () => {
    const xss = '<script>alert("xss")</script>';
    const entry = makeEntry({ body: xss });
    render(<DataTable entries={[entry]} isLoading={false} />);

    expect(screen.getByText(xss)).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
  });

  it('displays formula-prefixed values as-is without modification (FR-408)', () => {
    const formulaValues = ['=SUM(A1)', '+cmd', '-1+1', '@import'];
    const entries = formulaValues.map((val, i) =>
      makeEntry({ id: i + 1, body: val }),
    );
    render(<DataTable entries={entries} isLoading={false} />);

    for (const val of formulaValues) {
      expect(screen.getByText(val)).toBeInTheDocument();
    }
  });

  it('shows error state instead of empty when isError is true', () => {
    render(
      <DataTable entries={[]} isLoading={false} isError={true} errorMessage="Server error" />,
    );
    expect(screen.getByText('Server error')).toBeInTheDocument();
    expect(screen.queryByText('No entries found.')).not.toBeInTheDocument();
  });

  it('expands body via keyboard Enter', async () => {
    const user = userEvent.setup();
    const fullBody = 'c'.repeat(150);
    const entry = makeEntry({ body: fullBody });
    render(<DataTable entries={[entry]} isLoading={false} />);

    const row = screen.getByText(/^c+…$/).closest('tr')!;
    row.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByText(fullBody)).toBeInTheDocument();
  });
});
