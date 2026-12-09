export interface HeliusTokenAccount {
  mint: string;
  owner: string;
  amount: string;
  delegated_amount: string;
  is_frozen: boolean;
  is_native: boolean;
  rent_epoch: number;
  space: number;
  state: 'initialized' | 'uninitialized' | 'frozen';
  token_program: string;
}

export interface HeliusTransaction {
  signature: string;
  slot: number;
  timestamp: number;
  fee: number;
  status: 'Success' | 'Failed';
  type: string;
  source: string;
  account_data: Array<{
    account: string;
    native_balance_change: number;
    token_balance_changes: Array<{
      user_account: string;
      token_account: string;
      raw_token_amount: {
        token_amount: string;
        decimals: number;
      };
      mint: string;
    }>;
  }>;
  instructions: Array<{
    program_id: string;
    accounts: string[];
    data: string;
  }>;
  events?: {
    nft?: {
      mint: string;
      token_standard: string;
      seller: string;
      buyer: string;
      price: number;
      marketplace: string;
    };
    swap?: {
      token_inputs: Array<{ mint: string; amount: number }>;
      token_outputs: Array<{ mint: string; amount: number }>;
      token_swapped_amount: number;
      token_swapped_mint: string;
      fee_amount: number;
      fee_mint: string;
    };
    compressed?: any;
  };
}

export interface HeliusWebhookTransaction {
  signature: string;
  slot: number;
  timestamp: number;
  fee: number;
  status: 'Success' | 'Failed';
  type: string;
  source: string;
  account_data: Array<{
    account: string;
    native_balance_change: number;
    token_balance_changes: Array<{
      user_account: string;
      token_account: string;
      raw_token_amount: {
        token_amount: string;
        decimals: number;
      };
      mint: string;
    }>;
  }>;
  instructions: Array<{
    program_id: string;
    accounts: string[];
    data: string;
  }>;
}

export interface HeliusAccountTokensResponse {
  tokens: Array<{
    mint: string;
    amount: string;
    decimals: number;
    owner: string;
  }>;
}

export interface HeliusTokenMetadataResponse {
  mint: string;
  /** Null when DAS metadata lookup fails — never invented. */
  name: string | null;
  symbol: string | null;
  decimals: number;
  supply: string;
  is_initialized: boolean;
  freeze_authority: string | null;
  mint_authority: string | null;
  token_program: string;
}

export interface ProviderResult<T> {
  provider: 'helius';
  status: 'success' | 'unavailable' | 'error';
  observedAt: string;
  data?: T;
  errorCode?: string;
  message?: string;
  requestDurationMs: number;
}

export type HeliusTransactionsResult = ProviderResult<HeliusTransaction[]>;
export type HeliusTokenAccountsResult = ProviderResult<HeliusTokenAccount[]>;
export type HeliusTokenMetadataResult = ProviderResult<HeliusTokenMetadataResponse>;