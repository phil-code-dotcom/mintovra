// RugCheck API types — verified live against the current API
// (2026-12-08, BONK report). NOTE: the live shape differs from the legacy
// types previously declared here (creator is a string, metadata lives in
// tokenMeta/fileMeta camelCase, holders in topHolders).

export interface RugCheckTokenMeta {
  name: string;
  symbol: string;
  uri?: string;
  mutable?: boolean;
  updateAuthority?: string | null;
}

export interface RugCheckFileMeta {
  description?: string;
  name?: string;
  symbol?: string;
  image?: string;
}

export interface RugCheckTopHolder {
  address: string;
  amount?: number;
  decimals?: number;
  pct: number;
  uiAmount?: number;
  uiAmountString?: string;
  owner?: string;
  insider?: boolean;
}

export interface RugCheckRisk {
  name: string;
  value?: string;
  description: string;
  score: number;
  level: string;
}

export interface RugCheckTokenReport {
  mint: string;
  tokenProgram?: string;
  /** Creator wallet address as a plain string (verified live). */
  creator: string;
  creatorBalance?: number;
  token?: {
    mintAuthority: string | null;
    freezeAuthority: string | null;
    supply: number;
    decimals: number;
    isInitialized: boolean;
  };
  mintAuthority?: string | null;
  freezeAuthority?: string | null;
  token_extensions?: unknown;
  tokenMeta: RugCheckTokenMeta | null;
  fileMeta: RugCheckFileMeta | null;
  topHolders: RugCheckTopHolder[];
  risks: RugCheckRisk[];
  score: number;
  score_normalised: number;
  markets?: Array<Record<string, unknown>>;
  totalHolders?: number;
  price?: number;
  rugged?: boolean;
  launchpad?: string | null;
  deployPlatform?: string | null;
  creatorTokens?: unknown;
}

// Legacy summary shape. NOTE: GET /v1/tokens/{mint} currently 404s live
// (verified 2026-12-08); kept for the unused client method only.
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
