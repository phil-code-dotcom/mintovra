import { Bot } from 'grammy';
import type { InvestigationService } from '../services/investigation.service.js';
import type { UserRepository } from '../repositories/repository.types.js';
import { registerTelegramCommands, type TelegramHandlerDeps } from './handlers.js';

export interface TelegramHandle {
  bot: Bot;
  startPolling: () => Promise<void>;
  stop: () => Promise<void>;
  sendMessage: (chatId: bigint, text: string) => Promise<void>;
}

export interface CreateTelegramBotDeps {
  investigation: InvestigationService;
  users: UserRepository;
  token: string;
  handlerDeps?: Partial<TelegramHandlerDeps>;
}

/**
 * Telegram adapter (Stage 1, spec §7). The bot is a thin inbound adapter:
 * commands call InvestigationService and never implement scoring, analysis,
 * or report generation themselves. Supports long polling (local dev) and
 * webhooks (production) behind the same handlers.
 */
export function createTelegramBot(deps: CreateTelegramBotDeps): TelegramHandle {
  const bot = new Bot(deps.token);
  registerTelegramCommands(bot, {
    investigation: deps.investigation,
    users: deps.users,
    ...deps.handlerDeps,
  });

  return {
    bot,
    async startPolling() {
      await bot.start();
    },
    async stop() {
      await bot.stop().catch(() => undefined);
    },
    async sendMessage(chatId, text) {
      await bot.api.sendMessage(Number(chatId), text);
    },
  };
}
