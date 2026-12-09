import type { PrismaClient, TelegramAccount } from '@prisma/client';
import type { TelegramAccountDto, UserRepository } from './repository.types.js';

function toDto(row: TelegramAccount): TelegramAccountDto {
  return {
    id: row.id,
    telegramUserId: row.telegramUserId,
    userId: row.userId,
    lastChatId: row.lastChatId,
  };
}

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly db: PrismaClient) {}

  async upsertTelegramAccount(input: {
    telegramUserId: bigint;
    username?: string;
    firstName?: string;
    lastChatId?: bigint;
  }): Promise<TelegramAccountDto> {
    const row = await this.db.telegramAccount.upsert({
      where: { telegramUserId: input.telegramUserId },
      create: {
        telegramUserId: input.telegramUserId,
        username: input.username,
        firstName: input.firstName,
        lastChatId: input.lastChatId,
      },
      update: {
        ...(input.username !== undefined ? { username: input.username } : {}),
        ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
        ...(input.lastChatId !== undefined ? { lastChatId: input.lastChatId } : {}),
      },
    });
    return toDto(row);
  }

  async findTelegramAccountById(id: string): Promise<TelegramAccountDto | null> {
    const row = await this.db.telegramAccount.findUnique({ where: { id } });
    return row ? toDto(row) : null;
  }

  async findTelegramAccountByUserId(userId: string): Promise<TelegramAccountDto | null> {
    const row = await this.db.telegramAccount.findFirst({ where: { userId } });
    return row ? toDto(row) : null;
  }

  async ensureUserForTelegramAccount(telegramAccountId: string): Promise<string> {
    return this.db.$transaction(async (tx) => {
      const account = await tx.telegramAccount.findUnique({ where: { id: telegramAccountId } });
      if (!account) throw new Error(`TelegramAccount not found: ${telegramAccountId}`);
      if (account.userId) return account.userId;

      const user = await tx.user.create({ data: {} });
      await tx.telegramAccount.update({
        where: { id: telegramAccountId },
        data: { userId: user.id },
      });
      await tx.notificationPreference.create({
        data: { userId: user.id, scanCompleted: true },
      });
      return user.id;
    });
  }

  async scanCompletedNotificationsEnabled(userId: string): Promise<boolean> {
    const pref = await this.db.notificationPreference.findUnique({ where: { userId } });
    return pref ? pref.scanCompleted : true;
  }

  async tryRecordTelegramUpdate(updateId: bigint): Promise<boolean> {
    try {
      await this.db.telegramUpdate.create({ data: { updateId } });
      return true;
    } catch (error) {
      // Unique constraint violation => duplicate delivery; safe to ignore.
      if (error && typeof error === 'object' && 'code' in error && (error as { code: string }).code === 'P2002') {
        return false;
      }
      throw error;
    }
  }
}
