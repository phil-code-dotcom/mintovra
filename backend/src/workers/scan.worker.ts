import { getDb, getQueue, MockDb, MockQueue } from '../plugins/shared-store.js';
import { coingeckoClient } from '../providers/coingecko/coingecko.client.js';
import { heliusClient } from '../providers/helius/helius.client.js';
import { rugcheckClient } from '../providers/rugcheck/rugcheck.client.js';
import { normalizeToken, normalizePools, normalizeTrades, normalizeOHLCV, normalizeHolders } from '../normalizers/token.normalizer.js';
import { aggregateMarketData, TradeRecord } from '../normalizers/market.normalizer.js';
import { runAllAnalyzers, AnalysisContext, Finding } from '../analyzers/market.analyzer.js';
import { generateReport } from '../analyzers/risk-engine/rules.js';
import { ScanRecord } from '../services/scan.service.js';
import type { ScanStatus } from '../services/scan.service.js';

interface ScanJobData {
  scanId: string;
  mintAddress: string;
  depth: 'quick' | 'standard' | 'deep';
}

export class ScanWorker {
  private db: MockDb;
  private queue: MockQueue;

  constructor() {
    this.db = getDb({} as any);
    this.queue = getQueue({} as any);
  }

  async processScan(jobData: ScanJobData): Promise<void> {
    const { scanId, mintAddress, depth } = jobData;

    console.log(`[Worker] Processing scan ${scanId} for mint ${mintAddress} (depth: ${depth})`);

    try {
      await this.updateScanStatus(scanId, 'collecting');

      const [
        tokenResult,
        poolsResult,
        tradesResult,
        ohlcvResult,
        holdersResult,
        heliusMetadataResult,
        rugcheckReportResult,
      ] = await Promise.allSettled([
        this.collectCoinGeckoToken(mintAddress),
        this.collectCoinGeckoPools(mintAddress),
        this.collectCoinGeckoTrades(mintAddress),
        this.collectCoinGeckoOHLCV(mintAddress),
        this.collectCoinGeckoHolders(mintAddress),
        this.collectHeliusMetadata(mintAddress),
        this.collectRugCheckReport(mintAddress),
      ]);

      await this.updateScanStatus(scanId, 'analyzing');

      const ctx = this.buildAnalysisContext(
        mintAddress,
        tokenResult,
        poolsResult,
        tradesResult,
        ohlcvResult,
        holdersResult,
        heliusMetadataResult,
        rugcheckReportResult
      );

      const findings = runAllAnalyzers(ctx);
      const report = generateReport(scanId, mintAddress, ctx, findings);

      await this.updateScanStatus(scanId, 'generating_report');
      await this.persistReport(scanId, report);

      const finalStatus: ScanStatus = report.status === 'completed' ? 'completed' : 'partial';
      await this.updateScanStatus(scanId, finalStatus);

      console.log(`[Worker] Scan ${scanId} completed with status ${finalStatus}, ${findings.length} findings`);

    } catch (error) {
      console.error(`[Worker] Scan ${scanId} failed:`, error);
      await this.updateScanStatus(scanId, 'failed', {
        error: {
          code: 'WORKER_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error',
        },
      });
    }
  }

  private async collectCoinGeckoToken(mintAddress: string) {
    return coingeckoClient.getTokenByAddress(mintAddress);
  }

  private async collectCoinGeckoPools(mintAddress: string) {
    return coingeckoClient.getTokenPools(mintAddress);
  }

  private async collectCoinGeckoTrades(mintAddress: string) {
    const poolsResult = await coingeckoClient.getTokenPools(mintAddress);
    if (poolsResult.status !== 'success' || !poolsResult.data || poolsResult.data.length === 0) {
      return { provider: 'coingecko', status: 'unavailable', observedAt: new Date().toISOString(), data: [], requestDurationMs: 0 } as any;
    }

    const primaryPool = poolsResult.data[0];
    return coingeckoClient.getPoolTrades(primaryPool.address, { limit: 100 });
  }

  private async collectCoinGeckoOHLCV(mintAddress: string) {
    const poolsResult = await coingeckoClient.getTokenPools(mintAddress);
    if (poolsResult.status !== 'success' || !poolsResult.data || poolsResult.data.length === 0) {
      return { provider: 'coingecko', status: 'unavailable', observedAt: new Date().toISOString(), data: [], requestDurationMs: 0 } as any;
    }

    const primaryPool = poolsResult.data[0];
    return coingeckoClient.getPoolOHLCV(primaryPool.address, '1h', { limit: 100 });
  }

