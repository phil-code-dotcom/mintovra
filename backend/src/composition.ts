import { PrismaClient } from '@prisma/client';
import { getEnv } from './config/env.js';
import { PrismaScanRepository, PrismaTokenRepository } from './repositories/scan.repository.js';
import { PrismaReportRepository } from './repositories/report.repository.js';
import { PrismaJobRepository } from './repositories/job.repository.js';
import { PrismaUserRepository } from './repositories/user.repository.js';
import { PrismaNotificationRepository } from './repositories/notification.repository.js';
import { InvestigationService } from './services/investigation.service.js';
import { GeminiExplanationService } from './services/ai-explanation.service.js';
import { createTelegramBot, type TelegramHandle } from './telegram/bot.js';
import type { ScanWorkerDeps } from './workers/scan.worker.js';

export interface AppContext {
  prisma: PrismaClient;
  investigation: InvestigationService;
  jobs: PrismaJobRepository;
  users: PrismaUserRepository;
  notifications: PrismaNotificationRepository;
  telegram?: TelegramHandle;
  workerDeps: ScanWorkerDeps;
  close: () => Promise<void>;
}

/**
 * Composition root (Stage 1): the single place concrete adapters are wired
 * to application services. Replaces the previous global mutable store
 * (plugins/shared-store.ts) — no hidden service locators.
 */
export function buildAppContext(opts?: { prisma?: PrismaClient; databaseUrl?: string }): AppContext {
  const env = getEnv();
  const prisma = opts?.prisma ?? new PrismaClient(
    opts?.databaseUrl ? { datasources: { db: { url: opts.databaseUrl } } } : undefined
  );

  const scans = new PrismaScanRepository(prisma);
  const tokens = new PrismaTokenRepository(prisma);
  const reports = new PrismaReportRepository(prisma);
  const jobs = new PrismaJobRepository(prisma);
  const users = new PrismaUserRepository(prisma);
  const notifications = new PrismaNotificationRepository(prisma);

  const gemini = env.GEMINI_API_KEY
    ? new GeminiExplanationService(env.GEMINI_API_KEY, env.GEMINI_MODEL)
    : undefined;

  const investigation = new InvestigationService({
    scans, tokens, reports, users, notifications, jobs, gemini,
  });

  const telegram = env.TELEGRAM_BOT_TOKEN
    ? createTelegramBot({ investigation, users, token: env.TELEGRAM_BOT_TOKEN })
    : undefined;

  const workerDeps: ScanWorkerDeps = {
    investigation,
    jobs,
    concurrency: env.JOB_CONCURRENCY,
    pollMs: env.WORKER_POLL_MS,
    jobTimeoutMs: env.JOB_TIMEOUT_MS,
  };

  return {
    prisma,
    investigation,
    jobs,
    users,
    notifications,
    telegram,
    workerDeps,
    async close() {
      await telegram?.stop().catch(() => undefined);
      await prisma.$disconnect();
    },
  };
}

declare module 'fastify' {
  interface FastifyInstance {
    appContext: AppContext;
  }
}
