import { describe, expect, it } from 'vitest';

import { truncateText } from './truncate.js';

describe('truncateText', () => {
  it('returns short text unchanged', () => {
    expect(truncateText('hello')).toBe('hello');
  });

  it('returns empty string unchanged', () => {
    expect(truncateText('')).toBe('');
  });

  it('returns text at exactly the limit unchanged', () => {
    const exact = 'x'.repeat(100);
    expect(truncateText(exact)).toBe(exact);
  });

  it('truncates text over 100 chars with an ellipsis', () => {
    const long = 'a'.repeat(150);
    const result = truncateText(long);
    expect(result).toHaveLength(101);
    expect(result.endsWith('…')).toBe(true);
    expect(result.startsWith('a'.repeat(100))).toBe(true);
  });

  it('respects a custom max length', () => {
    const result = truncateText('hello world', 5);
    expect(result).toBe('hello…');
  });
});
