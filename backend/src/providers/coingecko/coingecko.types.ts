export interface CoinGeckoTokenResponse {
  id: string;
  symbol: string;
  name: string;
  platforms: Record<string, string>;
  market_cap_rank?: number;
  market_data?: {
    current_price: Record<string, number>;
    market_cap: Record<string, number>;
    total_volume: Record<string, number>;
    circulating_supply?: number;
    total_supply?: number;
    max_supply?: number;
    ath: Record<string, number>;
    atl: Record<string, number>;
    price_change_percentage_24h?: number;
    price_change_percentage_7d?: number;
  };
  community_data?: {
    twitter_followers?: number;
    reddit_subscribers?: number;
  };
  developer_data?: {
    forks?: number;
    stars?: number;
    subscribers?: number;
    total_issues?: number;
    closed_issues?: number;
    pull_requests_merged?: number;
    commit_count_4_weeks?: number;
  };
  last_updated: string;
}

export interface CoinGeckoPoolResponse {
  address: string;
  name: string;
  base_token: {
    address: string;
    symbol: string;
    name: string;
    decimals: number;
  };
  quote_token: {
    address: string;
    symbol: string;
    name: string;
    decimals: number;
  };
  reserve_usd: number;
  volume_usd: {
    h24: number;
    h1: number;
    h6: number;
    h12: number;
  };
  price_change_percentage: {
    h1: number;
    h6: number;
    h12: number;
    h24: number;
  };
  dex: string;
  network: string;
  created_at: string;
}

export interface CoinGeckoTradeResponse {
  tx_hash: string;
  block_number: number;
  block_timestamp: string;
  from_address: string;
  to_address: string;
  token_address: string;
  token_symbol: string;
  token_decimals: number;
  amount: string;
  amount_usd: number;
  price_usd: number;
  side: 'buy' | 'sell';
  pool_address: string;
}

export interface CoinGeckoOHLCVResponse {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CoinGeckoHolderResponse {
  address: string;
  amount: string;
  percentage: number;
  rank: number;
  token_address: string;
  is_contract: boolean;
}

export interface CoinGeckoTopHoldersResponse {
  token_address: string;
  holders: CoinGeckoHolderResponse[];
  total_holders: number;
  updated_at: string;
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
export type CoinGeckoPoolsResult = ProviderResult<CoinGeckoPoolResponse[]>;
export type CoinGeckoTradesResult = ProviderResult<CoinGeckoTradeResponse[]>;
export type CoinGeckoOHLCVResult = ProviderResult<CoinGeckoOHLCVResponse[]>;
export type CoinGeckoHoldersResult = ProviderResult<CoinGeckoTopHoldersResponse>;