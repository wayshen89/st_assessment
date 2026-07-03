import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SearchBox } from './SearchBox.js';

describe('SearchBox', () => {
  it('renders the search input', () => {
    render(<SearchBox value="" onChange={vi.fn()} />);
    expect(screen.getByLabelText('Search entries')).toBeInTheDocument();
  });

  it('calls onChange when the user types', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SearchBox value="" onChange={onChange} />);

    await user.type(screen.getByLabelText('Search entries'), 'a');
    expect(onChange).toHaveBeenCalledWith('a');
  });

  it('shows a clear button when value is non-empty', () => {
    render(<SearchBox value="test" onChange={vi.fn()} />);
    expect(screen.getByLabelText('Clear search')).toBeInTheDocument();
  });

  it('hides the clear button when value is empty', () => {
    render(<SearchBox value="" onChange={vi.fn()} />);
    expect(screen.queryByLabelText('Clear search')).not.toBeInTheDocument();
  });

  it('calls onChange with empty string when clear is clicked', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SearchBox value="test" onChange={onChange} />);

    await user.click(screen.getByLabelText('Clear search'));
    expect(onChange).toHaveBeenCalledWith('');
  });
});