  private async collectCoinGeckoHolders(mintAddress: string) {
    return coingeckoClient.getTopHolders(mintAddress, { limit: 100 });
  }

  private async collectHeliusMetadata(mintAddress: string) {
    return heliusClient.getTokenMetadata(mintAddress);
  }

  private async collectRugCheckReport(mintAddress: string) {
    return rugcheckClient.getTokenReport(mintAddress);
  }

  private buildAnalysisContext(
    mintAddress: string,
    tokenResult: PromiseSettledResult<any>,
    poolsResult: PromiseSettledResult<any>,
    tradesResult: PromiseSettledResult<any>,
    ohlcvResult: PromiseSettledResult<any>,
    holdersResult: PromiseSettledResult<any>,
    heliusMetadataResult: PromiseSettledResult<any>,
    rugcheckReportResult: PromiseSettledResult<any>
  ): AnalysisContext {
    const tokenData = tokenResult.status === 'fulfilled' ? tokenResult.value : null;
    const poolsData = poolsResult.status === 'fulfilled' ? poolsResult.value : null;
    const tradesData = tradesResult.status === 'fulfilled' ? tradesResult.value : null;
    const holdersData = holdersResult.status === 'fulfilled' ? holdersResult.value : null;
    const heliusData = heliusMetadataResult.status === 'fulfilled' ? heliusMetadataResult.value : null;
    const rugcheckData = rugcheckReportResult.status === 'fulfilled' ? rugcheckReportResult.value : null;

    const normalizedToken = tokenData ? normalizeToken(tokenData) : null;
    const normalizedPools = poolsData ? normalizePools(poolsData) : [];
    const normalizedTrades = tradesData ? normalizeTrades(tradesData) : [];
    const normalizedHolders = holdersData ? normalizeHolders(holdersData)?.holders ?? [] : [];

    const marketSnapshot = normalizedToken && normalizedPools.length > 0
      ? aggregateMarketData(normalizedToken, normalizedPools, normalizedTrades)
      : null;

    const tradeRecords: TradeRecord[] = normalizedTrades.map(t => ({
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

    const creatorData = rugcheckData?.status === 'success' && rugcheckData.data ? {
      creatorAddress: rugcheckData.data.creator.address || null,
      launchSignature: null,
      launchTime: null,
      previousLaunches: [],
      source: 'rugcheck',
      observedAt: rugcheckData.observedAt,
    } : undefined;

    return {
      mint: mintAddress,
      marketSnapshot: marketSnapshot ?? undefined,
      trades: tradeRecords.length > 0 ? tradeRecords : undefined,
      holders: normalizedHolders.length > 0 ? normalizedHolders : undefined,
      tokenControls,
      creatorData,
      walletRelationships: undefined,
    };
  }

  private async updateScanStatus(
    scanId: string,
    status: ScanStatus,
    updates: Partial<ScanRecord> = {}
  ): Promise<void> {
    await this.db.scan.update({
      where: { scanId },
      data: { status, ...updates },
    });
  }

  private async persistReport(scanId: string, report: any): Promise<void> {
    await this.db.report.create({
      data: { scanId, ...report },
    });

    if (report.findings && report.findings.length > 0) {
      await this.db.finding.createMany({
        data: report.findings.map((f: Finding) => ({
          scanId,
          code: f.code,
          category: f.category,
          severity: f.severity,
          confidence: f.confidence,
          title: f.title,
          description: f.description,
          evidence: f.evidence,
          limitations: f.limitations,
          observedAt: f.observedAt,
          sourceRefs: f.sourceRefs,
        })),
      });
    }
  }
}

export async function runScanWorker(): Promise<void> {
  const worker = new ScanWorker();
  const queue = getQueue({} as any);

  console.log('[Worker] Starting scan worker...');

  while (true) {
    try {
      const jobs = await queue.getJobs(['waiting', 'active']);
      const scanJobs = jobs.filter(j => j.name === 'process-scan');

      for (const job of scanJobs) {
        const data = job.data as ScanJobData;
        await worker.processScan(data);
      }

      await new Promise(resolve => setTimeout(resolve, 5000));
    } catch (error) {
      console.error('[Worker] Error in worker loop:', error);
      await new Promise(resolve => setTimeout(resolve, 10000));
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runScanWorker().catch(console.error);
}