import { describe, expect, it } from 'vitest';
import { SlidingWindowRateLimiter, parseFirstArg } from './handlers.js';
import { isValidTelegramWebhookSecret } from './webhook.js';

describe('SlidingWindowRateLimiter', () => {
  it('allows up to the limit then blocks within the window', () => {
    const limiter = new SlidingWindowRateLimiter(3, 60_000);
    const t0 = 1_700_000_000_000;
    expect(limiter.check('42', t0)).toBe(true);
    expect(limiter.check('42', t0 + 1)).toBe(true);
    expect(limiter.check('42', t0 + 2)).toBe(true);
    expect(limiter.check('42', t0 + 3)).toBe(false);
    // Other users are unaffected.
    expect(limiter.check('7', t0 + 3)).toBe(true);
    // Window expiry frees capacity.
    expect(limiter.check('42', t0 + 60_001)).toBe(true);
  });
});

describe('parseFirstArg', () => {
  it('extracts the first token and rejects empties', () => {
    expect(parseFirstArg('EPjFWdd5 extra')).toBe('EPjFWdd5');
    expect(parseFirstArg('  scan_abc  ')).toBe('scan_abc');
    expect(parseFirstArg('')).toBeUndefined();
    expect(parseFirstArg(undefined)).toBeUndefined();
  });
});

describe('isValidTelegramWebhookSecret', () => {
  it('accepts only an exact match and fails closed without a secret', () => {
    expect(isValidTelegramWebhookSecret('s3cret', 's3cret')).toBe(true);
    expect(isValidTelegramWebhookSecret('wr0ng!', 's3cret')).toBe(false);
    expect(isValidTelegramWebhookSecret('s3cret', undefined)).toBe(false);
    expect(isValidTelegramWebhookSecret(undefined, 's3cret')).toBe(false);
    expect(isValidTelegramWebhookSecret(['s3cret'], 's3cret')).toBe(true);
  });
});
