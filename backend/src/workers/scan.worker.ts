import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { coingeckoClient } from '../providers/coingecko/coingecko.client.js';
import { heliusClient } from '../providers/helius/helius.client.js';
import { rugcheckClient } from '../providers/rugcheck/rugcheck.client.js';
import { normalizeToken, normalizePools, normalizeTrades, normalizeHolders, normalizeOHLCV, type NormalizedHolder } from '../normalizers/token.normalizer.js';
import type { RugCheckTokenReport } from '../providers/rugcheck/rugcheck.types.js';
import { aggregateMarketData, type TradeRecord } from '../normalizers/market.normalizer.js';
import { runAllAnalyzers, type AnalysisContext, type CreatorData } from '../analyzers/market.analyzer.js';
import { generateReport } from '../analyzers/risk-engine/rules.js';
import { getEnv } from '../config/env.js';
import { isAppError } from '../utils/errors.js';
import {
  DEPTH_PROVIDER_COUNTS,
  type InvestigationService,
} from '../services/investigation.service.js';
import type {
  JobDto, JobRepository, ObservationKind, ProviderRunInput, ScanDepthValue, ScanObservationInput,
} from '../repositories/repository.types.js';

interface WorkerLogger {
  info: (message: string) => void;
  warn: (message: string) => void;
  error: (message: string) => void;
}

export interface ScanWorkerDeps {
  investigation: InvestigationService;
  jobs: JobRepository;
  concurrency?: number;
  pollMs?: number;
  jobTimeoutMs?: number;
  logger?: WorkerLogger;
}

