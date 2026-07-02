import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

describe('loadConfig', () => {
  it('applies development defaults when nothing is set', () => {
    const config = loadConfig({});

    expect(config.NODE_ENV).toBe('development');
    expect(config.PORT).toBe(3000);
    expect(config.DATABASE_URL).toContain('localhost:5433');
    expect(config.MAX_UPLOAD_SIZE_MB).toBe(10);
  });

  it('refuses to start in production without an explicit DATABASE_URL', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/);
  });

  it('accepts production when DATABASE_URL is provided', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://app:secret@db:5432/app',
    });

    expect(config.DATABASE_URL).toBe('postgresql://app:secret@db:5432/app');
  });

  it('rejects a non-numeric PORT with a readable message', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/PORT/);
  });
});
