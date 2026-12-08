import { FastifyPluginAsync } from 'fastify';
import { getEnv } from '../config/env.js';
import { getDb, getQueue } from '../plugins/shared-store.js';

const healthRoutes: FastifyPluginAsync = async (fastify) => {
  const db = getDb(fastify);
  const queue = getQueue(fastify);

  fastify.get('/health', {
    schema: {
      tags: ['Health'],
      response: {
        200: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['ok', 'degraded'] },
            timestamp: { type: 'string', format: 'date-time' },
            uptime: { type: 'number' },
            environment: { type: 'string' },
            version: { type: 'string' },
            dependencies: {
              type: 'object',
              properties: {
                database: { type: 'string', enum: ['connected', 'disconnected', 'not_configured'] },
                queue: { type: 'string', enum: ['connected', 'disconnected', 'not_configured'] },
              },
            },
          },
        },
        503: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['ok', 'degraded'] },
            timestamp: { type: 'string', format: 'date-time' },
            uptime: { type: 'number' },
            environment: { type: 'string' },
            version: { type: 'string' },
            dependencies: {
              type: 'object',
              properties: {
                database: { type: 'string', enum: ['connected', 'disconnected', 'not_configured'] },
                queue: { type: 'string', enum: ['connected', 'disconnected', 'not_configured'] },
              },
            },
          },
        },
      },
    },
  }, async (request, reply) => {
    const env = getEnv();
    const startTime = process.hrtime.bigint();

    let dbStatus: 'connected' | 'disconnected' | 'not_configured' = 'not_configured';
    if (env.DATABASE_URL) {
      try {
        await db.scan.findMany();
        dbStatus = 'connected';
      } catch {
        dbStatus = 'disconnected';
      }
    }

    let queueStatus: 'connected' | 'disconnected' | 'not_configured' = 'not_configured';
    if (env.REDIS_URL) {
      try {
        await queue.getJob('health-check');
        queueStatus = 'connected';
      } catch {
        queueStatus = 'disconnected';
      }
    }

    const endTime = process.hrtime.bigint();
    const latencyMs = Number(endTime - startTime) / 1_000_000;

    const status = dbStatus === 'connected' && queueStatus !== 'disconnected' ? 'ok' : 'degraded';

    const response = {
      status,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: env.NODE_ENV,
      version: process.env.npm_package_version ?? '1.0.0',
      dependencies: {
        database: dbStatus,
        queue: queueStatus,
      },
    };

    return reply.code(status === 'ok' ? 200 : 503).send(response);
  });

  fastify.get('/ready', {
    schema: {
      tags: ['Health'],
      response: {
        200: {
          type: 'object',
          properties: { ready: { type: 'boolean' } },
        },
        503: {
          type: 'object',
          properties: { ready: { type: 'boolean', const: false }, reason: { type: 'string' } },
        },
      },
    },
  }, async (request, reply) => {
    const env = getEnv();

    if (!env.DATABASE_URL) {
      return reply.code(503).send({ ready: false, reason: 'Database not configured' });
    }

    try {
      await db.scan.findMany();
    } catch {
      return reply.code(503).send({ ready: false, reason: 'Database not accessible' });
    }

    return { ready: true };
  });
};

export default healthRoutes;