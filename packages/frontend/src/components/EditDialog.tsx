import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { ApiError } from '../lib/api.js';
import type { Entry } from '../types.js';

interface EditDialogProps {
  entry: Entry;
  hasPendingConflict: boolean;
  onSave: (data: {
    id: number;
    version: number;
    changes: Partial<Pick<Entry, 'name' | 'email' | 'body'>>;
  }) => Promise<unknown>;
  onClose: () => void;
}

interface FormState {
  name: string;
  email: string;
  body: string;
}

export function EditDialog({
  entry,
  hasPendingConflict,
  onSave,
  onClose,
}: EditDialogProps) {
  const [form, setForm] = useState<FormState>({
    name: entry.name,
    email: entry.email,
    body: entry.body,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setForm({ name: entry.name, email: entry.email, body: entry.body });
    setError(null);
  }, [entry]);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleChange = useCallback(
    (field: keyof FormState, value: string) => {
      setForm((prev) => ({ ...prev, [field]: value }));
    },
    [],
  );

  const validate = (): string | null => {
    if (!form.name.trim()) return 'Name is required';
    if (!form.email.trim()) return 'Email is required';
    if (!form.email.includes('@')) return 'Email must be valid';
    if (!form.body.trim()) return 'Body is required';
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const changes: Partial<Pick<Entry, 'name' | 'email' | 'body'>> = {};
    if (form.name !== entry.name) changes.name = form.name;
    if (form.email !== entry.email) changes.email = form.email;
    if (form.body !== entry.body) changes.body = form.body;

    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    try {
      await onSave({ id: entry.id, version: entry.version, changes });
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'VERSION_CONFLICT') {
          setError(
            'This record was modified by another user. Close and reopen to see the latest version.',
          );
          toast.warning('Concurrent edit detected — record has been updated');
        } else if (err.code === 'PENDING_CONFLICT') {
          setError(
            'This record has a pending conflict. Resolve it first.',
          );
        } else {
          setError(err.message);
        }
      } else if (err instanceof Error) {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Edit entry"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="mx-4 w-full max-w-lg rounded-lg bg-white shadow-xl focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b px-6 py-4">
          <h2 className="text-lg font-semibold">
            Edit Entry #{entry.id}
          </h2>
          <p className="text-xs text-gray-400">
            Post ID: {entry.postId} · Version: {entry.version}
          </p>
        </div>

        {hasPendingConflict && (
          <div className="mx-6 mt-4 rounded border border-yellow-200 bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
            This entry has a pending conflict. Editing is disabled until the
            conflict is resolved.
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="space-y-4 px-6 py-4">
            <div>
              <label
                htmlFor="edit-name"
                className="block text-sm font-medium text-gray-700"
              >
                Name
              </label>
              <input
                id="edit-name"
                type="text"
                value={form.name}
                onChange={(e) => handleChange('name', e.target.value)}
                disabled={hasPendingConflict || saving}
                maxLength={200}
                className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100"
              />
            </div>
            <div>
              <label
                htmlFor="edit-email"
                className="block text-sm font-medium text-gray-700"
              >
                Email
              </label>
              <input
                id="edit-email"
                type="email"
                value={form.email}
                onChange={(e) => handleChange('email', e.target.value)}
                disabled={hasPendingConflict || saving}
                maxLength={254}
                className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100"
              />
            </div>
            <div>
              <label
                htmlFor="edit-body"
                className="block text-sm font-medium text-gray-700"
              >
                Body
              </label>
              <textarea
                id="edit-body"
                value={form.body}
                onChange={(e) => handleChange('body', e.target.value)}
                disabled={hasPendingConflict || saving}
                rows={4}
                maxLength={10000}
                className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100"
              />
            </div>

            {error && (
              <p className="text-sm text-red-600" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={hasPendingConflict || saving}
              className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
