import type { PrismaClient } from '@prisma/client';
import type { NotificationDto, NotificationRepository } from './repository.types.js';

const MAX_ATTEMPTS = 3;
const LOCK_STALE_MS = 5 * 60 * 1000;

/**
 * Database-backed notification outbox. Notifications are created when an
 * investigation completes and delivered asynchronously; delivery failures
 * never fail the investigation itself.
 */
export class PrismaNotificationRepository implements NotificationRepository {
  constructor(private readonly db: PrismaClient) {}

  async createIfAbsent(input: {
    scanId: string;
    telegramAccountId: string;
    chatId: bigint;
    type: string;
  }): Promise<boolean> {
    try {
      await this.db.notification.create({ data: input });
      return true;
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && (error as { code: string }).code === 'P2002') {
        return false; // already queued for this scan/type/account
      }
      throw error;
    }
  }

  async claimNext(): Promise<NotificationDto | null> {
    const staleBefore = new Date(Date.now() - LOCK_STALE_MS);
    const candidate = await this.db.notification.findFirst({
      where: {
        status: 'pending',
        OR: [{ lockedAt: null }, { lockedAt: { lt: staleBefore } }],
      },
      orderBy: { createdAt: 'asc' },
    });
    if (!candidate) return null;

    const claimed = await this.db.notification.updateMany({
      where: {
        id: candidate.id,
        status: 'pending',
        OR: [{ lockedAt: null }, { lockedAt: { lt: staleBefore } }],
      },
      data: { lockedAt: new Date(), attempts: { increment: 1 } },
    });
    if (claimed.count !== 1) return null; // another dispatcher claimed it

    return {
      id: candidate.id,
      scanId: candidate.scanId,
      type: candidate.type,
      chatId: candidate.chatId,
      attempts: candidate.attempts + 1,
    };
  }

  async markSent(notificationId: string): Promise<void> {
    await this.db.notification.update({
      where: { id: notificationId },
      data: { status: 'sent', sentAt: new Date(), lockedAt: null, lastError: null },
    });
  }

  async markFailed(notificationId: string, errorMessage: string, exhausted: boolean): Promise<void> {
    await this.db.notification.update({
      where: { id: notificationId },
      data: {
        status: exhausted ? 'failed' : 'pending',
        lockedAt: null,
        lastError: errorMessage.slice(0, 500),
      },
    });
  }

  static maxAttempts(): number {
    return MAX_ATTEMPTS;
  }
}
