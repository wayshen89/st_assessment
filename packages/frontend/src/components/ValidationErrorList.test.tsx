import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { UploadErrorDetail } from '../lib/upload.js';
import { ValidationErrorList } from './ValidationErrorList.js';

describe('ValidationErrorList', () => {
  it('renders nothing when errors is empty', () => {
    const { container } = render(<ValidationErrorList errors={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('renders row number and field for each error', () => {
    const errors: UploadErrorDetail[] = [
      { rowNumber: 3, field: 'email', code: 'VALIDATION_ERROR', message: 'must be a valid email' },
      { rowNumber: 7, field: 'name', code: 'VALIDATION_ERROR', message: 'must not be empty' },
    ];
    render(<ValidationErrorList errors={errors} />);

    expect(screen.getByText('Row 3')).toBeInTheDocument();
    expect(screen.getByText('email')).toBeInTheDocument();
    expect(screen.getByText(/must be a valid email/)).toBeInTheDocument();
    expect(screen.getByText('Row 7')).toBeInTheDocument();
  });

  it('renders rowNumbers for duplicate ID errors', () => {
    const errors: UploadErrorDetail[] = [
      { rowNumbers: [5, 12], field: 'id', code: 'DUPLICATE_ID', message: 'duplicate id' },
    ];
    render(<ValidationErrorList errors={errors} />);
    expect(screen.getByText('Rows 5, 12')).toBeInTheDocument();
  });

  it('shows total count and truncation notice', () => {
    const errors: UploadErrorDetail[] = [
      { rowNumber: 1, field: 'email', code: 'VALIDATION_ERROR', message: 'bad' },
    ];
    render(<ValidationErrorList errors={errors} totalErrors={50} />);
    expect(screen.getByText(/50 validation errors found/)).toBeInTheDocument();
    expect(screen.getByText(/showing first 1/)).toBeInTheDocument();
  });

  it('shows singular "error" when there is exactly one', () => {
    const errors: UploadErrorDetail[] = [
      { rowNumber: 1, field: 'email', code: 'VALIDATION_ERROR', message: 'bad' },
    ];
    render(<ValidationErrorList errors={errors} totalErrors={1} />);
    expect(screen.getByText(/1 validation error found/)).toBeInTheDocument();
  });
});
