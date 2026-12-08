import { NormalizedPool, NormalizedTrade, NormalizedOHLCV } from './token.normalizer.js';

export interface MarketSnapshot {
  mint: string;
  poolAddress: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  volume1hUsd: number | null;
  priceChange1h: number | null;
  priceChange6h: number | null;
  priceChange12h: number | null;
  priceChange24h: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  observedAt: string;
  source: string;
}

export interface TradeRecord {
  signature: string;
  mint: string;
  trader: string;
  side: 'buy' | 'sell';
  amount: string;
  amountUsd: number;
  priceUsd: number;
  blockTime: string;
  poolAddress: string;
  source: string;
}

export function poolToMarketSnapshot(pool: NormalizedPool): MarketSnapshot {
  return {
    mint: pool.mint,
    poolAddress: pool.poolAddress,
    priceUsd: null,
    liquidityUsd: pool.liquidityUsd,
    volume24hUsd: pool.volume24hUsd,
    volume1hUsd: pool.volume1hUsd,
    priceChange1h: pool.priceChange1h,
    priceChange6h: pool.priceChange6h,
    priceChange12h: pool.priceChange12h,
    priceChange24h: pool.priceChange24h,
    fdvUsd: null,
    marketCapUsd: null,
    observedAt: new Date().toISOString(),
    source: pool.source,
  };
}

export function tradesToTradeRecords(trades: NormalizedTrade[]): TradeRecord[] {
  return trades.map(t => ({
    signature: t.signature,
    mint: t.mint,
    trader: t.trader,
    side: t.side,
    amount: t.amount,
    amountUsd: t.amountUsd,
    priceUsd: t.priceUsd,
    blockTime: t.blockTime,
    poolAddress: t.poolAddress,
    source: t.source,
  }));
}

export function aggregateMarketData(
  token: { priceUsd: number | null; marketCapUsd: number | null; fdvUsd: number | null; volume24hUsd: number | null; priceChange24h: number | null } | null,
  pools: NormalizedPool[],
  trades: NormalizedTrade[]
): MarketSnapshot {
  const primaryPool = pools[0];

  return {
    mint: primaryPool?.mint ?? '',
    poolAddress: primaryPool?.poolAddress ?? null,
    priceUsd: token?.priceUsd ?? null,
    liquidityUsd: primaryPool?.liquidityUsd ?? null,
    volume24hUsd: token?.volume24hUsd ?? primaryPool?.volume24hUsd ?? null,
    volume1hUsd: primaryPool?.volume1hUsd ?? null,
    priceChange1h: primaryPool?.priceChange1h ?? null,
    priceChange6h: primaryPool?.priceChange6h ?? null,
    priceChange12h: primaryPool?.priceChange12h ?? null,
    priceChange24h: token?.priceChange24h ?? primaryPool?.priceChange24h ?? null,
    fdvUsd: token?.fdvUsd ?? null,
    marketCapUsd: token?.marketCapUsd ?? null,
    observedAt: new Date().toISOString(),
    source: 'coingecko',
  };
}

export function calculateTradeStats(trades: TradeRecord[]) {
  if (trades.length === 0) {
    return {
      totalTrades: 0,
      uniqueTraders: 0,
      buyVolumeUsd: 0,
      sellVolumeUsd: 0,
      buyTradeCount: 0,
      sellTradeCount: 0,
      avgTradeSizeUsd: 0,
      largestTradeUsd: 0,
      traderConcentration: 0,
    };
  }

  const uniqueTraders = new Set(trades.map(t => t.trader));
  const buyTrades = trades.filter(t => t.side === 'buy');
  const sellTrades = trades.filter(t => t.side === 'sell');

  const buyVolumeUsd = buyTrades.reduce((sum, t) => sum + t.amountUsd, 0);
  const sellVolumeUsd = sellTrades.reduce((sum, t) => sum + t.amountUsd, 0);

  const traderVolumes = new Map<string, number>();
  for (const trade of trades) {
    const current = traderVolumes.get(trade.trader) ?? 0;
    traderVolumes.set(trade.trader, current + trade.amountUsd);
  }

  const sortedVolumes = Array.from(traderVolumes.values()).sort((a, b) => b - a);
  const topTraderVolume = sortedVolumes[0] ?? 0;
  const totalVolume = buyVolumeUsd + sellVolumeUsd;
  const traderConcentration = totalVolume > 0 ? topTraderVolume / totalVolume : 0;

  return {
    totalTrades: trades.length,
    uniqueTraders: uniqueTraders.size,
    buyVolumeUsd,
    sellVolumeUsd,
    buyTradeCount: buyTrades.length,
    sellTradeCount: sellTrades.length,
    avgTradeSizeUsd: totalVolume / trades.length,
    largestTradeUsd: Math.max(...trades.map(t => t.amountUsd)),
    traderConcentration,
  };
}