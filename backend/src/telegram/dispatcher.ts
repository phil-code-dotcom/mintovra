import type { InvestigationService } from '../services/investigation.service.js';
import type { NotificationRepository } from '../repositories/repository.types.js';
import type { TelegramHandle } from './bot.js';
import { formatScanCompletedNotification } from './format.js';

interface DispatcherLogger {
  info: (m: string) => void;
  warn: (m: string) => void;
  error: (m: string) => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Notification outbox dispatcher (spec §8). Delivers queued completion
 * notifications; failures retry up to the attempt cap and never affect the
 * investigation itself. Duplicate notifications are prevented by the
 * unique (scanId, type, telegramAccountId) constraint at creation time.
 */
export async function runNotificationLoop(
  deps: {
    notifications: NotificationRepository;
    investigation: InvestigationService;
    telegram: TelegramHandle;
    pollMs?: number;
    maxAttempts?: number;
    logger?: DispatcherLogger;
  },
  signal: AbortSignal
): Promise<void> {
  const logger = deps.logger ?? console;
  const pollMs = deps.pollMs ?? 2000;
  const maxAttempts = deps.maxAttempts ?? 3;

  while (!signal.aborted) {
    try {
      const notification = await deps.notifications.claimNext();
      if (!notification) {
        await sleep(pollMs);
        continue;
      }

      try {
        const scan = await deps.investigation.getInvestigationForSystem(notification.scanId);
        await deps.telegram.sendMessage(
          notification.chatId,
          formatScanCompletedNotification(scan.scanId, scan.mintAddress, scan.status)
        );
        await deps.notifications.markSent(notification.id);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        const exhausted = notification.attempts >= maxAttempts;
        await deps.notifications.markFailed(notification.id, message, exhausted).catch(() => undefined);
        logger.warn(`[Telegram] Notification ${notification.id} delivery failed (attempt ${notification.attempts}): ${message}`);
      }
    } catch (error) {
      logger.error(`[Telegram] Dispatcher loop error: ${error instanceof Error ? error.message : String(error)}`);
      await sleep(pollMs);
    }
  }
}
