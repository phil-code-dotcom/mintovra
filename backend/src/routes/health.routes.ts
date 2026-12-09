import { FastifyPluginAsync } from 'fastify';
import { getEnv } from '../config/env.js';

const healthRoutes: FastifyPluginAsync = async (fastify) => {
  const healthResponseSchema = {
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
  };

  async function checkDatabase(): Promise<'connected' | 'disconnected' | 'not_configured'> {
    if (!getEnv().DATABASE_URL) return 'not_configured';
    try {
      await fastify.appContext.prisma.$queryRaw`SELECT 1 AS ok`;
      return 'connected';
    } catch {
      return 'disconnected';
    }
  }

  fastify.get('/health', {
    schema: {
      tags: ['Health'],
      response: { 200: healthResponseSchema, 503: healthResponseSchema },
    },
  }, async (request, reply) => {
    const env = getEnv();
    const dbStatus = await checkDatabase();
    // Stage 1 queue is PostgreSQL-backed, so its health follows the database.
    const queueStatus = dbStatus === 'connected'
      ? 'connected'
      : dbStatus === 'disconnected' ? 'disconnected' : 'not_configured';

    const status = dbStatus === 'connected' ? 'ok' : 'degraded';
    const response = {
      status,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: env.NODE_ENV,
      version: process.env.npm_package_version ?? '1.0.0',
      dependencies: { database: dbStatus, queue: queueStatus },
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
    const dbStatus = await checkDatabase();
    if (dbStatus === 'not_configured') {
      return reply.code(503).send({ ready: false, reason: 'Database not configured' });
    }
    if (dbStatus === 'disconnected') {
      return reply.code(503).send({ ready: false, reason: 'Database not accessible' });
    }
    return reply.send({ ready: true });
  });
};

export default healthRoutes;
