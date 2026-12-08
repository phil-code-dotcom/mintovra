import 'dotenv/config';
import { z } from 'zod';

const optionalUrl = z.preprocess(
  (value) => value === '' ? undefined : value,
  z.string().url().optional()
);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  DATABASE_URL: optionalUrl,
  REDIS_URL: optionalUrl,

  HELIUS_API_KEY: z.string().optional(),
  RUGCHECK_API_KEY: z.string().optional(),
  COINGECKO_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-4-hydrogen'),

  RUGCHECK_API_BASE_URL: z.string().url().default('https://api.rugcheck.xyz'),
  COINGECKO_API_BASE_URL: z.string().url().default('https://pro-api.coingecko.com'),

  CORS_ORIGIN: z.string().url().default('http://localhost:5173'),

  API_RATE_LIMIT_MAX: z.coerce.number().default(100),
  API_RATE_LIMIT_WINDOW: z.coerce.number().default(60000),
});

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | null = null;

export function getEnv(): Env {
  if (cachedEnv) return cachedEnv;

  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const errors = result.error.flatten().fieldErrors;
    const messages = Object.entries(errors)
      .map(([key, vals]) => `${key}: ${vals.join(', ')}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${messages}`);
  }

  cachedEnv = result.data;
  return cachedEnv;
}

export function validateRequiredEnv(keys: (keyof Env)[]): void {
  const env = getEnv();
  const missing = keys.filter((key) => !env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}