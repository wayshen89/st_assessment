import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ErrorBoundary } from './ErrorBoundary.js';

function ThrowingChild({ error }: { error: Error }): never {
  throw error;
}

function GoodChild() {
  return <p>All good</p>;
}

describe('ErrorBoundary', () => {
  it('renders children when no error is thrown', () => {
    render(
      <ErrorBoundary>
        <GoodChild />
      </ErrorBoundary>,
    );
    expect(screen.getByText('All good')).toBeInTheDocument();
  });

  it('renders a user-friendly fallback when a child throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <ThrowingChild error={new Error('kaboom')} />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByText('kaboom')).toBeInTheDocument();
    expect(screen.queryByText('stack')).not.toBeInTheDocument();
  });

  it('recovers when the user clicks "Try again"', async () => {
    const user = userEvent.setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    let shouldThrow = true;
    function MaybeThrow() {
      if (shouldThrow) throw new Error('transient');
      return <p>Recovered</p>;
    }

    render(
      <ErrorBoundary>
        <MaybeThrow />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();

    shouldThrow = false;
    await user.click(screen.getByRole('button', { name: /try again/i }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Recovered')).toBeInTheDocument();
  });

  it('never exposes a raw stack trace to the user (FR-404)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('fail');
    error.stack = 'Error: fail\n    at SomeModule (some-file.js:10:5)';

    render(
      <ErrorBoundary>
        <ThrowingChild error={error} />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert').textContent).not.toContain(
      'some-file.js',
    );
  });
});
