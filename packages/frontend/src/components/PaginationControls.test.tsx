import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PaginationControls } from './PaginationControls.js';

describe('PaginationControls', () => {
  const defaults = {
    page: 1,
    limit: 25,
    total: 100,
    onPageChange: vi.fn(),
    onLimitChange: vi.fn(),
  };

  it('shows the current range and total', () => {
    render(<PaginationControls {...defaults} />);
    expect(screen.getByText('1–25 of 100')).toBeInTheDocument();
  });

  it('shows correct range on page 2', () => {
    render(<PaginationControls {...defaults} page={2} />);
    expect(screen.getByText('26–50 of 100')).toBeInTheDocument();
  });

  it('clamps the end to total on the last page', () => {
    render(<PaginationControls {...defaults} page={4} />);
    expect(screen.getByText('76–100 of 100')).toBeInTheDocument();
  });

  it('disables "Previous page" on page 1', () => {
    render(<PaginationControls {...defaults} />);
    expect(screen.getByLabelText('Previous page')).toBeDisabled();
  });

  it('disables "Next page" on the last page', () => {
    render(<PaginationControls {...defaults} page={4} />);
    expect(screen.getByLabelText('Next page')).toBeDisabled();
  });

  it('calls onPageChange when clicking next', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(<PaginationControls {...defaults} onPageChange={onPageChange} />);

    await user.click(screen.getByLabelText('Next page'));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('calls onPageChange when clicking previous', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(
      <PaginationControls
        {...defaults}
        page={2}
        onPageChange={onPageChange}
      />,
    );

    await user.click(screen.getByLabelText('Previous page'));
    expect(onPageChange).toHaveBeenCalledWith(1);
  });

  it('offers page size options 10, 25, 50, 100', () => {
    render(<PaginationControls {...defaults} />);
    const select = screen.getByLabelText('Rows per page');
    const options = Array.from(
      (select as HTMLSelectElement).options,
    ).map((o) => Number(o.value));
    expect(options).toEqual([10, 25, 50, 100]);
  });

  it('resets to page 1 when changing page size', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    const onLimitChange = vi.fn();
    render(
      <PaginationControls
        {...defaults}
        page={3}
        onPageChange={onPageChange}
        onLimitChange={onLimitChange}
      />,
    );

    await user.selectOptions(screen.getByLabelText('Rows per page'), '50');
    expect(onLimitChange).toHaveBeenCalledWith(50);
    expect(onPageChange).toHaveBeenCalledWith(1);
  });

  it('shows 0–0 of 0 when total is 0', () => {
    render(<PaginationControls {...defaults} total={0} />);
    expect(screen.getByText('0–0 of 0')).toBeInTheDocument();
  });

  it('clamps the last page range when total is not evenly divisible', () => {
    render(<PaginationControls {...defaults} total={101} page={5} />);
    expect(screen.getByText('101–101 of 101')).toBeInTheDocument();
  });

  it('shows a single item on the last page of an odd total', () => {
    render(<PaginationControls {...defaults} total={26} limit={25} page={2} />);
    expect(screen.getByText('26–26 of 26')).toBeInTheDocument();
    expect(screen.getByLabelText('Next page')).toBeDisabled();
  });
});
