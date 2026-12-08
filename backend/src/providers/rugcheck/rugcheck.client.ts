import { getEnv } from '../../config/env.js';
import { withRetry, isRetryableError } from '../../utils/retry.js';
import { ProviderError } from '../../utils/errors.js';
import {
  RugCheckTokenReport,
  RugCheckSummaryReport,
  ProviderResult,
  RugCheckTokenReportResult,
  RugCheckSummaryResult,
} from './rugcheck.types.js';

interface RugCheckClientConfig {
  baseUrl: string;
  apiKey?: string;
  timeoutMs: number;
  maxRetries: number;
}

export class RugCheckClient {
  private config: RugCheckClientConfig;

  constructor(config?: Partial<RugCheckClientConfig>) {
    const env = getEnv();
    this.config = {
      baseUrl: config?.baseUrl ?? env.RUGCHECK_API_BASE_URL ?? 'https://api.rugcheck.xyz',
      apiKey: config?.apiKey ?? env.RUGCHECK_API_KEY,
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
      headers['Authorization'] = `Bearer ${this.config.apiKey}`;
    }
    return headers;
  }

  private async request<T>(endpoint: string): Promise<T> {
    const url = `${this.config.baseUrl}${endpoint}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: this.getHeaders(),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        if (response.status === 404) {
          throw new ProviderError('rugcheck', 'Token not found', 'NOT_FOUND', 404);
        }
        if (response.status === 429) {
          throw new ProviderError('rugcheck', 'Rate limited', 'RATE_LIMITED', 429);
        }
        if (response.status >= 500) {
          throw new ProviderError('rugcheck', `Server error: ${response.status}`, 'SERVER_ERROR', 502);
        }
        throw new ProviderError('rugcheck', `HTTP ${response.status}`, 'HTTP_ERROR', response.status);
      }

      return await response.json() as T;
    } catch (error) {
      clearTimeout(timeoutId);
      if (error instanceof ProviderError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ProviderError('rugcheck', 'Request timeout', 'TIMEOUT', 408);
      }
      throw new ProviderError('rugcheck', `Network error: ${error instanceof Error ? error.message : 'Unknown'}`, 'NETWORK_ERROR', 502);
    }
  }

  private async requestWithRetry<T>(endpoint: string): Promise<T> {
    return withRetry(
      () => this.request<T>(endpoint),
      {
        maxAttempts: this.config.maxRetries,
        baseDelayMs: 1000,
        maxDelayMs: 10000,
        retryable: isRetryableError,
      }
    );
  }

  async getTokenReport(mintAddress: string): Promise<RugCheckTokenReportResult> {
    const startTime = Date.now();
    try {
      const data = await this.requestWithRetry<RugCheckTokenReport>(`/v1/tokens/${mintAddress}/report`);
      return {
        provider: 'rugcheck',
        status: 'success',
        observedAt: new Date().toISOString(),
        data,
        requestDurationMs: Date.now() - startTime,
      };
    } catch (error) {
      return this.handleError(error, startTime);
    }
  }

  async getTokenSummary(mintAddress: string): Promise<RugCheckSummaryResult> {
    const startTime = Date.now();
    try {
      const data = await this.requestWithRetry<RugCheckSummaryReport>(`/v1/tokens/${mintAddress}`);
      return {
        provider: 'rugcheck',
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
          provider: 'rugcheck',
          status: 'unavailable',
          observedAt: new Date().toISOString(),
          errorCode: error.providerCode,
          message: error.message,
          requestDurationMs: duration,
        };
      }
      return {
        provider: 'rugcheck',
        status: 'error',
        observedAt: new Date().toISOString(),
        errorCode: error.providerCode,
        message: error.message,
        requestDurationMs: duration,
      };
    }
    return {
      provider: 'rugcheck',
      status: 'error',
      observedAt: new Date().toISOString(),
      errorCode: 'UNKNOWN_ERROR',
      message: error instanceof Error ? error.message : 'Unknown error',
      requestDurationMs: duration,
    };
  }
}

export const rugcheckClient = new RugCheckClient();