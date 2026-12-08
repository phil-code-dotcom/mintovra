import { FastifyPluginAsync } from 'fastify';
import { NotFoundError } from '../utils/errors.js';
import { getDb } from '../plugins/shared-store.js';

const reportsRoutes: FastifyPluginAsync = async (fastify) => {
  const db = getDb(fastify);

  fastify.get('/scans/:scanId/report', {
    schema: {
      tags: ['Reports'],
      params: {
        type: 'object',
        properties: {
          scanId: { type: 'string', pattern: '^scan_' },
        },
        required: ['scanId'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            reportId: { type: 'string' },
            scanId: { type: 'string' },
            mintAddress: { type: 'string' },
            status: { type: 'string', enum: ['completed', 'partial'] },
            generatedAt: { type: 'string', format: 'date-time' },
            rulesetVersion: { type: 'string' },
            summary: {
              type: 'object',
              properties: {
                riskIndicator: { type: 'string', enum: ['low', 'medium', 'high', 'unknown'] },
                dataCompleteness: { type: 'number', minimum: 0, maximum: 1 },
                findingCounts: {
                  type: 'object',
                  properties: {
                    high: { type: 'number' },
                    medium: { type: 'number' },
                    low: { type: 'number' },
                    info: { type: 'number' },
                  },
                },
              },
            },
            findings: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  category: { type: 'string' },
                  severity: { type: 'string', enum: ['info', 'low', 'medium', 'high'] },
                  confidence: { type: 'number', minimum: 0, maximum: 1 },
                  title: { type: 'string' },
                  description: { type: 'string' },
                  evidence: { type: 'array', items: { type: 'object' } },
                  limitations: { type: 'array', items: { type: 'string' } },
                  observedAt: { type: 'string', format: 'date-time' },
                  sourceRefs: { type: 'array', items: { type: 'string' } },
                },
              },
            },
            coverage: {
              type: 'object',
              properties: {
                market: { type: 'boolean' },
                holders: { type: 'boolean' },
                tokenControls: { type: 'boolean' },
                creator: { type: 'boolean' },
                walletRelationships: { type: 'boolean' },
              },
            },
          },
        },
        202: {
          type: 'object',
          properties: {
            message: { type: 'string' },
            scanId: { type: 'string' },
            status: { type: 'string' },
          },
        },
        404: { $ref: 'errorResponse' },
      },
    },
  }, async (request, reply) => {
    const { scanId } = request.params as { scanId: string };

    const scan = await db.scan.findUnique({ where: { scanId } });

    if (!scan) {
      throw new NotFoundError('Scan', scanId);
    }

    const scanRecord = scan as Record<string, unknown>;
    const status = scanRecord.status as string;

    if (status === 'queued' || status === 'collecting' || status === 'analyzing' || status === 'generating_report') {
      return reply.code(202).send({
        message: 'Report not yet ready',
        scanId,
        status,
      });
    }

    if (status === 'failed') {
      return reply.code(404).send({
        code: 'REPORT_NOT_AVAILABLE',
        message: 'Scan failed, no report available',
      });
    }

    const report = await db.report.findUnique({ where: { scanId } });

    if (!report) {
      return reply.code(404).send({
        code: 'REPORT_NOT_FOUND',
        message: 'Report not found for completed scan',
      });
    }

    return reply.send(report);
  });
};

export default reportsRoutes;