import { FastifyPluginAsync } from 'fastify';
import { tokenParamsJsonSchema, tokenOverviewJsonSchema, scanHistoryQueryJsonSchema, scanHistoryResponseJsonSchema } from '../schemas/token.schema.js';
import { NotFoundError } from '../utils/errors.js';
import { getDb } from '../plugins/shared-store.js';

const tokensRoutes: FastifyPluginAsync = async (fastify) => {
  const db = getDb(fastify);

  fastify.get('/tokens/:mint', {
    schema: {
      tags: ['Tokens'],
      params: tokenParamsJsonSchema,
      response: {
        200: tokenOverviewJsonSchema,
        404: { $ref: 'errorResponse' },
      },
    },
  }, async (request, reply) => {
    const { mint } = request.params as { mint: string };

    const scans = await db.scan.findMany({
      where: { mintAddress: mint },
      orderBy: { createdAt: 'desc' },
      take: 1,
    });

    if (!scans.length) {
      throw new NotFoundError('Token', mint);
    }

    const latestScan = scans[0] as Record<string, unknown>;
    return reply.send({
      mint,
      name: undefined,
      symbol: undefined,
      decimals: undefined,
      supply: undefined,
      lastScanAt: (latestScan.createdAt as Date).toISOString(),
      latestScanStatus: latestScan.status as string,
      riskIndicator: 'unknown',
      dataCompleteness: 0,
    });
  });

  fastify.get('/tokens/:mint/history', {
    schema: {
      tags: ['Tokens'],
      params: tokenParamsJsonSchema,
      querystring: scanHistoryQueryJsonSchema,
      response: {
        200: scanHistoryResponseJsonSchema,
        404: { $ref: 'errorResponse' },
      },
    },
  }, async (request, reply) => {
    const { mint } = request.params as { mint: string };
    const { page = 1, limit = 20 } = request.query as { page: number; limit: number };

    const scans = await db.scan.findMany({
      where: { mintAddress: mint },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return reply.send({
      mint,
      scans: scans.map((scan: Record<string, unknown>) => ({
        scanId: scan.scanId as string,
        status: scan.status as string,
        depth: scan.depth as string,
        createdAt: (scan.createdAt as Date).toISOString(),
        completedAt: scan.completedAt ? (scan.completedAt as Date).toISOString() : undefined,
        riskIndicator: 'unknown',
        findingCount: 0,
      })),
      pagination: {
        page,
        limit,
        total: scans.length,
        totalPages: Math.ceil(scans.length / limit),
      },
    });
  });
};

export default tokensRoutes;