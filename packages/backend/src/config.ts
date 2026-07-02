import { z } from 'zod';

/**
 * Environment configuration, validated at startup so a misconfigured
 * container fails fast instead of surfacing errors mid-request.
 * Defaults match docker-compose and the dev override (.env.example).
 */
const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
  DATABASE_URL: z.string().default('postgresql://app:app@localhost:5433/app'),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().int().positive().default(10),
  UPLOAD_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(60),
  // Loose ceiling for the read/edit endpoints — far above what a browser
  // client generates, low enough that a scripted loop cannot monopolize
  // the database.
  API_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(300),
});

export type Config = z.infer<typeof configSchema>;

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  // The DATABASE_URL default exists for local development only. A production
  // container with missing configuration must die at startup, not quietly
  // fall back to a developer connection string.
  if (env.NODE_ENV === 'production' && !env.DATABASE_URL) {
    throw new Error('Invalid environment configuration: DATABASE_URL is required in production');
  }

  const result = configSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${problems}`);
  }
  return result.data;
};

export const config = loadConfig();
