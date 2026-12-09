import { buildApp } from './app.js';
import { getEnv } from './config/env.js';
import { ScanWorker } from './workers/scan.worker.js';
import { runNotificationLoop } from './telegram/dispatcher.js';

async function main(): Promise<void> {
  const env = getEnv();
  if (!env.DATABASE_URL) {
    console.error(
      'DATABASE_URL is not set. Copy .env.example to .env, start PostgreSQL ' +
      '(`docker compose up -d db` from the repo root, or any local Postgres), ' +
      'then run `npm run db:migrate`.'
    );
    process.exit(1);
  }

  const app = await buildApp();
  const ctx = app.appContext;
  const controller = new AbortController();
  app.addHook('onClose', async () => {
    controller.abort();
  });

  const logger = {
    info: (m: string) => app.log.info(m),
    warn: (m: string) => app.log.warn(m),
    error: (m: string) => app.log.error(m),
  };

  // Background scan worker (PostgreSQL-backed queue). Runs in-process;
  // `npm run worker` runs it standalone instead.
  const worker = new ScanWorker({ ...ctx.workerDeps, logger });
  void worker.runLoop(controller.signal).catch((err) => {
    app.log.error({ err }, 'Scan worker loop exited unexpectedly');
  });

  // Telegram is optional: failures here must never break the web app.
  if (ctx.telegram) {
    void runNotificationLoop(
      { notifications: ctx.notifications, investigation: ctx.investigation, telegram: ctx.telegram, logger },
      controller.signal
    ).catch((err) => {
      app.log.error({ err }, 'Telegram notification loop exited unexpectedly');
    });

    if (env.TELEGRAM_MODE === 'polling') {
      app.log.info('Starting Telegram bot in polling mode');
      void ctx.telegram.startPolling().catch((err) => {
        app.log.error({ err }, 'Telegram polling failed; web app continues without the bot');
      });
    } else {
      app.log.info('Telegram bot in webhook mode (POST /telegram/webhook)');
    }
  }

  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    app.log.info(`Server listening on port ${env.PORT} (${env.NODE_ENV})`);
  } catch (err) {
    app.log.error({ err }, 'Failed to start server');
    process.exit(1);
  }
}

main();
