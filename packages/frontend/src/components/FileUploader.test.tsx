import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

import * as uploadModule from '../lib/upload.js';
import { FileUploader } from './FileUploader.js';

vi.mock('../lib/upload.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../lib/upload.js')>();
  return {
    ...original,
    uploadFile: vi.fn(),
  };
});

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

describe('FileUploader', () => {
  beforeEach(() => {
    vi.mocked(uploadModule.uploadFile).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the upload prompt in idle state', () => {
    render(<FileUploader />);
    expect(screen.getByText(/Choose a CSV file/)).toBeInTheDocument();
  });

  it('shows error when file exceeds size limit', async () => {
    const user = userEvent.setup();
    render(<FileUploader />);

    const size = 11 * 1024 * 1024;
    const file = new File([new ArrayBuffer(size)], 'huge.csv', {
      type: 'text/csv',
    });

    const input = screen.getByLabelText('Upload CSV file');
    await user.upload(input, file);

    expect(screen.getByText(/10MB/)).toBeInTheDocument();
    expect(uploadModule.uploadFile).not.toHaveBeenCalled();
  });

  it('rejects non-CSV files', async () => {
    const user = userEvent.setup();
    render(<FileUploader />);

    const file = new File(['data'], 'image.png', { type: 'image/png' });
    const input = screen.getByLabelText('Upload CSV file');
    await user.upload(input, file);

    expect(screen.getByText(/CSV/)).toBeInTheDocument();
    expect(uploadModule.uploadFile).not.toHaveBeenCalled();
  });

  it('shows success on completion', async () => {
    const user = userEvent.setup();

    vi.mocked(uploadModule.uploadFile).mockReturnValue({
      promise: Promise.resolve({
        status: 'completed',
        batchId: 1,
        imported: 500,
        unchanged: 0,
        conflicts: [],
      }),
      abort: vi.fn(),
    });

    render(<FileUploader />);

    const file = new File(['a,b,c'], 'test.csv', { type: 'text/csv' });
    const input = screen.getByLabelText('Upload CSV file');
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getByText(/Upload complete/)).toBeInTheDocument();
    });
    expect(screen.getByText(/500 imported/)).toBeInTheDocument();
  });

  it('displays validation errors on failure', async () => {
    const user = userEvent.setup();

    vi.mocked(uploadModule.uploadFile).mockImplementation(() => {
      const err = new uploadModule.UploadApiError(
        400,
        'VALIDATION_ERROR',
        'Upload failed: 2 rows have validation errors',
        [
          { rowNumber: 3, field: 'email', code: 'VALIDATION_ERROR', message: 'must be a valid email' },
          { rowNumber: 7, field: 'name', code: 'VALIDATION_ERROR', message: 'must not be empty' },
        ],
        2,
      );
      return { promise: Promise.reject(err), abort: vi.fn() };
    });

    render(<FileUploader />);

    const file = new File(['bad'], 'bad.csv', { type: 'text/csv' });
    const input = screen.getByLabelText('Upload CSV file');
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getByText(/2 rows have validation errors/)).toBeInTheDocument();
    });
    expect(screen.getByText('Row 3')).toBeInTheDocument();
    expect(screen.getByText('Row 7')).toBeInTheDocument();
  });

  it('shows conflict count in success when conflicts exist', async () => {
    const user = userEvent.setup();

    vi.mocked(uploadModule.uploadFile).mockReturnValue({
      promise: Promise.resolve({
        status: 'completed_with_conflicts',
        batchId: 1,
        imported: 10,
        unchanged: 0,
        conflicts: [
          {
            conflictId: 1,
            entryId: 5,
            entryVersion: 1,
            updatedAt: '2026-01-01T00:00:00Z',
            oldValues: {},
            newValues: {},
            fieldDiffs: [{ field: 'name', oldValue: 'old', newValue: 'new' }],
          },
        ],
      }),
      abort: vi.fn(),
    });

    render(<FileUploader />);

    const file = new File(['data'], 'conflict.csv', { type: 'text/csv' });
    const input = screen.getByLabelText('Upload CSV file');
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getByText(/1 conflicts/)).toBeInTheDocument();
    });
  });

  it('calls onUploadComplete after successful upload', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();

    vi.mocked(uploadModule.uploadFile).mockReturnValue({
      promise: Promise.resolve({
        status: 'completed',
        batchId: 1,
        imported: 100,
        unchanged: 0,
        conflicts: [],
      }),
      abort: vi.fn(),
    });

    render(<FileUploader onUploadComplete={onComplete} />);

    const file = new File(['data'], 'ok.csv', { type: 'text/csv' });
    const input = screen.getByLabelText('Upload CSV file');
    await user.upload(input, file);

    await waitFor(() => {
      expect(onComplete).toHaveBeenCalledOnce();
    });
  });
});
