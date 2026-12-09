import { FastifyPluginAsync } from 'fastify';
import { tokenParamsJsonSchema, tokenOverviewJsonSchema, scanHistoryQueryJsonSchema, scanHistoryResponseJsonSchema } from '../schemas/token.schema.js';

const tokensRoutes: FastifyPluginAsync = async (fastify) => {
  const investigation = fastify.appContext.investigation;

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
    return reply.send(await investigation.getTokenOverview(mint));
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
    return reply.send(await investigation.getTokenHistory(mint, { page, limit }));
  });
};

export default tokensRoutes;
