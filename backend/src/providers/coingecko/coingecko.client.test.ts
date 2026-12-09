import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoinGeckoClient } from './coingecko.client.js';
import {
  normalizeToken, normalizePools, normalizeTrades, normalizeOHLCV, normalizeHolders,
} from '../../normalizers/token.normalizer.js';

// Fixtures trimmed from REAL CoinGecko Onchain API responses captured
// 2026-12-08/09 with the configured Demo key (BONK).
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

const tokenFixture = {
  data: {
    id: `solana_${BONK}`,
    type: 'token',
    attributes: {
      address: BONK, name: 'Bonk', symbol: 'Bonk', decimals: 5,
      coingecko_coin_id: 'bonk',
      total_supply: '8799426213190139912.0',
      price_usd: '0.000001883424991',
      fdv_usd: '165730592.391676',
      market_cap_usd: '165730592.391676',
      volume_usd: { h24: '544569.763365781' },
    },
  },
};

const poolsFixture = {
  data: [{
    id: 'solana_5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9',
    type: 'pool',
    attributes: {
      address: '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9',
      name: 'Bonk / SOL',
      pool_created_at: '2026-05-01T00:00:04Z',
      reserve_in_usd: '184209.6331',
      volume_usd: { h1: '15632.3016442581', h6: '63589.3391869469', h24: '254652.367590759' },
      price_change_percentage: { h1: '-1.08', h6: '-1.32', h24: '-2.29' },
    },
    relationships: {
      base_token: { data: { id: `solana_${BONK}` } },
      quote_token: { data: { id: 'solana_So11111111111111111111111111111111111111112' } },
      dex: { data: { id: 'orca' } },
    },
  }],
};

const tradesFixture = {
  data: [
    {
      id: 'solana_479187407_txhashbuy',
      type: 'trade',
      attributes: {
        block_number: 479187407, block_timestamp: '2026-12-09T00:04:49Z',
        tx_hash: 'txhashbuy', tx_from_address: 'Trader111111111111111111111111111111111111',
        kind: 'buy', from_token_address: 'So11111111111111111111111111111111111111112',
        to_token_address: BONK, from_token_amount: '0.000218677', to_token_amount: '6930.5204',
        price_from_in_usd: '59.691304180085896612164759704',
        price_to_in_usd: '0.00000188342499131647364764832105368338',
        volume_in_usd: '0.013053115324188643613458353157791608',
      },
    },
    {
      id: 'solana_479187408_txhashsell',
      type: 'trade',
      attributes: {
        block_number: 479187408, block_timestamp: '2026-12-09T00:04:52Z',
        tx_hash: 'txhashsell', tx_from_address: 'Trader222222222222222222222222222222222222',
        kind: 'sell', from_token_address: BONK,
        to_token_address: 'So11111111111111111111111111111111111111112',
        from_token_amount: '5000', to_token_amount: '0.001',
        price_from_in_usd: '0.00000188', price_to_in_usd: '59.69',
        volume_in_usd: '0.0094',
      },
    },
  ],
};

const ohlcvFixture = {
  data: {
    attributes: {
      ohlcv_list: [[1796774400, '0.000001889', '0.000001889', '0.000001880', '0.000001883', '505.07']],
    },
  },
};

interface CapturedCall { url: string; headers: Record<string, string> }

function stubFetch(handler: (url: string) => { status: number; body: unknown } | 'malformed') {
  const calls: CapturedCall[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { headers?: Record<string, string> }) => {
    calls.push({ url: String(url), headers: init?.headers ?? {} });
    const outcome = handler(String(url));
    if (outcome === 'malformed') {
      return { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token'); } } as unknown as Response;
    }
    return {
      ok: outcome.status >= 200 && outcome.status < 300,
      status: outcome.status,
      json: async () => outcome.body,
    } as unknown as Response;
  }));
  return calls;
}

