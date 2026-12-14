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
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  volume1hUsd: number | null;
  volume6hUsd: number | null;
  volume12hUsd: number | null;
  priceChange1h: number | null;
  priceChange6h: number | null;
  priceChange12h: number | null;
  priceChange24h: number | null;
  createdAt: string;
  source: 'coingecko';
}

export interface NormalizedTrade {
  signature: string;
  mint: string;
  trader: string;
  side: 'buy' | 'sell';
  amount: string;
  amountUsd: number | null;
  priceUsd: number | null;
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
  volume: number | null;
  source: 'coingecko';
}

export interface NormalizedHolder {
  wallet: string;
  tokenAccount: string | null;
  ownerAddress: string | null;
  amount: string;
  percentage: number | null;
  rank: number;
  isContract: boolean | null;
  accountClassification: 'pool' | 'exchange' | 'burn' | 'program' | 'wallet' | 'unknown';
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
    fdvUsd: num(attrs.fdv_usd),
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
      liquidityUsd: num(attrs.reserve_in_usd),
      volume24hUsd: num(volume.h24),
      volume1hUsd: num(volume.h1),
      volume6hUsd: num(volume.h6),
      volume12hUsd: num(volume.h12),
      priceChange1h: num(changes.h1),
      priceChange6h: num(changes.h6),
      priceChange12h: num(changes.h12),
      priceChange24h: num(changes.h24),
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
      amountUsd: num(a.volume_in_usd),
      priceUsd: num(isBuy ? a.price_to_in_usd : a.price_from_in_usd),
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

  return list.flatMap(([timestamp, open, high, low, close, volume]) => {
    const observedTimestamp = num(timestamp);
    const openValue = num(open);
    const highValue = num(high);
    const lowValue = num(low);
    const closeValue = num(close);
    if (
      observedTimestamp === null || openValue === null || highValue === null
      || lowValue === null || closeValue === null
    ) return [];

    const observedDate = new Date(observedTimestamp * 1000);
    if (!Number.isFinite(observedDate.getTime())) return [];

    return [{
      timestamp: observedDate.toISOString(),
      open: openValue,
      high: highValue,
      low: lowValue,
      close: closeValue,
      volume: num(volume),
      source: 'coingecko' as const,
    }];
  });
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
        tokenAccount: null,
        ownerAddress: null,
        amount: String(h.amount),
        percentage: h.percentage,
        rank: h.rank ?? i + 1,
        isContract: h.is_contract ?? null,
        accountClassification: h.is_contract === true ? 'program' : 'unknown',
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
        tokenAccount: null,
        ownerAddress: null,
        amount: String(a.amount ?? ''),
        percentage: a.percentage ?? null,
        rank: i + 1,
        isContract: a.is_contract ?? null,
        accountClassification: a.is_contract === true ? 'program' : 'unknown',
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
