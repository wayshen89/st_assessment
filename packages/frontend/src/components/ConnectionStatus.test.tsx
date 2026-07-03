import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ConnectionStatus } from './ConnectionStatus.js';

describe('ConnectionStatus', () => {
  it('renders "Connected" for connected status', () => {
    render(<ConnectionStatus status="connected" />);
    expect(screen.getByText('Connected')).toBeInTheDocument();
  });

  it('renders "Connecting…" for connecting status', () => {
    render(<ConnectionStatus status="connecting" />);
    expect(screen.getByText('Connecting…')).toBeInTheDocument();
  });

  it('renders "Disconnected" for disconnected status', () => {
    render(<ConnectionStatus status="disconnected" />);
    expect(screen.getByText('Disconnected')).toBeInTheDocument();
  });

  it('uses aria-live for accessibility', () => {
    const { container } = render(<ConnectionStatus status="connected" />);
    expect(container.querySelector('[aria-live="polite"]')).toBeInTheDocument();
  });
});