function backoffMs(attempt: number): number {
  return Math.min(1000 * Math.pow(2, Math.max(0, attempt - 1)), 30000);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Persistent scan worker (Stage 1). Jobs live in PostgreSQL and are claimed
 * atomically (SKIP LOCKED), so restarts resume queued work and two workers
 * never process the same job. Replaces the previous in-memory loop, which
 * was never started by the server and reprocessed jobs forever.
 */
export class ScanWorker {
  private readonly concurrency: number;
  private readonly pollMs: number;
  private readonly jobTimeoutMs: number;
  private readonly logger: WorkerLogger;

  constructor(private readonly deps: ScanWorkerDeps) {
    this.concurrency = deps.concurrency ?? 2;
    this.pollMs = deps.pollMs ?? 1000;
    this.jobTimeoutMs = deps.jobTimeoutMs ?? 600000;
    this.logger = deps.logger ?? console;
  }

  async processJob(job: JobDto): Promise<void> {
    const { scanId, mintAddress, depth } = job.payload;
    const investigation = this.deps.investigation;
    this.logger.info(`[Worker] Processing scan ${scanId} for mint ${mintAddress} (depth: ${depth}, attempt ${job.attempts})`);

    await investigation.updateInvestigationStatus(scanId, 'collecting', {
      progress: {
        stage: 'collecting',
        providersCompleted: 0,
        providersTotal: DEPTH_PROVIDER_COUNTS[depth],
      },
    });

    const includeTrades = depth !== 'quick';
    const includeHolders = depth !== 'quick';
    const includeOhlcv = depth === 'deep';

    // Wave 1: independent collections in parallel. Pools are fetched once
    // here and reused below (the previous worker re-fetched pools inside the
    // trades and OHLCV collectors).
    const wave1 = await Promise.allSettled([
      coingeckoClient.getTokenByAddress(mintAddress),
      coingeckoClient.getTokenPools(mintAddress),
      heliusClient.getTokenMetadata(mintAddress),
      rugcheckClient.getTokenReport(mintAddress),
      ...(includeHolders ? [coingeckoClient.getTopHolders(mintAddress, { limit: 100 })] : []),
    ]);
    const [tokenResult, poolsResult, heliusResult, rugcheckResult, holdersResult] = wave1;

    // Wave 2: trades/OHLCV need a pool address from wave 1.
    const poolsData = poolsResult.status === 'fulfilled' ? poolsResult.value : null;
    const primaryPool = poolsData?.status === 'success'
      ? normalizePools(poolsData).sort((a, b) => (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1))[0]
      : undefined;

    const tradesResult = includeTrades
      ? await Promise.allSettled([
          primaryPool
            ? coingeckoClient.getPoolTrades(primaryPool.poolAddress, { limit: 100 })
            : Promise.resolve({
                provider: 'coingecko' as const,
                status: 'unavailable' as const,
                observedAt: new Date().toISOString(),
                data: { data: [] },
                requestDurationMs: 0,
              }),
        ]).then((r) => r[0])
      : undefined;

    const ohlcvResult = includeOhlcv
      ? await Promise.allSettled([
          primaryPool
            ? coingeckoClient.getPoolOHLCV(primaryPool.poolAddress, '1h', { limit: 100 })
            : Promise.resolve({
                provider: 'coingecko' as const,
                status: 'unavailable' as const,
                observedAt: new Date().toISOString(),
                data: { data: { attributes: { ohlcv_list: [] } } },
                requestDurationMs: 0,
              }),
        ]).then((r) => r[0])
      : undefined;

    // Provider provenance: record every collection, success or failure.
    const runs: Array<{ provider: string; endpoint: string; result: PromiseSettledResult<unknown> }> = [
      { provider: 'coingecko', endpoint: 'getTokenByAddress', result: tokenResult },
      { provider: 'coingecko', endpoint: 'getTokenPools', result: poolsResult },
      { provider: 'helius', endpoint: 'getTokenMetadata', result: heliusResult },
      { provider: 'rugcheck', endpoint: 'getTokenReport', result: rugcheckResult },
      ...(holdersResult ? [{ provider: 'coingecko', endpoint: 'getTopHolders', result: holdersResult }] : []),
      ...(tradesResult ? [{ provider: 'coingecko', endpoint: 'getPoolTrades', result: tradesResult }] : []),
      // OHLCV is collected and recorded for provenance; analyzers do not yet
      // consume it (same as the pre-Stage-1 worker).
      ...(ohlcvResult ? [{ provider: 'coingecko', endpoint: 'getPoolOHLCV', result: ohlcvResult }] : []),
    ];
    let providersCompleted = 0;
    for (const run of runs) {
      const input = toProviderRunInput(scanId, run.provider, run.endpoint, run.result);
      if (input.status === 'success') providersCompleted++;
      await investigation.recordProviderRun(input).catch(() => undefined);
    }

    await investigation.updateInvestigationStatus(scanId, 'analyzing', {
      progress: {
        stage: 'analyzing',
        providersCompleted,
        providersTotal: runs.length,
      },
    });

    const built = buildAnalysisContext(
      mintAddress,
      tokenResult?.status === 'fulfilled' ? tokenResult.value : null,
      poolsResult.status === 'fulfilled' ? poolsResult.value : null,
      tradesResult?.status === 'fulfilled' ? tradesResult.value : null,
      holdersResult?.status === 'fulfilled' ? holdersResult.value : null,
      heliusResult.status === 'fulfilled' ? heliusResult.value : null,
      rugcheckResult.status === 'fulfilled' ? rugcheckResult.value : null,
      ohlcvResult?.status === 'fulfilled' ? ohlcvResult.value : null
    );
    const ctx = built.context;
    await investigation.persistObservations(built.observations.map((observation) => ({
      ...observation,
      scanId,
    })));

    const findings = runAllAnalyzers(ctx);
    const report = generateReport(scanId, mintAddress, ctx, findings);

    await investigation.updateInvestigationStatus(scanId, 'generating_report', {
      progress: {
        stage: 'generating_report',
        providersCompleted,
        providersTotal: runs.length,
      },
    });

    const normalizedToken = tokenResult.status === 'fulfilled'
      ? normalizeToken(tokenResult.value)
      : null;
    await investigation.persistReport(report, normalizedToken ? {
      name: normalizedToken.name ?? undefined,
      symbol: normalizedToken.symbol ?? undefined,
      decimals: normalizedToken.decimals ?? undefined,
      supply: normalizedToken.supply ?? undefined,
    } : undefined);

    const finalStatus = report.status === 'completed' ? 'completed' : 'partial';
    await investigation.updateInvestigationStatus(scanId, finalStatus);
    this.logger.info(`[Worker] Scan ${scanId} finished: ${finalStatus}, ${findings.length} findings`);

    // Outbox notification: isolated so Telegram setup can never fail a
    // completed investigation.
    try {
      await investigation.queueScanCompletedNotification(scanId);
    } catch (error) {
      this.logger.warn(`[Worker] Completion notification queuing failed for ${scanId}: ${msg(error)}`);
    }
  }

  async runLoop(signal: AbortSignal): Promise<void> {
    const workerId = `worker_${hostname()}_${process.pid}_${randomUUID().slice(0, 8)}`;
    const inFlight = new Map<string, Promise<void>>();
    this.logger.info(`[Worker] ${workerId} started (concurrency=${this.concurrency})`);

    while (!signal.aborted) {
      try {
        await this.deps.jobs.requeueStale(new Date(Date.now() - this.jobTimeoutMs));

        while (inFlight.size < this.concurrency && !signal.aborted) {
          const job = await this.deps.jobs.claimNext(workerId);
          if (!job) break;
          const task = this.runClaimedJob(job).finally(() => inFlight.delete(job.id));
          inFlight.set(job.id, task);
        }
      } catch (error) {
        this.logger.error(`[Worker] Loop error: ${msg(error)}`);
      }

      if (inFlight.size > 0) {
        await Promise.race([...inFlight.values(), sleep(this.pollMs)]);
      } else {
        await sleep(this.pollMs);
      }
    }

    this.logger.info('[Worker] Shutdown requested, draining in-flight jobs...');
    await Promise.allSettled(inFlight.values());
  }

  private async runClaimedJob(job: JobDto): Promise<void> {
    try {
      await this.processJob(job);
      await this.deps.jobs.complete(job.id);
    } catch (error) {
      if (isAppError(error) && error.code === 'INVALID_TRANSITION') {
        // Scan already reached a terminal state (e.g. duplicate delivery);
        // the job's work is effectively done.
        this.logger.warn(`[Worker] Job ${job.id}: scan already terminal, completing job`);
        await this.deps.jobs.complete(job.id).catch(() => undefined);
        return;
      }
      const message = msg(error);
      const outcome = await this.deps.jobs.fail(job.id, message, backoffMs(job.attempts));
      this.logger.error(`[Worker] Job ${job.id} failed (attempt ${job.attempts}/${job.maxAttempts}): ${message} -> ${outcome}`);
      if (outcome === 'failed') {
        await this.deps.investigation
          .updateInvestigationStatus(job.scanId, 'failed', {
            error: { code: 'WORKER_ERROR', message },
          })
          .catch(() => undefined);
      }
    }
  }
}

type ProviderResultLike = {
  status: 'success' | 'unavailable' | 'error';
  errorCode?: string;
  message?: string;
  requestDurationMs?: number;
};

function toProviderRunInput(
  scanId: string,
  provider: string,
  endpoint: string,
  result: PromiseSettledResult<unknown>
): ProviderRunInput {
  if (result.status === 'rejected') {
    return {
      scanId, provider, endpoint, status: 'error',
      errorCode: 'UNHANDLED', message: msg(result.reason).slice(0, 500),
    };
  }
  const value = result.value as ProviderResultLike | undefined;
  return {
    scanId,
    provider,
    endpoint,
    status: value?.status ?? 'error',
    errorCode: value?.errorCode,
    message: value?.message,
    durationMs: value?.requestDurationMs,
  };
}

function msg(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error';
}

/**
 * RugCheck's current API returns `creator` as a plain address string
 * (verified live). Accept the legacy object form defensively without
 * inventing launch history the API does not provide.
 */
export function toCreatorData(
  rugcheckData: Awaited<ReturnType<typeof rugcheckClient.getTokenReport>> | null
): CreatorData | undefined {
  if (rugcheckData?.status !== 'success' || !rugcheckData.data) return undefined;
  const creator: unknown = rugcheckData.data.creator;
  const creatorAddress =
    typeof creator === 'string' && creator
      ? creator
      : ((creator as { address?: string } | null)?.address ?? null);
  if (!creatorAddress) return undefined;
  return {
    creatorAddress,
    launchSignature: null,
    launchTime: null,
    previousLaunches: [],
    source: 'rugcheck',
    observedAt: rugcheckData.observedAt,
  };
}

/**
 * Maps RugCheck topHolders to NormalizedHolder[] for holder analysis.
 * `isContract` is unknown from this source and left false (no claim made).
 */
export function toRugCheckHolders(
  report: RugCheckTokenReport | null | undefined
): NormalizedHolder[] {
  if (!report?.topHolders?.length) return [];
  return report.topHolders.map((h, i) => ({
    wallet: h.address,
    tokenAccount: null,
    ownerAddress: h.owner ?? null,
    amount: h.uiAmountString ?? String(h.amount ?? ''),
    percentage: h.pct,
    rank: i + 1,
    isContract: null,
    accountClassification: 'unknown',
    source: 'rugcheck',
  }));
}

type BuiltAnalysisContext = {
  context: AnalysisContext;
  observations: Omit<ScanObservationInput, 'scanId'>[];
};

function makeObservation(
  kind: ObservationKind,
  provider: string,
  observedAt: string,
  data: unknown
): Omit<ScanObservationInput, 'scanId'> {
  return {
    kind,
    provider,
    observedAt: new Date(observedAt),
    data: JSON.parse(JSON.stringify(data)) as ScanObservationInput['data'],
  };
}

function buildAnalysisContext(
  mintAddress: string,
  tokenData: Awaited<ReturnType<typeof coingeckoClient.getTokenByAddress>> | null,
  poolsData: Awaited<ReturnType<typeof coingeckoClient.getTokenPools>> | null,
  tradesData: Awaited<ReturnType<typeof coingeckoClient.getPoolTrades>> | null,
  holdersData: Awaited<ReturnType<typeof coingeckoClient.getTopHolders>> | null,
  heliusData: Awaited<ReturnType<typeof heliusClient.getTokenMetadata>> | null,
  rugcheckData: Awaited<ReturnType<typeof rugcheckClient.getTokenReport>> | null,
  ohlcvData: Awaited<ReturnType<typeof coingeckoClient.getPoolOHLCV>> | null
): BuiltAnalysisContext {
  const normalizedToken = tokenData ? normalizeToken(tokenData) : null;
  const normalizedPools = poolsData ? normalizePools(poolsData) : [];
  const primaryPoolAddress = normalizedPools
    .sort((a, b) => (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1))[0]?.poolAddress ?? '';
  const normalizedTrades = tradesData ? normalizeTrades(tradesData, primaryPoolAddress) : [];
  const coinGeckoHolders = holdersData ? normalizeHolders(holdersData)?.holders ?? [] : [];
  // CoinGecko holders is Analyst-plan-gated (401 on Demo, verified live);
  // fall back to RugCheck topHolders so holder evidence still reaches analysis.
  const normalizedHolders = coinGeckoHolders.length > 0
    ? coinGeckoHolders
    : toRugCheckHolders(rugcheckData?.status === 'success' ? rugcheckData.data : null);

  const observations: BuiltAnalysisContext['observations'] = [];
  const marketObservedAt = [tokenData?.observedAt, poolsData?.observedAt]
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1) ?? new Date().toISOString();
  const marketSnapshot = normalizedToken || normalizedPools.length > 0
    ? aggregateMarketData(mintAddress, normalizedToken, normalizedPools, marketObservedAt)
    : null;
  if (marketSnapshot) {
    observations.push(makeObservation('market', 'coingecko', marketObservedAt, {
      ...marketSnapshot,
      token: normalizedToken,
    }));
  }
  if (poolsData?.status === 'success') {
    observations.push(makeObservation('pools', 'coingecko', poolsData.observedAt, normalizedPools));
  }
  if (tradesData?.status === 'success') {
    observations.push(makeObservation('trades', 'coingecko', tradesData.observedAt, normalizedTrades));
  }
  if (ohlcvData?.status === 'success') {
    observations.push(makeObservation('ohlcv', 'coingecko', ohlcvData.observedAt, normalizeOHLCV(ohlcvData)));
  }
  if (holdersData?.status === 'success' || normalizedHolders.length > 0) {
    observations.push(makeObservation(
      'holders',
      normalizedHolders[0]?.source ?? 'coingecko',
      holdersData?.observedAt ?? rugcheckData?.observedAt ?? new Date().toISOString(),
      normalizedHolders
    ));
  }

  const tradeRecords: TradeRecord[] = normalizedTrades.map((t) => ({
    signature: t.signature,
    mint: t.mint,
    trader: t.trader,
    side: t.side,
    amount: t.amount,
    amountUsd: t.amountUsd,
    priceUsd: t.priceUsd,
    blockTime: t.blockTime,
    poolAddress: t.poolAddress,
    source: t.source,
  }));

  const tokenControls = heliusData?.status === 'success' && heliusData.data ? {
    mintAuthority: heliusData.data.mint_authority,
    freezeAuthority: heliusData.data.freeze_authority,
    isMintable: !!heliusData.data.mint_authority,
    isFreezable: !!heliusData.data.freeze_authority,
    source: 'helius',
    observedAt: heliusData.observedAt,
  } : undefined;
  if (tokenControls) {
    observations.push(makeObservation('token_controls', 'helius', tokenControls.observedAt, tokenControls));
  }

  const creatorData = toCreatorData(rugcheckData);
  if (creatorData) {
    observations.push(makeObservation('creator', 'rugcheck', creatorData.observedAt, creatorData));
  }

  return {
    context: {
      mint: mintAddress,
      marketSnapshot: marketSnapshot ?? undefined,
      trades: tradeRecords.length > 0 ? tradeRecords : undefined,
      holders: normalizedHolders.length > 0 ? normalizedHolders : undefined,
      tokenControls,
      creatorData,
      walletRelationships: undefined,
    },
    observations,
  };
}

export type { ScanDepthValue };

// Standalone entry: `npm run worker` — runs the loop in its own process.
const isMain = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const { buildAppContext } = await import('../composition.js');
  const env = getEnv();
  if (!env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required to run the scan worker');
  }
  const ctx = buildAppContext();
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  const worker = new ScanWorker(ctx.workerDeps);
  await worker.runLoop(controller.signal);
  await ctx.close();
}
