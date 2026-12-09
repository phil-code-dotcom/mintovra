import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Regression: GEMINI_MODEL='' (present-but-empty in .env) previously
// overrode the valid default and produced model "" → HTTP 404 from Google.
describe('env GEMINI_MODEL handling', () => {
  const original = process.env.GEMINI_MODEL;

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    if (original === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = original;
    vi.resetModules();
  });

  it('empty string falls back to the valid default model', async () => {
    process.env.GEMINI_MODEL = '';
    const { getEnv } = await import('./env.js');
    expect(getEnv().GEMINI_MODEL).toBe('gemini-3.5-flash-lite');
  });

  it('explicit value is preserved', async () => {
    process.env.GEMINI_MODEL = 'custom-model-x';
    const { getEnv } = await import('./env.js');
    expect(getEnv().GEMINI_MODEL).toBe('custom-model-x');
  });
});
