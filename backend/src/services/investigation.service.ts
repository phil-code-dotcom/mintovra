import { createHash } from 'node:crypto';
import { validateMintAddress } from '../utils/solana.js';
import { AppError, NotFoundError, ValidationError } from '../utils/errors.js';
import { getEnv } from '../config/env.js';
import type { ScanListResponse, ScanResponse } from '../schemas/scan.schema.js';
import type { ScanReport } from '../analyzers/risk-engine/rules.js';
import {
  GeminiExplanationService,
  aiInvestigationContentSchema,
  reportForExplanationSchema,
  type AiInvestigationContent,
  type ReportEvidenceFact,
  type ReportExplanation,
} from './ai-explanation.service.js';
import { toAiEvidenceFacts, toAiReportResponse } from './ai-report.utils.js';
import type {
  AiReportDto, JobRepository, NotificationRepository, ProviderRunInput,
  ReportRepository, ScanDto, ScanObservationDto, ScanObservationInput,
  ScanRepository, TokenDto, TokenRepository, UserRepository,
  ScanDepthValue, ScanStatusValue,
} from '../repositories/repository.types.js';

export type { ScanStatusValue };

export interface Requester {
  /** Internal user id (web account or Telegram-linked user), if authenticated. */
  userId?: string;
}

export interface CreateInvestigationInput {
  mintAddress: string;
  depth?: ScanDepthValue;
  priority?: boolean;
}

export type ReportResult =
  | ScanReport
  | { pending: true; scanId: string; status: string; message: string };

export interface AiReportResponse {
  scanId: string;
  status: 'generating' | 'ready' | 'failed';
  version?: number;
  model?: string;
  promptVersion?: string;
  generatedAt?: string;
  content?: AiInvestigationContent;
  errorCode?: string;
}

export interface AnalyticsResponse {
  scanId: string;
  mintAddress: string;
  observations: Array<{
    id: string;
    kind: string;
    provider: string;
    observedAt: string;
    data: unknown;
  }>;
  sources: Array<{
    provider: string;
    endpoint?: string;
    status: 'success' | 'error' | 'unavailable';
    errorCode?: string;
    durationMs?: number;
  }>;
}

const TERMINAL_STATUSES: ScanStatusValue[] = ['completed', 'partial', 'failed'];
const IN_PROGRESS_STATUSES: ScanStatusValue[] = [
  'queued', 'collecting', 'analyzing', 'generating_report',
];

/** Provider collection calls per depth (worker budget; see TIME_SPACE_COMPLEXITY.md). */
export const DEPTH_PROVIDER_COUNTS: Record<ScanDepthValue, number> = {
  quick: 4,
  standard: 6,
  deep: 7,
};

export function toScanResponse(scan: ScanDto): ScanResponse {
  return {
    scanId: scan.scanId,
    status: scan.status,
    mintAddress: scan.mintAddress,
    depth: scan.depth,
    createdAt: scan.createdAt.toISOString(),
    updatedAt: scan.updatedAt.toISOString(),
    completedAt: scan.completedAt?.toISOString(),
    progress: scan.progress,
    error: scan.error,
  };
}

export interface InvestigationServiceDeps {
  scans: ScanRepository;
  tokens: TokenRepository;
  reports: ReportRepository;
  users: UserRepository;
  notifications: NotificationRepository;
  jobs?: JobRepository;
  gemini?: GeminiExplanationService;
}

/**
 * Shared application service (Stage 1, spec §5). The web API, the background
 * worker, and the Telegram bot all call this service; no business logic lives
 * in Fastify route handlers or Telegram command handlers.
 */
export class InvestigationService {
  constructor(private readonly deps: InvestigationServiceDeps) {}

