import { FastifyPluginAsync } from 'fastify';

const reportsRoutes: FastifyPluginAsync = async (fastify) => {
  const investigation = fastify.appContext.investigation;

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
                  measuredValue: {},
                  unit: { type: 'string' },
                  verificationStatus: { type: 'string', enum: ['verified', 'provider_reported', 'derived', 'unavailable'] },
                  evidence: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        type: { type: 'string' },
                        source: { type: 'string' },
                        identifier: { type: 'string' },
                        description: { type: 'string' },
                        value: {},
                        unit: { type: 'string' },
                        timestamp: { type: 'string', format: 'date-time' },
                      },
                    },
                  },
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
    const result = await investigation.getInvestigationReport(scanId);

    if ('pending' in result) {
      return reply.code(202).send({
        message: result.message,
        scanId: result.scanId,
        status: result.status,
      });
    }
    return reply.send(result);
  });
};

export default reportsRoutes;
