import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import sensible from '@fastify/sensible';
import { getEnv } from './config/env.js';
import { buildAppContext, type AppContext } from './composition.js';
import healthRoutes from './routes/health.routes.js';
import scansRoutes from './routes/scans.routes.js';
import tokensRoutes from './routes/tokens.routes.js';
import reportsRoutes from './routes/reports.routes.js';
import aiRoutes from './routes/ai.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import telegramRoutes from './routes/telegram.routes.js';
import { toAppError, isAppError } from './utils/errors.js';

export type { AppContext };

export async function buildApp(contextOverride?: AppContext): Promise<FastifyInstance> {
  const env = getEnv();

  if (!contextOverride && !env.DATABASE_URL) {
    throw new Error(
      'DATABASE_URL is not set. Stage 1 requires PostgreSQL: ' +
      'copy .env.example values, run `docker compose up -d db` (repo root), ' +
      'then `npm run db:migrate`.'
    );
  }
  const ctx = contextOverride ?? buildAppContext();

  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      transport: env.NODE_ENV === 'development' ? {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'HH:MM:ss Z', ignore: 'pid,hostname' },
      } : undefined,
      redact: {
        paths: ['*.apiKey', '*.api_key', '*.secret', '*.password', '*.token', '*.authorization'],
        censor: '[REDACTED]',
      },
    },
    ajv: {
      customOptions: { coerceTypes: 'array' },
    },
  });

  // Composition root: one context for web routes, worker, and Telegram.
  app.decorate('appContext', ctx);
  if (!contextOverride) {
    app.addHook('onClose', async () => {
      await ctx.close();
    });
  }

  // Register core plugins
  await app.register(sensible);
  await app.register(helmet, {
    contentSecurityPolicy: false,
  });
  await app.register(cors, {
    origin: env.CORS_ORIGIN,
    credentials: true,
  });
  await app.register(rateLimit, {
    max: env.API_RATE_LIMIT_MAX,
    timeWindow: env.API_RATE_LIMIT_WINDOW,
    allowList: ['127.0.0.1', '::1'],
    keyGenerator: (request) => request.ip,
  });

  // Register error schemas for reuse
  app.addSchema({
    $id: 'errorResponse',
    type: 'object',
    properties: {
      code: { type: 'string' },
      message: { type: 'string' },
      details: { type: 'object' },
    },
  });

  // Global error handler
  app.setErrorHandler(async (error, request, reply) => {
    const appError = toAppError(error);

    if (isAppError(error) && error.statusCode < 500) {
      request.log.warn({ err: error, code: appError.code }, 'Client error');
    } else {
      request.log.error({ err: error, code: appError.code }, 'Server error');
    }

    const response: Record<string, unknown> = {
      code: appError.code,
      message: appError.message,
    };

    if (appError.details && env.NODE_ENV === 'development') {
      response.details = appError.details;
    }

    return reply.code(appError.statusCode).send(response);
  });

  // 404 handler
  app.setNotFoundHandler(async (request, reply) => {
    return reply.code(404).send({
      code: 'NOT_FOUND',
      message: `Route ${request.method} ${request.url} not found`,
    });
  });

  // Register routes
  await app.register(healthRoutes, { prefix: '' });
  await app.register(telegramRoutes, { prefix: '' });
  await app.register(scansRoutes, { prefix: '/api/v1' });
  await app.register(tokensRoutes, { prefix: '/api/v1' });
  await app.register(reportsRoutes, { prefix: '/api/v1' });
  await app.register(analyticsRoutes, { prefix: '/api/v1' });
  await app.register(aiRoutes, { prefix: '/api/v1' });

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Shutting down...');
    try {
      await app.close();
      app.log.info('Server closed');
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, 'Error during shutdown');
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  return app;
}
