import { FastifyPluginAsync } from 'fastify';

const analyticsRoutes: FastifyPluginAsync = async (fastify) => {
  const investigation = fastify.appContext.investigation;

  fastify.get<{
    Params: { scanId: string };
  }>('/scans/:scanId/analytics', {
    schema: {
      params: {
        type: 'object',
        properties: { scanId: { type: 'string', pattern: '^scan_' } },
        required: ['scanId'],
      },
    },
  }, async (request, reply) => {
    return reply.send(await investigation.getInvestigationAnalytics(request.params.scanId));
  });
};

export default analyticsRoutes;
