// CoinGecko Onchain API types — verified live against the Demo API
// (2026-12-08, BONK). Responses use a { data: { attributes } } envelope
// with string-encoded numbers, NOT the legacy flat /coins shape.

export interface CoinGeckoTokenAttributes {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  image_url?: string;
  coingecko_coin_id?: string;
  total_supply?: string;
  normalized_total_supply?: string;
  price_usd?: string;
  fdv_usd?: string;
  total_reserve_in_usd?: string;
  market_cap_usd?: string;
  volume_usd?: { h24?: string | number };
}

export interface CoinGeckoTokenResponse {
  data: {
    id: string;
    type: string;
    attributes: CoinGeckoTokenAttributes;
  };
}

export interface CoinGeckoPoolAttributes {
  address: string;
  name: string;
  pool_created_at?: string;
  reserve_in_usd?: string;
  base_token_price_usd?: string;
  token_price_usd?: string;
  fdv_usd?: string;
  market_cap_usd?: string;
  volume_usd?: Partial<Record<'m5' | 'm15' | 'm30' | 'h1' | 'h6' | 'h12' | 'h24', string | number>>;
  price_change_percentage?: Partial<Record<'m5' | 'm15' | 'm30' | 'h1' | 'h6' | 'h12' | 'h24', string | number>>;
}

export interface CoinGeckoPoolItem {
  id: string;
  type: string;
  attributes: CoinGeckoPoolAttributes;
  relationships?: {
    base_token?: { data?: { id: string } };
    quote_token?: { data?: { id: string } };
    dex?: { data?: { id: string } };
  };
}

export interface CoinGeckoPoolsResponse {
  data: CoinGeckoPoolItem[];
}

export interface CoinGeckoTradeAttributes {
  block_number?: number;
  block_timestamp: string;
  tx_hash: string;
  tx_from_address: string;
  kind: string;
  from_token_address: string;
  to_token_address: string;
  from_token_amount: string;
  to_token_amount: string;
  price_from_in_usd?: string;
  price_to_in_usd?: string;
  volume_in_usd?: string;
}

export interface CoinGeckoTradeItem {
  id: string;
  type: string;
  attributes: CoinGeckoTradeAttributes;
}

export interface CoinGeckoTradesResponse {
  data: CoinGeckoTradeItem[];
}

export interface CoinGeckoOHLCVResponse {
  data: {
    attributes: {
      // [timestampSeconds, open, high, low, close, volume]
      ohlcv_list: Array<[number, string | number, string | number, string | number, string | number, string | number]>;
    };
  };
}

// Holders is Analyst-plan-gated on CoinGecko (401 on Demo — verified live
// 2026-12-08). Types support both the legacy flat shape and an
// envelope/item shape defensively; the worker falls back to RugCheck
// topHolders when this endpoint is unavailable.
export interface CoinGeckoHolderResponse {
  address: string;
  amount: string;
  percentage: number;
  rank?: number;
  token_address?: string;
  is_contract?: boolean;
}

export interface CoinGeckoHoldersEnvelopeItem {
  id?: string;
  type?: string;
  attributes?: {
    address?: string;
    amount?: string | number;
    percentage?: number;
    is_contract?: boolean;
  };
}

export interface CoinGeckoTopHoldersResponse {
  token_address?: string;
  holders?: CoinGeckoHolderResponse[];
  total_holders?: number;
  data?: CoinGeckoHoldersEnvelopeItem[];
}

export interface ProviderResult<T> {
  provider: 'coingecko';
  status: 'success' | 'unavailable' | 'error';
  observedAt: string;
  data?: T;
  errorCode?: string;
  message?: string;
  requestDurationMs: number;
}

export type CoinGeckoTokenResult = ProviderResult<CoinGeckoTokenResponse>;
export type CoinGeckoPoolsResult = ProviderResult<CoinGeckoPoolsResponse>;
export type CoinGeckoTradesResult = ProviderResult<CoinGeckoTradesResponse>;
export type CoinGeckoOHLCVResult = ProviderResult<CoinGeckoOHLCVResponse>;
export type CoinGeckoHoldersResult = ProviderResult<CoinGeckoTopHoldersResponse>;