  async createInvestigation(
    input: CreateInvestigationInput,
    requester?: Requester
  ): Promise<ScanDto> {
    validateMintAddress(input.mintAddress);
    const depth = input.depth ?? 'standard';
    const priority = input.priority ?? false;
    const ownerUserId = requester?.userId ?? null;

    const scanId = `scan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    return this.deps.scans.createWithJob(
      {
        scanId,
        mintAddress: input.mintAddress,
        depth,
        priority,
        visibility: ownerUserId ? 'private' : 'public',
        ownerUserId,
        progress: {
          stage: 'queued',
          providersCompleted: 0,
          providersTotal: DEPTH_PROVIDER_COUNTS[depth],
        },
      },
      { priority: priority ? 10 : 0, maxAttempts: 3 }
    );
  }

  async getInvestigation(scanId: string, requester?: Requester): Promise<ScanDto> {
    const scan = await this.deps.scans.findByScanId(scanId);
    if (!scan) throw new NotFoundError('Scan', scanId);
    this.assertVisible(scan, requester?.userId, scanId);
    return scan;
  }

  /**
   * System-internal read without ownership checks. ONLY for trusted backend
   * jobs (e.g. the notification dispatcher enriching a completion message).
   * Never call this from a route or bot handler.
   */
  async getInvestigationForSystem(scanId: string): Promise<ScanDto> {
    const scan = await this.deps.scans.findByScanId(scanId);
    if (!scan) throw new NotFoundError('Scan', scanId);
    return scan;
  }

  async listInvestigations(
    query: { page?: number; limit?: number; status?: string; mintAddress?: string },
    requester?: Requester
  ): Promise<ScanListResponse> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const { items, total } = await this.deps.scans.findMany({
      status: query.status,
      mintAddress: query.mintAddress,
      accessUserId: requester?.userId,
      skip: (page - 1) * limit,
      take: limit,
    });
    return {
      scans: items.map(toScanResponse),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getInvestigationReport(scanId: string, requester?: Requester): Promise<ReportResult> {
    const scan = await this.getInvestigation(scanId, requester);

    if (IN_PROGRESS_STATUSES.includes(scan.status)) {
      return { pending: true, scanId, status: scan.status, message: 'Report not yet ready' };
    }
    if (scan.status === 'failed') {
      throw new AppError('REPORT_NOT_AVAILABLE', 'Scan failed, no report available', 404);
    }

    const report = await this.deps.reports.findByScanId(scanId);
    if (!report) {
      throw new AppError('REPORT_NOT_FOUND', 'Report not found for completed scan', 404);
    }
    return report;
  }

  async getTokenOverview(mint: string, requester?: Requester) {
    validateMintAddress(mint);
    const latest = await this.deps.scans.findLatestByMint(mint, requester?.userId);
    if (!latest) throw new NotFoundError('Token', mint);

    const token = await this.deps.tokens.findByMint(mint);
    let dataCompleteness = 0;
    let riskIndicator = latest.riskIndicator ?? 'unknown';
    if (latest.status === 'completed' || latest.status === 'partial') {
      const report = await this.deps.reports.findByScanId(latest.scanId);
      if (report) {
        dataCompleteness = report.summary.dataCompleteness;
        riskIndicator = report.summary.riskIndicator;
      }
    }

    return {
      mint,
      name: token?.name ?? undefined,
      symbol: token?.symbol ?? undefined,
      decimals: token?.decimals ?? undefined,
      supply: token?.supply ?? undefined,
      lastScanAt: latest.createdAt.toISOString(),
      latestScanStatus: latest.status,
      riskIndicator,
      dataCompleteness,
    };
  }

  async getTokenHistory(
    mint: string,
    query: { page?: number; limit?: number },
    requester?: Requester
  ) {
    validateMintAddress(mint);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const { items, total } = await this.deps.scans.findMany({
      mintAddress: mint,
      accessUserId: requester?.userId,
      skip: (page - 1) * limit,
      take: limit,
    });
    return {
      mint,
      scans: items.map((scan) => ({
        scanId: scan.scanId,
        status: scan.status,
        depth: scan.depth,
        createdAt: scan.createdAt.toISOString(),
        completedAt: scan.completedAt?.toISOString(),
        riskIndicator: scan.riskIndicator ?? 'unknown',
        findingCount: scan.findingCount,
      })),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getInvestigationAnalytics(scanId: string, requester?: Requester): Promise<AnalyticsResponse> {
    const scan = await this.getInvestigation(scanId, requester);
    const [observations, providerRuns] = await Promise.all([
      this.deps.reports.findObservations(scanId),
      this.deps.reports.listProviderRuns(scanId),
    ]);
    return {
      scanId,
      mintAddress: scan.mintAddress,
      observations: observations.map((observation) => ({
        id: observation.id,
        kind: observation.kind,
        provider: observation.provider,
        observedAt: observation.observedAt.toISOString(),
        data: observation.data,
      })),
      sources: providerRuns.map(({ provider, endpoint, status, errorCode, durationMs }) => ({
        provider,
        endpoint,
        status,
        errorCode,
        durationMs,
      })),
    };
  }

  async getAiInvestigationReport(
    scanId: string,
    requester?: Requester
  ): Promise<AiReportResponse | null> {
    await this.getInvestigation(scanId, requester);
    const record = await this.deps.reports.findAiReport(scanId);
    return record ? toAiReportResponse(record) : null;
  }

  async generateAiInvestigationReport(
    scanId: string,
    options: { regenerate?: boolean } = {},
    requester?: Requester
  ): Promise<AiReportResponse> {
    if (!this.deps.gemini) {
      return { scanId, status: 'failed', errorCode: 'AI_NOT_CONFIGURED' };
    }

    const deterministicReport = await this.getInvestigationReport(scanId, requester);
    if ('pending' in deterministicReport) {
      throw new AppError('REPORT_NOT_READY', 'Report is not ready yet', 409);
    }
    const observations = await this.deps.reports.findObservations(scanId);
    const facts: ReportEvidenceFact[] = [
      ...toAiEvidenceFacts(observations),
      ...deterministicReport.findings.flatMap((finding) =>
        finding.evidence.map((evidence, index) => ({
          evidenceRef: `finding:${finding.code}:${index}`,
          category: finding.category,
          source: evidence.source,
          observedAt: evidence.timestamp,
          value: evidence.value ?? evidence.description,
        }))
      ),
    ];
    const evidenceHash = createHash('sha256')
      .update(JSON.stringify({ deterministicReport, facts }))
      .digest('hex');
    const cached = await this.deps.reports.findAiReport(scanId, evidenceHash);
    if (cached && !options.regenerate) return toAiReportResponse(cached);
    const utcDayStart = new Date();
    utcDayStart.setUTCHours(0, 0, 0, 0);
    const count = await this.deps.reports.countAiReportsSince(utcDayStart);
    if (count >= getEnv().GEMINI_REPORTS_PER_DAY) {
      throw new AppError('AI_DAILY_LIMIT', 'Daily AI report limit reached; the evidence report remains available.', 429);
    }

    const latest = await this.deps.reports.findAiReport(scanId);
    const record = await this.deps.reports.createAiReport({
      scanId,
      version: (latest?.version ?? 0) + 1,
      status: 'generating',
      evidenceHash,
      model: getEnv().GEMINI_MODEL,
      promptVersion: '1',
    });

    const parsedReport = reportForExplanationSchema.safeParse(deterministicReport);
    if (!parsedReport.success || parsedReport.data.scanId !== scanId) {
      await this.deps.reports.updateAiReport(record.id, {
        status: 'failed',
        errorCode: 'INVALID_REPORT',
      });
      return { scanId, status: 'failed', version: record.version, errorCode: 'INVALID_REPORT' };
    }

    try {
      const content = await this.deps.gemini.generateInvestigationReport(parsedReport.data, facts);
      const saved = await this.deps.reports.updateAiReport(record.id, {
        status: 'ready',
        content,
        generatedAt: new Date(),
      });
      return toAiReportResponse(saved);
    } catch (error) {
      const errorCode = error instanceof AppError
        ? error.code
        : error instanceof Error && 'providerCode' in error && typeof error.providerCode === 'string'
          ? error.providerCode
          : 'AI_GENERATION_FAILED';
      const saved = await this.deps.reports.updateAiReport(record.id, {
        status: 'failed',
        errorCode,
      });
      return toAiReportResponse(saved);
    }
  }

  async askInvestigationQuestion(
    scanId: string,
    question: string,
    requester?: Requester
  ): Promise<ReportExplanation> {
    if (!this.deps.gemini) {
      throw new AppError('AI_NOT_CONFIGURED', 'Set GEMINI_API_KEY to enable report questions', 503);
    }
    const trimmed = question.trim();
    if (trimmed.length < 3) {
      throw new ValidationError('Question must contain at least 3 non-whitespace characters');
    }

    const result = await this.getInvestigationReport(scanId, requester);
    if ('pending' in result) {
      throw new AppError('REPORT_NOT_READY', 'Report is not ready yet', 409);
    }

    const parsed = reportForExplanationSchema.safeParse(result);
    if (!parsed.success || parsed.data.scanId !== scanId) {
      throw new AppError('INVALID_REPORT', 'Stored report cannot be used for AI explanations', 500);
    }
    return this.deps.gemini.answer(parsed.data, trimmed);
  }

  // --- Worker-facing operations -------------------------------------------

  async updateInvestigationStatus(
    scanId: string,
    status: ScanStatusValue,
    updates: { progress?: ScanDto['progress']; error?: ScanDto['error'] } = {}
  ): Promise<ScanDto> {
    const current = await this.deps.scans.findByScanId(scanId);
    if (!current) throw new NotFoundError('Scan', scanId);
    if (TERMINAL_STATUSES.includes(current.status)) {
      throw new AppError(
        'INVALID_TRANSITION',
        `Scan ${scanId} is already ${current.status} and cannot transition to ${status}`,
        409
      );
    }
    return this.deps.scans.update(scanId, {
      status,
      progress: updates.progress,
      error: updates.error,
      ...(TERMINAL_STATUSES.includes(status) ? { completedAt: new Date() } : {}),
    });
  }

  async persistReport(
    report: ScanReport,
    tokenMeta?: Partial<Omit<TokenDto, 'mintAddress'>>
  ): Promise<void> {
    await this.deps.reports.createWithFindings(report);
    if (tokenMeta && Object.keys(tokenMeta).length > 0) {
      const defined = Object.fromEntries(
        Object.entries(tokenMeta).filter(([, v]) => v !== undefined)
      );
      if (Object.keys(defined).length > 0) {
        await this.deps.tokens.upsertByMint(report.mintAddress, defined);
      }
    }
  }

  async recordProviderRun(input: Parameters<ReportRepository['recordProviderRun']>[0]): Promise<void> {
    await this.deps.reports.recordProviderRun(input);
  }

  async persistObservations(inputs: ScanObservationInput[]): Promise<void> {
    await this.deps.reports.saveObservations(inputs);
  }

  async ensureTelegramUser(telegramAccountId: string): Promise<string> {
    return this.deps.users.ensureUserForTelegramAccount(telegramAccountId);
  }

  /**
   * Queues a completion notification in the outbox (if the scan owner has a
   * Telegram account that allows it). Never throws into the worker path:
   * callers wrap this so notification setup cannot fail a finished scan.
   */
  async queueScanCompletedNotification(scanId: string): Promise<boolean> {
    const scan = await this.deps.scans.findByScanId(scanId);
    if (!scan?.ownerUserId) return false;
    const account = await this.deps.users.findTelegramAccountByUserId(scan.ownerUserId);
    if (!account?.lastChatId) return false;
    if (!(await this.deps.users.scanCompletedNotificationsEnabled(scan.ownerUserId))) return false;
    return this.deps.notifications.createIfAbsent({
      scanId,
      telegramAccountId: account.id,
      chatId: account.lastChatId,
      type: 'scan_completed',
    });
  }

  private assertVisible(scan: ScanDto, requesterUserId: string | undefined, scanId: string): void {
    // Private investigations are hidden from non-owners as if they did not
    // exist (404, not 403) so scan IDs cannot be probed.
    if (scan.visibility === 'private' && scan.ownerUserId !== requesterUserId) {
      throw new NotFoundError('Scan', scanId);
    }
  }

}