function demoClient() {
  return new CoinGeckoClient({ baseUrl: 'https://api.coingecko.com', apiKey: 'demo-test-key', maxRetries: 1 });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('CoinGeckoClient auth header by host (regression: Demo vs Pro)', () => {
  it('sends x-cg-demo-api-key to the public host', async () => {
    const calls = stubFetch(() => ({ status: 200, body: tokenFixture }));
    await demoClient().getTokenByAddress(BONK);
    expect(calls[0]?.headers['x-cg-demo-api-key']).toBe('demo-test-key');
    expect(calls[0]?.headers['x-cg-pro-api-key']).toBeUndefined();
  });

  it('sends x-cg-pro-api-key to the pro host', async () => {
    const calls = stubFetch(() => ({ status: 200, body: tokenFixture }));
    const client = new CoinGeckoClient({ baseUrl: 'https://pro-api.coingecko.com', apiKey: 'pro-test-key', maxRetries: 1 });
    await client.getTokenByAddress(BONK);
    expect(calls[0]?.headers['x-cg-pro-api-key']).toBe('pro-test-key');
    expect(calls[0]?.headers['x-cg-demo-api-key']).toBeUndefined();
  });
});

describe('CoinGeckoClient envelope normalization (real captured shapes)', () => {
  it('normalizes token attributes incl. decimals', async () => {
    stubFetch(() => ({ status: 200, body: tokenFixture }));
    const result = await demoClient().getTokenByAddress(BONK);
    expect(result.status).toBe('success');
    const token = normalizeToken(result);
    expect(token).toMatchObject({
      mint: BONK, name: 'Bonk', symbol: 'BONK', decimals: 5,
      priceUsd: 0.000001883424991, marketCapUsd: 165730592.391676,
    });
  });

  it('normalizes pools: reserve→liquidity, dex/base/quote from relationships', async () => {
    stubFetch(() => ({ status: 200, body: poolsFixture }));
    const result = await demoClient().getTokenPools(BONK);
    const pools = normalizePools(result);
    expect(pools).toHaveLength(1);
    expect(pools[0]).toMatchObject({
      dex: 'orca', baseMint: BONK, liquidityUsd: 184209.6331, volume24hUsd: 254652.367590759,
    });
    expect(pools[0]?.quoteMint).toBe('So11111111111111111111111111111111111111112');
  });

  it('normalizes trades: kind→side, amounts and USD volume', async () => {
    stubFetch(() => ({ status: 200, body: tradesFixture }));
    const result = await demoClient().getPoolTrades('pooladdr', { limit: 2 });
    const trades = normalizeTrades(result, 'pooladdr');
    expect(trades).toHaveLength(2);
    expect(trades[0]).toMatchObject({ side: 'buy', amount: '6930.5204', mint: BONK, poolAddress: 'pooladdr' });
    expect(trades[0]?.amountUsd).toBeCloseTo(0.013053115324188643);
    expect(trades[1]).toMatchObject({ side: 'sell', amount: '5000', mint: BONK });
  });

  it('translates timeframe 1h→hour and normalizes ohlcv_list tuples', async () => {
    const calls = stubFetch(() => ({ status: 200, body: ohlcvFixture }));
    const result = await demoClient().getPoolOHLCV('pooladdr', '1h', { limit: 3 });
    expect(calls[0]?.url).toContain('/ohlcv/hour');
    const candles = normalizeOHLCV(result);
    expect(candles).toHaveLength(1);
    expect(candles[0]).toMatchObject({ open: 0.000001889, close: 0.000001883, volume: 505.07 });
    expect(candles[0]?.timestamp).toBe(new Date(1796774400 * 1000).toISOString());
  });

  it('missing fields normalize to nulls instead of crashing', async () => {
    stubFetch(() => ({ status: 200, body: { data: { id: 'x', type: 'token', attributes: { address: BONK } } } }));
    const result = await demoClient().getTokenByAddress(BONK);
    const token = normalizeToken(result);
    expect(token?.name).toBeNull();
    expect(token?.priceUsd).toBeNull();
    expect(token?.decimals).toBeNull();
  });
});

describe('CoinGeckoClient failure modes', () => {
  it('404 → unavailable (unindexed token)', async () => {
    stubFetch(() => ({ status: 404, body: { status: { error_code: 404, error_message: 'Not found' } } }));
    const result = await demoClient().getTokenByAddress(BONK);
    expect(result.status).toBe('unavailable');
  });

  it('401 (Analyst-gated holders on Demo) → error UNAUTHORIZED', async () => {
    stubFetch(() => ({ status: 401, body: { status: { error_code: 401, error_message: 'Analyst plan only' } } }));
    const result = await demoClient().getTopHolders(BONK);
    expect(result.status).toBe('error');
    expect(result.errorCode).toBe('UNAUTHORIZED');
    expect(normalizeHolders(result)).toBeNull();
  });

  it('429 → error RATE_LIMITED', async () => {
    stubFetch(() => ({ status: 429, body: {} }));
    const result = await demoClient().getTokenByAddress(BONK);
    expect(result.status).toBe('error');
    expect(result.errorCode).toBe('RATE_LIMITED');
  });

  it('malformed JSON → error, no crash', async () => {
    stubFetch(() => 'malformed');
    const result = await demoClient().getTokenByAddress(BONK);
    expect(result.status).toBe('error');
  });
});
