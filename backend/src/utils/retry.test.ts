import { describe, expect, it } from 'vitest';
import { isRetryableError, withRetry } from './retry.js';
import { ProviderError, ValidationError } from './errors.js';

describe('isRetryableError (audit regression)', () => {
  it('retries provider 429/5xx via statusCode', () => {
    expect(isRetryableError(new ProviderError('coingecko', 'Rate limited', 'RATE_LIMITED', 429))).toBe(true);
    expect(isRetryableError(new ProviderError('coingecko', 'Server error', 'SERVER_ERROR', 502))).toBe(true);
  });

  it('does not retry provider 4xx or validation errors', () => {
    expect(isRetryableError(new ProviderError('coingecko', 'Not found', 'NOT_FOUND', 404))).toBe(false);
    expect(isRetryableError(new ValidationError('bad input'))).toBe(false);
  });

  it('withRetry actually retries a flaky provider call', async () => {
    let attempts = 0;
    const result = await withRetry(
      async () => {
        attempts++;
        if (attempts < 3) throw new ProviderError('helius', 'Rate limited', 'RATE_LIMITED', 429);
        return 'ok';
      },
      { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 2, retryable: isRetryableError }
    );
    expect(result).toBe('ok');
    expect(attempts).toBe(3);
  });
});
