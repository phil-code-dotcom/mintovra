import {
  CoinGeckoTokenResponse,
  CoinGeckoPoolResponse,
  CoinGeckoTradeResponse,
  CoinGeckoOHLCVResponse,
  CoinGeckoTopHoldersResponse,
  ProviderResult,
} from '../providers/coingecko/coingecko.types.js';

export interface NormalizedToken {
  mint: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  supply: string | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  priceUsd: number | null;
  volume24hUsd: number | null;
  priceChange24h: number | null;
  lastUpdated: string;
  source: 'coingecko';
  coingeckoId: string | null;
}

export interface NormalizedPool {
  poolAddress: string;
  mint: string;
  dex: string;
  name: string;
  baseMint: string;
  quoteMint: string;
  liquidityUsd: number;
  volume24hUsd: number;
  volume1hUsd: number;
  volume6hUsd: number;
  volume12hUsd: number;
  priceChange1h: number;
  priceChange6h: number;
  priceChange12h: number;
  priceChange24h: number;
  createdAt: string;
  source: 'coingecko';
}

export interface NormalizedTrade {
  signature: string;
  mint: string;
  trader: string;
  side: 'buy' | 'sell';
  amount: string;
  amountUsd: number;
  priceUsd: number;
  blockTime: string;
  poolAddress: string;
  source: 'coingecko';
}

export interface NormalizedOHLCV {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  source: 'coingecko';
}

export interface NormalizedHolder {
  wallet: string;
  tokenAccount: string;
  amount: string;
  percentage: number;
  rank: number;
  isContract: boolean;
  source: 'coingecko';
}

export interface NormalizedHolders {
  mint: string;
  holders: NormalizedHolder[];
  totalHolders: number;
  updatedAt: string;
  source: 'coingecko';
}

export function normalizeToken(result: ProviderResult<CoinGeckoTokenResponse>): NormalizedToken | null {
  if (result.status !== 'success' || !result.data) return null;

  const data = result.data;
  const marketData = data.market_data;

  return {
    mint: data.platforms?.solana ?? '',
    name: data.name ?? null,
    symbol: data.symbol?.toUpperCase() ?? null,
    decimals: null,
    supply: marketData?.circulating_supply?.toString() ?? null,
    marketCapUsd: marketData?.market_cap?.usd ?? null,
    fdvUsd: marketData?.market_cap?.usd ?? null,
    priceUsd: marketData?.current_price?.usd ?? null,
    volume24hUsd: marketData?.total_volume?.usd ?? null,
    priceChange24h: marketData?.price_change_percentage_24h ?? null,
    lastUpdated: result.observedAt,
    source: 'coingecko',
    coingeckoId: data.id,
  };
}

export function normalizePools(result: ProviderResult<CoinGeckoPoolResponse[]>): NormalizedPool[] {
  if (result.status !== 'success' || !result.data) return [];

  return result.data.map(pool => ({
    poolAddress: pool.address,
    mint: pool.base_token.address,
    dex: pool.dex,
    name: pool.name,
    baseMint: pool.base_token.address,
    quoteMint: pool.quote_token.address,
    liquidityUsd: pool.reserve_usd,
    volume24hUsd: pool.volume_usd?.h24 ?? 0,
    volume1hUsd: pool.volume_usd?.h1 ?? 0,
    volume6hUsd: pool.volume_usd?.h6 ?? 0,
    volume12hUsd: pool.volume_usd?.h12 ?? 0,
    priceChange1h: pool.price_change_percentage?.h1 ?? 0,
    priceChange6h: pool.price_change_percentage?.h6 ?? 0,
    priceChange12h: pool.price_change_percentage?.h12 ?? 0,
    priceChange24h: pool.price_change_percentage?.h24 ?? 0,
    createdAt: pool.created_at,
    source: 'coingecko',
  }));
}

export function normalizeTrades(result: ProviderResult<CoinGeckoTradeResponse[]>): NormalizedTrade[] {
  if (result.status !== 'success' || !result.data) return [];

  return result.data.map(trade => ({
    signature: trade.tx_hash,
    mint: trade.token_address,
    trader: trade.from_address,
    side: trade.side,
    amount: trade.amount,
    amountUsd: trade.amount_usd,
    priceUsd: trade.price_usd,
    blockTime: trade.block_timestamp,
    poolAddress: trade.pool_address,
    source: 'coingecko',
  }));
}

export function normalizeOHLCV(result: ProviderResult<CoinGeckoOHLCVResponse[]>): NormalizedOHLCV[] {
  if (result.status !== 'success' || !result.data) return [];

  return result.data.map(candle => ({
    timestamp: new Date(candle.timestamp).toISOString(),
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    volume: candle.volume,
    source: 'coingecko',
  }));
}

export function normalizeHolders(result: ProviderResult<CoinGeckoTopHoldersResponse>): NormalizedHolders | null {
  if (result.status !== 'success' || !result.data) return null;

  const data = result.data;

  return {
    mint: data.token_address,
    holders: data.holders.map(h => ({
      wallet: h.address,
      tokenAccount: h.address,
      amount: h.amount,
      percentage: h.percentage,
      rank: h.rank,
      isContract: h.is_contract,
      source: 'coingecko',
    })),
    totalHolders: data.total_holders,
    updatedAt: result.observedAt,
    source: 'coingecko',
  };
}