import { FastifyPluginAsync } from 'fastify';

const askQuestionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['question'],
  properties: {
    question: { type: 'string', minLength: 3, maxLength: 1000 },
  },
};

const aiRoutes: FastifyPluginAsync = async (fastify) => {
  const investigation = fastify.appContext.investigation;

  fastify.post<{
    Params: { scanId: string };
    Body: { question: string };
  }>('/scans/:scanId/ask', {
    config: {
      rateLimit: { max: 5, timeWindow: 60_000 },
    },
    schema: {
      params: {
        type: 'object',
        properties: { scanId: { type: 'string', pattern: '^scan_' } },
        required: ['scanId'],
      },
      body: askQuestionSchema,
    },
  }, async (request, reply) => {
    // Throws AI_NOT_CONFIGURED (503) when no Gemini key is set, REPORT_NOT_READY
    // (409) while pending — handled by the service + global error handler.
    const explanation = await investigation.askInvestigationQuestion(
      request.params.scanId,
      request.body.question
    );
    return reply.send(explanation);
  });
};

export default aiRoutes;
