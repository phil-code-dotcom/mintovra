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
  amountUsd: number | null;
  priceUsd: number | null;
  blockTime: string;
  poolAddress: string;
  source: string;
}

export function poolToMarketSnapshot(pool: NormalizedPool, observedAt = new Date().toISOString()): MarketSnapshot {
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
    observedAt,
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
  mint: string,
  token: { priceUsd: number | null; marketCapUsd: number | null; fdvUsd: number | null; volume24hUsd: number | null; priceChange24h: number | null } | null,
  pools: NormalizedPool[],
  observedAt: string
): MarketSnapshot {
  const sortedPools = [...pools].sort((a, b) => (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1));
  const primaryPool = sortedPools[0];
  const sumAvailable = (values: Array<number | null>): number | null => {
    const available = values.filter((value): value is number => value !== null);
    return available.length > 0 ? available.reduce((sum, value) => sum + value, 0) : null;
  };

  return {
    mint,
    poolAddress: primaryPool?.poolAddress ?? null,
    priceUsd: token?.priceUsd ?? null,
    liquidityUsd: sumAvailable(pools.map((pool) => pool.liquidityUsd)),
    volume24hUsd: token?.volume24hUsd ?? sumAvailable(pools.map((pool) => pool.volume24hUsd)),
    volume1hUsd: sumAvailable(pools.map((pool) => pool.volume1hUsd)),
    priceChange1h: primaryPool?.priceChange1h ?? null,
    priceChange6h: primaryPool?.priceChange6h ?? null,
    priceChange12h: primaryPool?.priceChange12h ?? null,
    priceChange24h: token?.priceChange24h ?? primaryPool?.priceChange24h ?? null,
    fdvUsd: token?.fdvUsd ?? null,
    marketCapUsd: token?.marketCapUsd ?? null,
    observedAt,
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
      avgTradeSizeUsd: null,
      largestTradeUsd: null,
      traderConcentration: null,
    };
  }

  const uniqueTraders = new Set(trades.map(t => t.trader));
  const buyTrades = trades.filter(t => t.side === 'buy');
  const sellTrades = trades.filter(t => t.side === 'sell');

  const buyVolumeUsd = buyTrades.every((trade) => trade.amountUsd !== null)
    ? buyTrades.reduce((sum, trade) => sum + (trade.amountUsd ?? 0), 0)
    : null;
  const sellVolumeUsd = sellTrades.every((trade) => trade.amountUsd !== null)
    ? sellTrades.reduce((sum, trade) => sum + (trade.amountUsd ?? 0), 0)
    : null;
  const hasCompleteVolume = buyVolumeUsd !== null && sellVolumeUsd !== null;

  const traderVolumes = new Map<string, number>();
  for (const trade of trades) {
    if (trade.amountUsd === null) continue;
    const current = traderVolumes.get(trade.trader) ?? 0;
    traderVolumes.set(trade.trader, current + trade.amountUsd);
  }

  const sortedVolumes = Array.from(traderVolumes.values()).sort((a, b) => b - a);
  const topTraderVolume = sortedVolumes[0] ?? 0;
  const totalVolume = buyVolumeUsd !== null && sellVolumeUsd !== null
    ? buyVolumeUsd + sellVolumeUsd
    : null;
  const traderConcentration = totalVolume !== null && totalVolume > 0
    ? topTraderVolume / totalVolume
    : null;

  return {
    totalTrades: trades.length,
    uniqueTraders: uniqueTraders.size,
    buyVolumeUsd,
    sellVolumeUsd,
    buyTradeCount: buyTrades.length,
    sellTradeCount: sellTrades.length,
    avgTradeSizeUsd: hasCompleteVolume && totalVolume !== null ? totalVolume / trades.length : null,
    largestTradeUsd: hasCompleteVolume
      ? Math.max(...trades.map((trade) => trade.amountUsd ?? 0))
      : null,
    traderConcentration,
  };
}