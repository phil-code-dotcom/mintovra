export interface RugCheckTokenReport {
  mint: string;
  name: string;
  symbol: string;
  score: number;
  score_normalised: number;
  risks: Array<{
    name: string;
    description: string;
    level: 'info' | 'warn' | 'danger';
    score: number;
  }>;
  file_meta: {
    name: string;
    symbol: string;
    description: string;
    image: string;
    external_url: string;
  };
  token_meta: {
    mint: string;
    name: string;
    symbol: string;
    decimals: number;
    supply: string;
    freeze_authority: string | null;
    mint_authority: string | null;
    token_program: string;
  };
  markets: Array<{
    pubkey: string;
    base: { mint: string; amount: string; decimals: number };
    quote: { mint: string; amount: string; decimals: number };
    price: number;
    liquidity: string;
    volume_24h: string;
  }>;
  top_holders: Array<{
    address: string;
    amount: string;
    pct: number;
    insider: boolean;
  }>;
  creator: {
    address: string;
    token_count: number;
    rugged_count: number;
    rugged_percentage: number;
  };
}

export interface RugCheckSummaryReport {
  mint: string;
  score: number;
  score_normalised: number;
  risks: Array<{
    name: string;
    level: 'info' | 'warn' | 'danger';
  }>;
  mint_authority: string | null;
  freeze_authority: string | null;
}

export interface ProviderResult<T> {
  provider: 'rugcheck';
  status: 'success' | 'unavailable' | 'error';
  observedAt: string;
  data?: T;
  errorCode?: string;
  message?: string;
  requestDurationMs: number;
}

export type RugCheckTokenReportResult = ProviderResult<RugCheckTokenReport>;
export type RugCheckSummaryResult = ProviderResult<RugCheckSummaryReport>;