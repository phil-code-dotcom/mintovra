import { getEnv } from '../../config/env.js';
import { withRetry, isRetryableError } from '../../utils/retry.js';
import { ProviderError } from '../../utils/errors.js';
import {
  HeliusTransaction,
  HeliusTokenAccount,
  HeliusTokenMetadataResponse,
  ProviderResult,
  HeliusTransactionsResult,
  HeliusTokenAccountsResult,
  HeliusTokenMetadataResult,
} from './helius.types.js';

interface HeliusClientConfig {
  baseUrl: string;
  apiKey?: string;
  timeoutMs: number;
  maxRetries: number;
}

export class HeliusClient {
  private config: HeliusClientConfig;

  constructor(config?: Partial<HeliusClientConfig>) {
    const env = getEnv();
    this.config = {
      baseUrl: config?.baseUrl ?? 'https://mainnet.helius-rpc.com',
      apiKey: config?.apiKey ?? env.HELIUS_API_KEY,
      timeoutMs: config?.timeoutMs ?? 15000,
      maxRetries: config?.maxRetries ?? 3,
    };
  }

  private getRpcUrl(): string {
    return `${this.config.baseUrl}/?api-key=${this.config.apiKey}`;
  }

  private async rpcRequest<T>(method: string, params: unknown[]): Promise<T> {
    if (!this.config.apiKey) {
      throw new ProviderError('helius', 'API key not configured', 'MISSING_API_KEY', 500);
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(this.getRpcUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method,
          params,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        if (response.status === 429) {
          throw new ProviderError('helius', 'Rate limited', 'RATE_LIMITED', 429);
        }
        throw new ProviderError('helius', `HTTP ${response.status}`, 'HTTP_ERROR', 502);
      }

      const data = await response.json() as { error?: { message: string }; result: T };

      if (data.error) {
        throw new ProviderError('helius', data.error.message, 'RPC_ERROR', 502);
      }

      return data.result;
    } catch (error) {
      clearTimeout(timeoutId);
      if (error instanceof ProviderError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ProviderError('helius', 'Request timeout', 'TIMEOUT', 408);
      }
      throw new ProviderError('helius', `Network error: ${error instanceof Error ? error.message : 'Unknown'}`, 'NETWORK_ERROR', 502);
    }
  }

  private async rpcRequestWithRetry<T>(method: string, params: unknown[]): Promise<T> {
    return withRetry(
      () => this.rpcRequest<T>(method, params),
      {
        maxAttempts: this.config.maxRetries,
        baseDelayMs: 1000,
        maxDelayMs: 10000,
        retryable: isRetryableError,
      }
    );
  }

  async getTokenAccounts(mintAddress: string): Promise<HeliusTokenAccountsResult> {
    const startTime = Date.now();
    try {
      const data = await this.rpcRequestWithRetry<HeliusTokenAccount[]>('getTokenAccountsByOwner', [
        mintAddress,
        { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' },
        { encoding: 'jsonParsed' },
      ]);
      return {
        provider: 'helius',
        status: 'success',
        observedAt: new Date().toISOString(),
        data,
        requestDurationMs: Date.now() - startTime,
      };
    } catch (error) {
      return this.handleError(error, startTime);
    }
  }

  async getTokenMetadata(mintAddress: string): Promise<HeliusTokenMetadataResult> {
    const startTime = Date.now();
    try {
      const data = await this.rpcRequestWithRetry<HeliusTokenMetadataResponse>('getAsset', [
        { id: mintAddress },
      ]) as HeliusTokenMetadataResponse;
      return {
        provider: 'helius',
        status: 'success',
        observedAt: new Date().toISOString(),
        data,
        requestDurationMs: Date.now() - startTime,
      };
    } catch (error) {
      return this.handleError(error, startTime);
    }
  }

  async getTransactionsForAddress(address: string, options?: { limit?: number; before?: string; until?: string }): Promise<HeliusTransactionsResult> {
    const startTime = Date.now();
    try {
      const params: Record<string, unknown> = { address };
      if (options?.limit) params.limit = options.limit;
      if (options?.before) params.before = options.before;
      if (options?.until) params.until = options.until;

      const data = await this.rpcRequestWithRetry<HeliusTransaction[]>('getTransactionsForAddress', [params]) as HeliusTransaction[];
      return {
        provider: 'helius',
        status: 'success',
        observedAt: new Date().toISOString(),
        data,
        requestDurationMs: Date.now() - startTime,
      };
    } catch (error) {
      return this.handleError(error, startTime);
    }
  }

  async getSignaturesForAddress(address: string, options?: { limit?: number; before?: string; until?: string }): Promise<HeliusTransactionsResult> {
    const startTime = Date.now();
    try {
      const params: Record<string, unknown> = { address };
      if (options?.limit) params.limit = options.limit;
      if (options?.before) params.before = options.before;
      if (options?.until) params.until = options.until;

      const data = await this.rpcRequestWithRetry<HeliusTransaction[]>('getSignaturesForAddress', [params]) as HeliusTransaction[];
      return {
        provider: 'helius',
        status: 'success',
        observedAt: new Date().toISOString(),
        data,
        requestDurationMs: Date.now() - startTime,
      };
    } catch (error) {
      return this.handleError(error, startTime);
    }
  }

  private handleError<T>(error: unknown, startTime: number): ProviderResult<T> {
    const duration = Date.now() - startTime;
    if (error instanceof ProviderError) {
      if (error.statusCode === 404) {
        return {
          provider: 'helius',
          status: 'unavailable',
          observedAt: new Date().toISOString(),
          errorCode: error.providerCode,
          message: error.message,
          requestDurationMs: duration,
        };
      }
      return {
        provider: 'helius',
        status: 'error',
        observedAt: new Date().toISOString(),
        errorCode: error.providerCode,
        message: error.message,
        requestDurationMs: duration,
      };
    }
    return {
      provider: 'helius',
      status: 'error',
      observedAt: new Date().toISOString(),
      errorCode: 'UNKNOWN_ERROR',
      message: error instanceof Error ? error.message : 'Unknown error',
      requestDurationMs: duration,
    };
  }
}

export const heliusClient = new HeliusClient();