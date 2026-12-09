import { timingSafeEqual } from 'node:crypto';

/**
 * Validates Telegram's X-Telegram-Bot-Api-Secret-Token header against the
 * configured shared secret (spec §7). Constant-time comparison; fails closed
 * when no secret is configured.
 */
export function isValidTelegramWebhookSecret(
  headerValue: string | string[] | undefined,
  secret: string | undefined
): boolean {
  if (!secret) return false;
  const provided = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
