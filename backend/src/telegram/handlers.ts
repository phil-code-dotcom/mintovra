import type { Bot, Context } from 'grammy';
import type { InvestigationService } from '../services/investigation.service.js';
import type { UserRepository } from '../repositories/repository.types.js';
import { isValidMintAddress } from '../utils/solana.js';
import { isAppError } from '../utils/errors.js';
import {
  START_TEXT, HELP_TEXT, truncateForTelegram,
  formatScanCreated, formatScanStatus, formatReportSummary, formatLatestList,
} from './format.js';

const SCAN_ID_PATTERN = /^scan_[A-Za-z0-9_]+$/;

/** Bounded sliding-window limiter: max `limit` /scan creations per window per user. */
export class SlidingWindowRateLimiter {
  private hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number = 5,
    private readonly windowMs: number = 60_000
  ) {}

  check(key: string, now: number = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((t) => t > cutoff);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    // Bound memory: drop stale keys when the map grows large.
    if (this.hits.size > 10000) {
      for (const [k, v] of this.hits) {
        if (v.every((t) => t <= cutoff)) this.hits.delete(k);
      }
    }
    return true;
  }
}

export function parseFirstArg(match: string | undefined): string | undefined {
  const first = match?.trim().split(/\s+/)[0];
  return first ? first : undefined;
}

export interface TelegramHandlerDeps {
  investigation: InvestigationService;
  users: UserRepository;
  rateLimiter?: SlidingWindowRateLimiter;
  logger?: { info: (m: string) => void; warn: (m: string) => void; error: (m: string) => void };
}

async function resolveTelegramUser(ctx: Context, users: UserRepository): Promise<string> {
  if (!ctx.from) throw new Error('Missing Telegram user');
  const account = await users.upsertTelegramAccount({
    telegramUserId: BigInt(ctx.from.id),
    username: ctx.from.username,
    firstName: ctx.from.first_name,
    lastChatId: ctx.chat?.id !== undefined ? BigInt(ctx.chat.id) : undefined,
  });
  return users.ensureUserForTelegramAccount(account.id);
}

function friendlyError(error: unknown, scanId?: string): string {
  if (isAppError(error)) {
    if (error.code === 'NOT_FOUND') {
      return scanId
        ? `Investigation ${scanId} was not found. It may not exist, or it belongs to someone else.`
        : 'Token not found: no investigations exist for that mint yet. Start one with /scan <mint_address>.';
    }
    if (error.code === 'VALIDATION_ERROR') return error.message;
    if (error.code === 'REPORT_NOT_AVAILABLE') return 'No report is available because the investigation failed.';
    if (error.code === 'REPORT_NOT_FOUND') return 'The investigation finished but no report was stored.';
  }
  return 'Something went wrong. Please try again shortly.';
}

/**
 * Registers bot commands. Handlers contain NO investigation logic — every
 * operation goes through InvestigationService (spec §5/§7), with Telegram
 * identity resolved via UserRepository.
 */
export function registerTelegramCommands(bot: Bot, deps: TelegramHandlerDeps): void {
  const { investigation, users } = deps;
  const logger = deps.logger ?? console;
  const rateLimiter = deps.rateLimiter ?? new SlidingWindowRateLimiter();

  bot.catch((err) => {
    logger.error(`[Telegram] Unhandled update error: ${err.message}`);
  });

  // Idempotency: Telegram may redeliver updates (webhook retries, polling
  // replay). Each update_id is recorded once; duplicates are dropped.
  bot.use(async (ctx, next) => {
    const isNew = await users.tryRecordTelegramUpdate(BigInt(ctx.update.update_id));
    if (!isNew) return;
    await next();
  });

  bot.command('start', async (ctx) => {
    await resolveTelegramUser(ctx, users).catch(() => undefined);
    await ctx.reply(truncateForTelegram(START_TEXT));
  });

  bot.command('help', async (ctx) => {
    await ctx.reply(truncateForTelegram(HELP_TEXT));
  });

  bot.command('scan', async (ctx) => {
    const mint = parseFirstArg(ctx.match);
    if (!mint) {
      await ctx.reply('Usage: /scan <mint_address>\nExample: /scan EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyEXTt1');
      return;
    }
    if (!isValidMintAddress(mint)) {
      await ctx.reply('That does not look like a valid Solana mint address (32–44 base58 characters). Paste the mint address, not a ticker or name.');
      return;
    }
    if (!rateLimiter.check(String(ctx.from?.id ?? 'unknown'))) {
      await ctx.reply('Rate limit reached. Please wait a minute before starting more investigations.');
      return;
    }
    try {
      const userId = await resolveTelegramUser(ctx, users);
      const scan = await investigation.createInvestigation(
        { mintAddress: mint, depth: 'standard' },
        { userId }
      );
      await ctx.reply(formatScanCreated(scan));
    } catch (error) {
      logger.error(`[Telegram] /scan failed: ${error instanceof Error ? error.message : String(error)}`);
      await ctx.reply(friendlyError(error));
    }
  });

  bot.command('status', async (ctx) => {
    const scanId = parseFirstArg(ctx.match);
    if (!scanId || !SCAN_ID_PATTERN.test(scanId)) {
      await ctx.reply('Usage: /status <scan_id>');
      return;
    }
    try {
      const userId = await resolveTelegramUser(ctx, users);
      const scan = await investigation.getInvestigation(scanId, { userId });
      await ctx.reply(formatScanStatus(scan));
    } catch (error) {
      await ctx.reply(friendlyError(error, scanId));
    }
  });

  bot.command('report', async (ctx) => {
    const scanId = parseFirstArg(ctx.match);
    if (!scanId || !SCAN_ID_PATTERN.test(scanId)) {
      await ctx.reply('Usage: /report <scan_id>');
      return;
    }
    try {
      const userId = await resolveTelegramUser(ctx, users);
      const result = await investigation.getInvestigationReport(scanId, { userId });
      if ('pending' in result) {
        await ctx.reply(`Report not ready yet (status: ${result.status}). Try again with /report ${scanId} shortly.`);
        return;
      }
      await ctx.reply(formatReportSummary(result));
    } catch (error) {
      await ctx.reply(friendlyError(error, scanId));
    }
  });

  bot.command('latest', async (ctx) => {
    try {
      const userId = await resolveTelegramUser(ctx, users);
      const list = await investigation.listInvestigations({ page: 1, limit: 5 }, { userId });
      await ctx.reply(formatLatestList(
        list.scans.map((s) => ({
          scanId: s.scanId,
          mintAddress: s.mintAddress,
          status: s.status,
          createdAt: s.createdAt,
        }))
      ));
    } catch (error) {
      await ctx.reply(friendlyError(error));
    }
  });
}
