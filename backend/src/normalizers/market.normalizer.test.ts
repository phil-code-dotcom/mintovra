import { describe, expect, it } from 'vitest';
import { aggregateMarketData, calculateTradeStats, tradesToTradeRecords } from './market.normalizer.js';
import { normalizeOHLCV, normalizePools, normalizeTrades, type NormalizedPool } from './token.normalizer.js';
import type {
  CoinGeckoOHLCVResponse, CoinGeckoPoolsResponse, CoinGeckoTradesResponse, ProviderResult,
} from '../providers/coingecko/coingecko.types.js';

const MINT = 'So11111111111111111111111111111111111111112';
const OBSERVED_AT = '2026-12-14T10:00:00.000Z';

function normalizedPool(poolAddress: string, liquidityUsd: number | null): NormalizedPool {
  return {
    poolAddress,
    mint: MINT,
    dex: 'raydium',
    name: poolAddress,
    baseMint: MINT,
    quoteMint: 'USDC',
    liquidityUsd,
    volume24hUsd: null,
    volume1hUsd: null,
    volume6hUsd: null,
    volume12hUsd: null,
    priceChange1h: null,
    priceChange6h: null,
    priceChange12h: null,
    priceChange24h: null,
    createdAt: '',
    source: 'coingecko',
  };
}

describe('market normalization', () => {
  it('preserves missing pool liquidity instead of converting it to zero', () => {
    const result: ProviderResult<CoinGeckoPoolsResponse> = {
      provider: 'coingecko',
      status: 'success',
      observedAt: OBSERVED_AT,
      requestDurationMs: 1,
      data: {
        data: [{
          id: 'pool_id',
          type: 'pool',
          attributes: { address: 'pool_address', name: 'SOL / USDC' },
        }],
      },
    };

    expect(normalizePools(result)[0]?.liquidityUsd).toBeNull();
  });

  it('aggregates known liquidity across pools and selects the best-observed pool', () => {
    const pools = [
      normalizedPool('pool-one', 100),
      normalizedPool('pool-two', 250),
      normalizedPool('pool-three', null),
    ];

    const snapshot = aggregateMarketData(MINT, null, pools, OBSERVED_AT);

    expect(snapshot.liquidityUsd).toBe(350);
    expect(snapshot.poolAddress).toBe('pool-two');
    expect(snapshot.observedAt).toBe(OBSERVED_AT);
  });

  it('keeps liquidity unknown when no returned pool reports it', () => {
    const snapshot = aggregateMarketData(MINT, null, [normalizedPool('pool-one', null)], OBSERVED_AT);

    expect(snapshot.liquidityUsd).toBeNull();
  });

  it('keeps unreported trade volume and price unknown in trade statistics', () => {
    const result: ProviderResult<CoinGeckoTradesResponse> = {
      provider: 'coingecko',
      status: 'success',
      observedAt: OBSERVED_AT,
      requestDurationMs: 1,
      data: {
        data: [{
          id: 'trade-id',
          type: 'trade',
          attributes: {
            block_timestamp: OBSERVED_AT,
            tx_hash: 'signature',
            tx_from_address: 'trader',
            kind: 'buy',
            from_token_address: 'quote',
            to_token_address: MINT,
            from_token_amount: '1',
            to_token_amount: '2',
          },
        }],
      },
    };

    const trades = normalizeTrades(result, 'pool');
    const stats = calculateTradeStats(tradesToTradeRecords(trades));

    expect(trades[0]).toMatchObject({ amountUsd: null, priceUsd: null });
    expect(stats).toMatchObject({
      buyVolumeUsd: null,
      avgTradeSizeUsd: null,
      largestTradeUsd: null,
      traderConcentration: null,
    });
  });

  it('does not convert missing or invalid OHLCV values to zero', () => {
    const result: ProviderResult<CoinGeckoOHLCVResponse> = {
      provider: 'coingecko',
      status: 'success',
      observedAt: OBSERVED_AT,
      requestDurationMs: 1,
      data: {
        data: {
          attributes: {
            ohlcv_list: [
              [1_797_744_000, '1', '2', '0.5', '1.5', 'invalid'],
              [1_797_744_001, 'missing', '2', '0.5', '1.5', '100'],
            ],
          },
        },
      },
    };

    const candles = normalizeOHLCV(result);

    expect(candles).toHaveLength(1);
    expect(candles[0]?.volume).toBeNull();
    expect(candles[0]?.open).toBe(1);
  });
});
