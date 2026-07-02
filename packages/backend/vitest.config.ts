import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Temporary until this package gets its first test (remove the flag together with that test);
    // prevents the skeleton from failing the repo-wide coverage run.
    passWithNoTests: true,
    reporters: ['default', 'json'],
    outputFile: { json: 'test-results.json' },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/**'],
      exclude: ['src/**/*.test.ts'],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts', 'test/unit/**/*.test.ts'],
          exclude: ['**/*.int.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/integration/**/*.int.test.ts'],
        },
      },
    ],
  },
});
