import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';

import { createAppQueryClient } from './query-client.js';

describe('createAppQueryClient', () => {
  it('returns a QueryClient instance', () => {
    const qc = createAppQueryClient();
    expect(qc).toBeInstanceOf(QueryClient);
  });

  it('sets retry to 1 by default', () => {
    const qc = createAppQueryClient();
    const defaults = qc.getDefaultOptions();
    expect(defaults.queries?.retry).toBe(1);
  });

  it('sets staleTime to 5 seconds', () => {
    const qc = createAppQueryClient();
    const defaults = qc.getDefaultOptions();
    expect(defaults.queries?.staleTime).toBe(5_000);
  });
});
