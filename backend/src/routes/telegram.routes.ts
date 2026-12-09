import { FastifyPluginAsync } from 'fastify';
import { getEnv } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { isValidTelegramWebhookSecret } from '../telegram/webhook.js';

const telegramRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/telegram/webhook', {}, async () => {
    const env = getEnv();
    return {
      configured: Boolean(fastify.appContext.telegram),
      mode: env.TELEGRAM_MODE,
    };
  });

  fastify.post('/telegram/webhook', {
    schema: {
      tags: ['Telegram'],
      body: { type: 'object' },
    },
  }, async (request, reply) => {
    const telegram = fastify.appContext.telegram;
    if (!telegram) {
      throw new AppError('TELEGRAM_NOT_CONFIGURED', 'Telegram bot is not configured', 503);
    }

    const secret = getEnv().TELEGRAM_WEBHOOK_SECRET;
    if (!secret) {
      throw new AppError('TELEGRAM_WEBHOOK_NOT_CONFIGURED', 'Set TELEGRAM_WEBHOOK_SECRET to enable webhooks', 503);
    }

    // Telegram sends the shared secret in this header; validate before
    // handing the update to the bot (spec §7).
    const valid = isValidTelegramWebhookSecret(
      request.headers['x-telegram-bot-api-secret-token'],
      secret
    );
    if (!valid) {
      return reply.code(401).send({
        code: 'UNAUTHORIZED',
        message: 'Invalid Telegram webhook secret',
      });
    }

    await telegram.bot.handleUpdate(
      request.body as Parameters<typeof telegram.bot.handleUpdate>[0]
    );
    return reply.code(200).send({ ok: true });
  });
};

export default telegramRoutes;
