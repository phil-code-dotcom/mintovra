import { getEnv } from '../../config/env.js';
import { withRetry, isRetryableError } from '../../utils/retry.js';
import { ProviderError } from '../../utils/errors.js';
import {
  CoinGeckoTokenResponse,
  CoinGeckoPoolsResponse,
  CoinGeckoTradesResponse,
  CoinGeckoOHLCVResponse,
  CoinGeckoTopHoldersResponse,
  ProviderResult,
  CoinGeckoTokenResult,
  CoinGeckoPoolsResult,
  CoinGeckoTradesResult,
  CoinGeckoOHLCVResult,
  CoinGeckoHoldersResult,
} from './coingecko.types.js';

interface CoinGeckoClientConfig {
  baseUrl: string;
  apiKey?: string;
  timeoutMs: number;
  maxRetries: number;
}

const TIMEFRAME_MAP: Record<string, string> = {
  '1m': 'minute', '5m': 'minute', '15m': 'minute', '30m': 'minute',
  '1h': 'hour', '4h': 'hour', '12h': 'hour',
  '1d': 'day',
};

export class CoinGeckoClient {
  private config: CoinGeckoClientConfig;

  constructor(config?: Partial<CoinGeckoClientConfig>) {
    const env = getEnv();
    this.config = {
      baseUrl: config?.baseUrl ?? env.COINGECKO_API_BASE_URL ?? 'https://pro-api.coingecko.com',
      apiKey: config?.apiKey ?? env.COINGECKO_API_KEY,
      timeoutMs: config?.timeoutMs ?? 10000,
      maxRetries: config?.maxRetries ?? 3,
    };
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
    };
    if (this.config.apiKey) {
      // Header must match the host tier, verified live 2026-12-08:
      // public host + pro header → error 10010; pro host + demo key → 10011.
      const isProHost = this.config.baseUrl.includes('pro-api.coingecko.com');
      headers[isProHost ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = this.config.apiKey;
    }
    return headers;
  }

