import 'dotenv/config';
import { z } from 'zod';

<<<<<<< HEAD
const optionalUrl = z.preprocess(
  (value) => value === '' ? undefined : value,
  z.string().url().optional()
);
=======
// Empty string in .env (e.g. `DATABASE_URL=`) must behave as "unset",
// otherwise Zod URL validation crashes the process at boot (audit finding).
const optionalUrl = z.preprocess(
  (v) => (v === '' || v === undefined ? undefined : v),
  z.string().url().optional()
);
const optionalString = z.preprocess(
  (v) => (v === '' || v === undefined ? undefined : v),
  z.string().optional()
);
>>>>>>> d258327 (chore: checkpoint Stage 1 and provider integration)

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

<<<<<<< HEAD
  DATABASE_URL: optionalUrl,
=======
  // Required at server boot (see server.ts). Optional here so unit tests and
  // tooling can import config without a database.
  DATABASE_URL: optionalUrl,
  // Stage 1 uses a PostgreSQL-backed job queue. REDIS_URL is accepted for
  // forward compatibility but intentionally unused.
>>>>>>> d258327 (chore: checkpoint Stage 1 and provider integration)
  REDIS_URL: optionalUrl,

  HELIUS_API_KEY: optionalString,
  RUGCHECK_API_KEY: optionalString,
  COINGECKO_API_KEY: optionalString,
  GEMINI_API_KEY: optionalString,
  // Empty string in .env must not override the valid default (verified bug:
  // GEMINI_MODEL= produced model "" → HTTP 404).
  GEMINI_MODEL: z.preprocess(
    (v) => (v === '' || v === undefined ? undefined : v),
    z.string().default('gemini-3.5-flash-lite')
  ),

  RUGCHECK_API_BASE_URL: z.string().url().default('https://api.rugcheck.xyz'),
  COINGECKO_API_BASE_URL: z.string().url().default('https://pro-api.coingecko.com'),

  CORS_ORIGIN: z.string().url().default('http://localhost:5173'),

  API_RATE_LIMIT_MAX: z.coerce.number().default(100),
  API_RATE_LIMIT_WINDOW: z.coerce.number().default(60000),

  // Background worker (PostgreSQL-backed job queue).
  JOB_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(2),
  WORKER_POLL_MS: z.coerce.number().int().min(50).default(1000),
  JOB_TIMEOUT_MS: z.coerce.number().int().min(10000).default(600000),

  // Telegram integration (optional; backend + web work without it).
  TELEGRAM_BOT_TOKEN: optionalString,
  TELEGRAM_BOT_USERNAME: optionalString,
  TELEGRAM_MODE: z.enum(['polling', 'webhook']).default('polling'),
  // Shared secret Telegram sends as X-Telegram-Bot-Api-Secret-Token header.
  TELEGRAM_WEBHOOK_SECRET: optionalString,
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
