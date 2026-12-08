import { FastifyPluginAsync } from 'fastify';
import { getEnv } from '../config/env.js';
import { GeminiExplanationService, reportForExplanationSchema } from '../services/ai-explanation.service.js';
import { AppError, NotFoundError, ValidationError } from '../utils/errors.js';
import { getDb } from '../plugins/shared-store.js';

const askQuestionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['question'],
  properties: {
    question: { type: 'string', minLength: 3, maxLength: 1000 },
  },
};

const aiRoutes: FastifyPluginAsync = async (fastify) => {
  const db = getDb(fastify);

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
    const env = getEnv();
    if (!env.GEMINI_API_KEY) {
      throw new AppError('AI_NOT_CONFIGURED', 'Set GEMINI_API_KEY to enable report questions', 503);
    }

    const question = request.body.question.trim();
    if (question.length < 3) {
      throw new ValidationError('Question must contain at least 3 non-whitespace characters');
    }

    const storedReport = await db.report.findUnique({ where: { scanId: request.params.scanId } });
    if (!storedReport) {
      throw new NotFoundError('Report', request.params.scanId);
    }

    const reportResult = reportForExplanationSchema.safeParse(storedReport);
    if (!reportResult.success || reportResult.data.scanId !== request.params.scanId) {
      throw new AppError('INVALID_REPORT', 'Stored report cannot be used for AI explanations', 500);
    }

    const service = new GeminiExplanationService(env.GEMINI_API_KEY, env.GEMINI_MODEL);
    const explanation = await service.answer(reportResult.data, question);

    return reply.send(explanation);
  });
};

export default aiRoutes;