  private async request<T>(endpoint: string, params?: Record<string, string>): Promise<T> {
    const url = new URL(`${this.config.baseUrl}${endpoint}`);
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        url.searchParams.append(key, value);
      });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: this.getHeaders(),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        if (response.status === 404) {
          throw new ProviderError('coingecko', 'Resource not found', 'NOT_FOUND', 404);
        }
        if (response.status === 401) {
          throw new ProviderError('coingecko', 'Authentication failed', 'UNAUTHORIZED', 401);
        }
        if (response.status === 429) {
          throw new ProviderError('coingecko', 'Rate limited', 'RATE_LIMITED', 429);
        }
        if (response.status >= 500) {
          throw new ProviderError('coingecko', `Server error: ${response.status}`, 'SERVER_ERROR', 502);
        }
        throw new ProviderError('coingecko', `HTTP ${response.status}`, 'HTTP_ERROR', response.status);
      }

      return await response.json() as T;
    } catch (error) {
      clearTimeout(timeoutId);
      if (error instanceof ProviderError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ProviderError('coingecko', 'Request timeout', 'TIMEOUT', 408);
      }
      throw new ProviderError('coingecko', `Network error: ${error instanceof Error ? error.message : 'Unknown'}`, 'NETWORK_ERROR', 502);
    }
  }

  private async requestWithRetry<T>(endpoint: string, params?: Record<string, string>): Promise<T> {
    return withRetry(
      () => this.request<T>(endpoint, params),
      {
        maxAttempts: this.config.maxRetries,
        baseDelayMs: 1000,
        maxDelayMs: 10000,
        retryable: isRetryableError,
        onRetry: (error, attempt) => {
          console.warn(`CoinGecko request retry ${attempt}/${this.config.maxRetries}:`, error);
        },
      }
    );
  }

  async getTokenByAddress(mintAddress: string): Promise<CoinGeckoTokenResult> {
    const startTime = Date.now();
    try {
      const data = await this.requestWithRetry<CoinGeckoTokenResponse>(
        `/api/v3/onchain/networks/solana/tokens/${mintAddress}`
      );
      return {
        provider: 'coingecko',
        status: 'success',
        observedAt: new Date().toISOString(),
        data,
        requestDurationMs: Date.now() - startTime,
      };
    } catch (error) {
      return this.handleError(error, startTime);
    }
  }

  async getTokenPools(mintAddress: string): Promise<CoinGeckoPoolsResult> {
    const startTime = Date.now();
    try {
      const data = await this.requestWithRetry<CoinGeckoPoolsResponse>(
        `/api/v3/onchain/networks/solana/tokens/${mintAddress}/pools`
      );
      return {
        provider: 'coingecko',
        status: 'success',
        observedAt: new Date().toISOString(),
        data,
        requestDurationMs: Date.now() - startTime,
      };
    } catch (error) {
      return this.handleError(error, startTime);
    }
  }

  async getPoolTrades(poolAddress: string, options?: { limit?: number; page?: number }): Promise<CoinGeckoTradesResult> {
    const startTime = Date.now();
    try {
      const params: Record<string, string> = {};
      if (options?.limit) params.limit = String(options.limit);
      if (options?.page) params.page = String(options.page);

      const data = await this.requestWithRetry<CoinGeckoTradesResponse>(
        `/api/v3/onchain/networks/solana/pools/${poolAddress}/trades`,
        params
      );
      return {
        provider: 'coingecko',
        status: 'success',
        observedAt: new Date().toISOString(),
        data,
        requestDurationMs: Date.now() - startTime,
      };
    } catch (error) {
      return this.handleError(error, startTime);
    }
  }

  async getPoolOHLCV(poolAddress: string, timeframe: '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '12h' | '1d' = '1h', options?: { limit?: number }): Promise<CoinGeckoOHLCVResult> {
    const startTime = Date.now();
    try {
      const params: Record<string, string> = {};
      if (options?.limit) params.limit = String(options.limit);

      // Live API accepts second/minute/hour/day (verified: "1h" → HTTP 400).
      const apiTimeframe = TIMEFRAME_MAP[timeframe] ?? 'hour';
      const data = await this.requestWithRetry<CoinGeckoOHLCVResponse>(
        `/api/v3/onchain/networks/solana/pools/${poolAddress}/ohlcv/${apiTimeframe}`,
        params
      );
      return {
        provider: 'coingecko',
        status: 'success',
        observedAt: new Date().toISOString(),
        data,
        requestDurationMs: Date.now() - startTime,
      };
    } catch (error) {
      return this.handleError(error, startTime);
    }
  }

  async getTopHolders(mintAddress: string, options?: { limit?: number; page?: number }): Promise<CoinGeckoHoldersResult> {
    const startTime = Date.now();
    try {
      const params: Record<string, string> = {};
      if (options?.limit) params.limit = String(options.limit);
      if (options?.page) params.page = String(options.page);

      const data = await this.requestWithRetry<CoinGeckoTopHoldersResponse>(
        `/api/v3/onchain/networks/solana/tokens/${mintAddress}/holders`,
        params
      );
      return {
        provider: 'coingecko',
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
          provider: 'coingecko',
          status: 'unavailable',
          observedAt: new Date().toISOString(),
          errorCode: error.providerCode,
          message: error.message,
          requestDurationMs: duration,
        };
      }
      return {
        provider: 'coingecko',
        status: 'error',
        observedAt: new Date().toISOString(),
        errorCode: error.providerCode,
        message: error.message,
        requestDurationMs: duration,
      };
    }
    return {
      provider: 'coingecko',
      status: 'error',
      observedAt: new Date().toISOString(),
      errorCode: 'UNKNOWN_ERROR',
      message: error instanceof Error ? error.message : 'Unknown error',
      requestDurationMs: duration,
    };
  }
}

export const coingeckoClient = new CoinGeckoClient();
