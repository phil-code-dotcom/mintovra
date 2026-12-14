import { FastifyPluginAsync } from 'fastify';

const askQuestionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['question'],
  properties: {
    question: { type: 'string', minLength: 3, maxLength: 1000 },
  },
};

const aiReportRequestSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    regenerate: { type: 'boolean' },
  },
};

const aiRoutes: FastifyPluginAsync = async (fastify) => {
  const investigation = fastify.appContext.investigation;

  fastify.get<{
    Params: { scanId: string };
  }>('/scans/:scanId/ai-report', {
    schema: {
      params: {
        type: 'object',
        properties: { scanId: { type: 'string', pattern: '^scan_' } },
        required: ['scanId'],
      },
    },
  }, async (request, reply) => {
    return reply.send(await investigation.getAiInvestigationReport(request.params.scanId));
  });

  fastify.post<{
    Params: { scanId: string };
    Body: { regenerate?: boolean };
  }>('/scans/:scanId/ai-report', {
    config: {
      rateLimit: { max: 5, timeWindow: 60_000 },
    },
    schema: {
      params: {
        type: 'object',
        properties: { scanId: { type: 'string', pattern: '^scan_' } },
        required: ['scanId'],
      },
      body: aiReportRequestSchema,
    },
  }, async (request, reply) => {
    const report = await investigation.generateAiInvestigationReport(
      request.params.scanId,
      { regenerate: request.body.regenerate }
    );
    return reply.send(report);
  });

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
