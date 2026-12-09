import {
  CoinGeckoTokenResponse,
  CoinGeckoPoolsResponse,
  CoinGeckoTradesResponse,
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
  source: string;
}

export interface NormalizedHolders {
  mint: string;
  holders: NormalizedHolder[];
  totalHolders: number;
  updatedAt: string;
  source: 'coingecko';
}

function num(value: string | number | undefined | null): number | null {
  if (value === undefined || value === null) return null;
  const n = typeof value === 'number' ? value : Number.parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

function num0(value: string | number | undefined | null): number {
  return num(value) ?? 0;
}

function stripSolanaPrefix(id: string | undefined): string {
  return id ? id.replace(/^solana_/, '') : '';
}

/**
 * Maps the current Onchain API token envelope
 * ({ data: { attributes: { price_usd: "0.00000189", … } } })
 * to NormalizedToken. Missing attributes yield null fields, never invented data.
 */
export function normalizeToken(result: ProviderResult<CoinGeckoTokenResponse>): NormalizedToken | null {
  const attrs = result.status === 'success' ? result.data?.data?.attributes : undefined;
  if (!attrs) return null;

  const marketCap = num(attrs.market_cap_usd);
  return {
    mint: attrs.address ?? '',
    name: attrs.name ?? null,
    symbol: attrs.symbol?.toUpperCase() ?? null,
    decimals: attrs.decimals ?? null,
    supply: attrs.total_supply ?? null,
    marketCapUsd: marketCap,
    fdvUsd: num(attrs.fdv_usd) ?? marketCap,
    priceUsd: num(attrs.price_usd),
    volume24hUsd: num(attrs.volume_usd?.h24),
    priceChange24h: null,
    lastUpdated: result.observedAt,
    source: 'coingecko',
    coingeckoId: attrs.coingecko_coin_id ?? null,
  };
}

export function normalizePools(result: ProviderResult<CoinGeckoPoolsResponse>): NormalizedPool[] {
  if (result.status !== 'success' || !result.data?.data) return [];

  return result.data.data.map((item) => {
    const attrs = item.attributes;
    const volume = attrs.volume_usd ?? {};
    const changes = attrs.price_change_percentage ?? {};
    return {
      poolAddress: attrs.address,
      mint: stripSolanaPrefix(item.relationships?.base_token?.data?.id),
      dex: item.relationships?.dex?.data?.id ?? '',
      name: attrs.name,
      baseMint: stripSolanaPrefix(item.relationships?.base_token?.data?.id),
      quoteMint: stripSolanaPrefix(item.relationships?.quote_token?.data?.id),
      liquidityUsd: num0(attrs.reserve_in_usd),
      volume24hUsd: num0(volume.h24),
      volume1hUsd: num0(volume.h1),
      volume6hUsd: num0(volume.h6),
      volume12hUsd: num0(volume.h12),
      priceChange1h: num0(changes.h1),
      priceChange6h: num0(changes.h6),
      priceChange12h: num0(changes.h12),
      priceChange24h: num0(changes.h24),
      createdAt: attrs.pool_created_at ?? '',
      source: 'coingecko' as const,
    };
  });
}

export function normalizeTrades(
  result: ProviderResult<CoinGeckoTradesResponse>,
  poolAddress = ''
): NormalizedTrade[] {
  if (result.status !== 'success' || !result.data?.data) return [];

  const trades: NormalizedTrade[] = [];
  for (const item of result.data.data) {
    const a = item.attributes;
    if (!a || (a.kind !== 'buy' && a.kind !== 'sell')) continue;
    const isBuy = a.kind === 'buy';
    trades.push({
      signature: a.tx_hash,
      mint: isBuy ? a.to_token_address : a.from_token_address,
      trader: a.tx_from_address,
      side: a.kind,
      amount: String(isBuy ? a.to_token_amount : a.from_token_amount),
      amountUsd: num0(a.volume_in_usd),
      priceUsd: num0(isBuy ? a.price_to_in_usd : a.price_from_in_usd),
      blockTime: a.block_timestamp,
      poolAddress,
      source: 'coingecko',
    });
  }
  return trades;
}

export function normalizeOHLCV(result: ProviderResult<CoinGeckoOHLCVResponse>): NormalizedOHLCV[] {
  if (result.status !== 'success') return [];
  const list = result.data?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) return [];

  return list.map(([timestamp, open, high, low, close, volume]) => ({
    timestamp: new Date(Number(timestamp) * 1000).toISOString(),
    open: num0(open),
    high: num0(high),
    low: num0(low),
    close: num0(close),
    volume: num0(volume),
    source: 'coingecko' as const,
  }));
}

export function normalizeHolders(result: ProviderResult<CoinGeckoTopHoldersResponse>): NormalizedHolders | null {
  if (result.status !== 'success' || !result.data) return null;

  const data = result.data;

  // Legacy flat shape: { holders: [...] }
  if (Array.isArray(data.holders)) {
    return {
      mint: data.token_address ?? '',
      holders: data.holders.map((h, i) => ({
        wallet: h.address,
        tokenAccount: h.address,
        amount: String(h.amount),
        percentage: h.percentage,
        rank: h.rank ?? i + 1,
        isContract: h.is_contract ?? false,
        source: 'coingecko',
      })),
      totalHolders: data.total_holders ?? data.holders.length,
      updatedAt: result.observedAt,
      source: 'coingecko',
    };
  }

  // Envelope shape: { data: [{ attributes: {...} }] } (Analyst-tier; defensive)
  if (Array.isArray(data.data)) {
    const holders: NormalizedHolder[] = [];
    data.data.forEach((item, i) => {
      const a = item.attributes;
      if (!a?.address) return;
      holders.push({
        wallet: a.address,
        tokenAccount: a.address,
        amount: String(a.amount ?? ''),
        percentage: a.percentage ?? 0,
        rank: i + 1,
        isContract: a.is_contract ?? false,
        source: 'coingecko',
      });
    });
    if (holders.length === 0) return null;
    return {
      mint: data.token_address ?? '',
      holders,
      totalHolders: data.total_holders ?? holders.length,
      updatedAt: result.observedAt,
      source: 'coingecko',
    };
  }

  return null;
}
