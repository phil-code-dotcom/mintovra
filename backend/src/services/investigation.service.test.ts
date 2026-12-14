import { describe, expect, it } from 'vitest';
import { InvestigationService } from './investigation.service.js';
import type { GeminiExplanationService } from './ai-explanation.service.js';
import type { ScanReport } from '../analyzers/risk-engine/rules.js';
import type {
  AiReportDto, AiReportInput, CreateScanInput, JobRepository, NotificationRepository, ProviderRunInput,
  ReportRepository, ScanDto, ScanListFilter, ScanObservationDto, ScanObservationInput, ScanRepository, ScanUpdate,
  TelegramAccountDto, TokenDto, TokenRepository, UserRepository,
} from '../repositories/repository.types.js';

const MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyEXTt1';

class FakeScanRepository implements ScanRepository {
  scans = new Map<string, ScanDto>();
  jobs: Array<{ scan: CreateScanInput; priority: number; maxAttempts: number }> = [];

  async createWithJob(scan: CreateScanInput, job: { priority: number; maxAttempts: number }): Promise<ScanDto> {
    this.jobs.push({ scan, ...job });
    const now = new Date();
    const dto: ScanDto = {
      scanId: scan.scanId, mintAddress: scan.mintAddress, status: 'queued',
      depth: scan.depth, priority: scan.priority, visibility: scan.visibility,
      ownerUserId: scan.ownerUserId, progress: scan.progress,
      riskIndicator: null, findingCount: 0,
      createdAt: now, updatedAt: now, completedAt: null,
    };
    this.scans.set(scan.scanId, dto);
    return dto;
  }

  async findByScanId(scanId: string): Promise<ScanDto | null> {
    return this.scans.get(scanId) ?? null;
  }

  private visible(scan: ScanDto, accessUserId?: string): boolean {
    return scan.visibility === 'public' || (accessUserId !== undefined && scan.ownerUserId === accessUserId);
  }

  async findMany(filter: ScanListFilter) {
    let items = [...this.scans.values()].filter((s) => this.visible(s, filter.accessUserId));
    if (filter.status) items = items.filter((s) => s.status === filter.status);
    if (filter.mintAddress) items = items.filter((s) => s.mintAddress === filter.mintAddress);
    items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const total = items.length;
    return { items: items.slice(filter.skip, filter.skip + filter.take), total };
  }

  async findLatestByMint(mintAddress: string, accessUserId?: string): Promise<ScanDto | null> {
    const items = [...this.scans.values()]
      .filter((s) => s.mintAddress === mintAddress && this.visible(s, accessUserId))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return items[0] ?? null;
  }

  async update(scanId: string, data: ScanUpdate): Promise<ScanDto> {
    const current = this.scans.get(scanId);
    if (!current) throw new Error(`unknown scan ${scanId}`);
    const updated: ScanDto = {
      ...current,
      ...(data.status ? { status: data.status } : {}),
      ...(data.progress ? { progress: data.progress } : {}),
      ...(data.error !== undefined ? { error: data.error } : {}),
      ...(data.completedAt !== undefined ? { completedAt: data.completedAt } : {}),
      ...(data.riskIndicator !== undefined ? { riskIndicator: data.riskIndicator } : {}),
      ...(data.findingCount !== undefined ? { findingCount: data.findingCount } : {}),
      updatedAt: new Date(),
    };
    this.scans.set(scanId, updated);
    return updated;
  }
}

class FakeReportRepository implements ReportRepository {
  reports = new Map<string, ScanReport>();
  runs: ProviderRunInput[] = [];
  observations: ScanObservationDto[] = [];
  aiReports: AiReportDto[] = [];

  async createWithFindings(report: ScanReport): Promise<void> {
    this.reports.set(report.scanId, report);
  }
  async findByScanId(scanId: string): Promise<ScanReport | null> {
    return this.reports.get(scanId) ?? null;
  }
  async recordProviderRun(input: ProviderRunInput): Promise<void> {
    this.runs.push(input);
  }
  async listProviderRuns(scanId: string): Promise<ProviderRunInput[]> {
    return this.runs.filter((run) => run.scanId === scanId);
  }
  async saveObservations(inputs: ScanObservationInput[]): Promise<void> {
    for (const input of inputs) {
      const existing = this.observations.findIndex((row) =>
        row.scanId === input.scanId && row.kind === input.kind && row.provider === input.provider
      );
      const value: ScanObservationDto = {
        id: `observation_${input.kind}`,
        scanId: input.scanId,
        kind: input.kind,
        provider: input.provider,
        observedAt: input.observedAt,
        data: input.data,
      };
      if (existing >= 0) this.observations[existing] = value;
      else this.observations.push(value);
    }
  }
  async findObservations(scanId: string): Promise<ScanObservationDto[]> {
    return this.observations.filter((row) => row.scanId === scanId);
  }
  async findAiReport(scanId: string, evidenceHash?: string): Promise<AiReportDto | null> {
    const records = this.aiReports.filter((row) =>
      row.scanId === scanId && (!evidenceHash || row.evidenceHash === evidenceHash)
    );
    return records.sort((a, b) => b.version - a.version)[0] ?? null;
  }
  async createAiReport(input: AiReportInput): Promise<AiReportDto> {
    const row: AiReportDto = {
      ...input,
      id: `ai_${this.aiReports.length + 1}`,
      createdAt: new Date(),
    };
    this.aiReports.push(row);
    return row;
  }
  async updateAiReport(id: string, input: Pick<AiReportInput, 'status' | 'content' | 'errorCode' | 'generatedAt'>): Promise<AiReportDto> {
    const index = this.aiReports.findIndex((row) => row.id === id);
    if (index < 0) throw new Error('unknown AI report');
    const current = this.aiReports[index]!;
    const updated: AiReportDto = {
      ...current,
      ...input,
    };
    this.aiReports[index] = updated;
    return updated;
  }
  async countAiReportsSince(since: Date): Promise<number> {
    return this.aiReports.filter((row) => row.createdAt >= since).length;
  }
}

class FakeTokenRepository implements TokenRepository {
  tokens = new Map<string, TokenDto>();
  async upsertByMint(mintAddress: string, data: Partial<Omit<TokenDto, 'mintAddress'>> = {}): Promise<TokenDto> {
    const existing = this.tokens.get(mintAddress);
    const dto: TokenDto = {
      mintAddress,
      name: data.name ?? existing?.name ?? null,
      symbol: data.symbol ?? existing?.symbol ?? null,
      decimals: data.decimals ?? existing?.decimals ?? null,
      supply: data.supply ?? existing?.supply ?? null,
    };
    this.tokens.set(mintAddress, dto);
    return dto;
  }
  async findByMint(mintAddress: string): Promise<TokenDto | null> {
    return this.tokens.get(mintAddress) ?? null;
  }
}

class FakeUserRepository implements UserRepository {
  accountsByUserId = new Map<string, TelegramAccountDto>();
  prefs = new Map<string, boolean>();
  updates = new Set<bigint>();
  userSeq = 0;

  async upsertTelegramAccount(input: { telegramUserId: bigint; username?: string; firstName?: string; lastChatId?: bigint }): Promise<TelegramAccountDto> {
    return {
      id: `tgacct_${input.telegramUserId}`,
      telegramUserId: input.telegramUserId,
      userId: this.accountsByUserId.has(`pending_${input.telegramUserId}`) ? `user_${input.telegramUserId}` : null,
      lastChatId: input.lastChatId ?? 999n,
    };
  }
  async findTelegramAccountById(id: string): Promise<TelegramAccountDto | null> {
    return [...this.accountsByUserId.values()].find((a) => a.id === id) ?? null;
  }
  async findTelegramAccountByUserId(userId: string): Promise<TelegramAccountDto | null> {
    return this.accountsByUserId.get(userId) ?? null;
  }
  async ensureUserForTelegramAccount(telegramAccountId: string): Promise<string> {
    const userId = `user_for_${telegramAccountId}`;
    const existing = [...this.accountsByUserId.entries()].find(([, a]) => a.id === telegramAccountId);
    if (!existing) {
      this.accountsByUserId.set(userId, {
        id: telegramAccountId, telegramUserId: 42n, userId, lastChatId: 999n,
      });
    }
    return userId;
  }
  async scanCompletedNotificationsEnabled(userId: string): Promise<boolean> {
    return this.prefs.get(userId) ?? true;
  }
  async tryRecordTelegramUpdate(updateId: bigint): Promise<boolean> {
    if (this.updates.has(updateId)) return false;
    this.updates.add(updateId);
    return true;
  }
}

class FakeNotificationRepository implements NotificationRepository {
  created: Array<{ scanId: string; telegramAccountId: string; chatId: bigint; type: string }> = [];
  private seen = new Set<string>();
  async createIfAbsent(input: this['created'][number]): Promise<boolean> {
    const key = `${input.scanId}|${input.type}|${input.telegramAccountId}`;
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    this.created.push(input);
    return true;
  }
  async claimNext() { return null; }
  async markSent() { /* noop */ }
  async markFailed() { /* noop */ }
}

function sampleReport(scanId: string): ScanReport {
  return {
    reportId: `report_${scanId}`,
    scanId,
    mintAddress: MINT,
    status: 'completed',
    generatedAt: new Date().toISOString(),
    rulesetVersion: '1.0.0',
    summary: {
      riskIndicator: 'medium', dataCompleteness: 0.8,
      findingCounts: { high: 0, medium: 1, low: 0, info: 0 },
    },
    findings: [{
      code: 'LIQUIDITY_LOW', category: 'market', severity: 'medium', confidence: 0.8,
      title: 'Low liquidity', description: 'Liquidity is low.',
      measuredValue: 5000,
      unit: 'USD',
      verificationStatus: 'provider_reported',
      evidence: [{ type: 'market', source: 'coingecko', identifier: 'liquidity', description: 'Liquidity: $5000', value: 5000, unit: 'USD', timestamp: new Date().toISOString() }],
      limitations: ['Low liquidity is common for new tokens.'],
      observedAt: new Date().toISOString(), sourceRefs: ['coingecko:liquidity'],
    }],
    coverage: { market: true, holders: true, tokenControls: true, creator: true, walletRelationships: false },
  };
}

function makeService(gemini?: GeminiExplanationService) {
  const scans = new FakeScanRepository();
  const tokens = new FakeTokenRepository();
  const reports = new FakeReportRepository();
  const users = new FakeUserRepository();
  const notifications = new FakeNotificationRepository();
  const jobs = {} as JobRepository;
  const service = new InvestigationService({ scans, tokens, reports, users, notifications, jobs, gemini });
  return { service, scans, tokens, reports, users, notifications };
}

describe('InvestigationService.createInvestigation', () => {
  it('creates a public queued scan + job for anonymous web requests', async () => {
    const { service, scans } = makeService();
    const scan = await service.createInvestigation({ mintAddress: MINT });
    expect(scan.status).toBe('queued');
    expect(scan.visibility).toBe('public');
    expect(scan.ownerUserId).toBeNull();
    expect(scan.scanId).toMatch(/^scan_/);
    expect(scans.jobs).toHaveLength(1);
    expect(scans.jobs[0]?.scan.progress.providersTotal).toBe(6);
  });

  it('creates a private scan when a requester user is present', async () => {
    const { service } = makeService();
    const scan = await service.createInvestigation({ mintAddress: MINT }, { userId: 'user_1' });
    expect(scan.visibility).toBe('private');
    expect(scan.ownerUserId).toBe('user_1');
  });

  it('rejects invalid mint addresses', async () => {
    const { service } = makeService();
    await expect(service.createInvestigation({ mintAddress: 'nope' }))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR', statusCode: 400 });
  });
});

describe('InvestigationService access control', () => {
  it('hides private scans from non-owners and anonymous callers (404)', async () => {
    const { service } = makeService();
    const scan = await service.createInvestigation({ mintAddress: MINT }, { userId: 'owner' });

    await expect(service.getInvestigation(scan.scanId, { userId: 'other' }))
      .rejects.toMatchObject({ code: 'NOT_FOUND', statusCode: 404 });
    await expect(service.getInvestigation(scan.scanId))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.getInvestigation(scan.scanId, { userId: 'owner' }))
      .resolves.toMatchObject({ scanId: scan.scanId });
  });

  it('excludes private scans from anonymous listings', async () => {
    const { service } = makeService();
    await service.createInvestigation({ mintAddress: MINT });
    await service.createInvestigation({ mintAddress: MINT }, { userId: 'owner' });

    const anon = await service.listInvestigations({ page: 1, limit: 20 });
    expect(anon.pagination.total).toBe(1);

    const owner = await service.listInvestigations({ page: 1, limit: 20 }, { userId: 'owner' });
    expect(owner.pagination.total).toBe(2);
  });
});

describe('InvestigationService lifecycle', () => {
  it('reports pending while queued and the stored report after completion', async () => {
    const { service, scans } = makeService();
    const scan = await service.createInvestigation({ mintAddress: MINT });

    const pending = await service.getInvestigationReport(scan.scanId);
    expect(pending).toMatchObject({ pending: true, status: 'queued' });

    await scans.update(scan.scanId, { status: 'completed', completedAt: new Date() });
    const report = sampleReport(scan.scanId);
    await service.persistReport(report);

    const result = await service.getInvestigationReport(scan.scanId);
    expect(result).not.toHaveProperty('pending');
    expect(result).toMatchObject({ scanId: scan.scanId, status: 'completed' });
  });

  it('returns REPORT_NOT_AVAILABLE for failed scans', async () => {
    const { service, scans } = makeService();
    const scan = await service.createInvestigation({ mintAddress: MINT });
    await scans.update(scan.scanId, { status: 'failed', completedAt: new Date() });
    await expect(service.getInvestigationReport(scan.scanId))
      .rejects.toMatchObject({ code: 'REPORT_NOT_AVAILABLE', statusCode: 404 });
  });

  it('refuses transitions out of a terminal status', async () => {
    const { service, scans } = makeService();
    const scan = await service.createInvestigation({ mintAddress: MINT });
    await scans.update(scan.scanId, { status: 'completed', completedAt: new Date() });
    await expect(service.updateInvestigationStatus(scan.scanId, 'failed'))
      .rejects.toMatchObject({ code: 'INVALID_TRANSITION', statusCode: 409 });
  });
});

describe('InvestigationService token overview + notifications + AI', () => {
  it('404s for unknown tokens and enriches overview from the latest report', async () => {
    const { service, scans } = makeService();
    await expect(service.getTokenOverview(MINT)).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const scan = await service.createInvestigation({ mintAddress: MINT });
    await scans.update(scan.scanId, { status: 'completed', completedAt: new Date() });
    await service.persistReport(sampleReport(scan.scanId), { name: 'USD Coin', symbol: 'USDC' });

    const overview = await service.getTokenOverview(MINT);
    expect(overview.name).toBe('USD Coin');
    expect(overview.riskIndicator).toBe('medium');
    expect(overview.dataCompleteness).toBe(0.8);
  });

  it('queues exactly one completion notification for the scan owner', async () => {
    const { service, users, notifications } = makeService();
    const userId = await users.ensureUserForTelegramAccount('tgacct_42');
    const scan = await service.createInvestigation({ mintAddress: MINT }, { userId });

    expect(await service.queueScanCompletedNotification(scan.scanId)).toBe(true);
    expect(await service.queueScanCompletedNotification(scan.scanId)).toBe(false); // deduped
    expect(notifications.created).toHaveLength(1);
  });

  it('does not notify for public (ownerless) scans', async () => {
    const { service, notifications } = makeService();
    const scan = await service.createInvestigation({ mintAddress: MINT });
    expect(await service.queueScanCompletedNotification(scan.scanId)).toBe(false);
    expect(notifications.created).toHaveLength(0);
  });

  it('503s AI questions when Gemini is not configured', async () => {
    const { service } = makeService();
    const scan = await service.createInvestigation({ mintAddress: MINT });
    await expect(service.askInvestigationQuestion(scan.scanId, 'What is the risk?'))
      .rejects.toMatchObject({ code: 'AI_NOT_CONFIGURED', statusCode: 503 });
  });

  it('rejects too-short questions before calling the model', async () => {
    const gemini = { answer: async () => { throw new Error('must not be called'); } } as unknown as GeminiExplanationService;
    const { service } = makeService(gemini);
    const scan = await service.createInvestigation({ mintAddress: MINT });
    await expect(service.askInvestigationQuestion(scan.scanId, ' hi '))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('generates and caches an AI report without changing deterministic findings', async () => {
    let generationCount = 0;
    const gemini = {
      generateInvestigationReport: async () => {
        generationCount++;
        return {
          overallAssessment: 'The available evidence includes a liquidity signal.',
          executiveSummary: 'The deterministic report contains one market finding.',
          findingExplanations: [{
            findingCode: 'LIQUIDITY_LOW',
            explanation: 'The reported liquidity is below the rule threshold.',
            evidenceRefs: ['finding:LIQUIDITY_LOW:0'],
          }],
          positiveIndicators: [],
          missingInformation: [],
          recommendedInvestigations: ['Review later liquidity observations.'],
        };
      },
    } as unknown as GeminiExplanationService;
    const { service, scans } = makeService(gemini);
    const scan = await service.createInvestigation({ mintAddress: MINT });
    await service.updateInvestigationStatus(scan.scanId, 'completed');
    const deterministic = sampleReport(scan.scanId);
    await service.persistReport(deterministic);
    await service.persistObservations([{
      scanId: scan.scanId,
      kind: 'market',
      provider: 'coingecko',
      observedAt: new Date(),
      data: { liquidityUsd: 5000 },
    }]);

    const generated = await service.generateAiInvestigationReport(scan.scanId);
    const cached = await service.generateAiInvestigationReport(scan.scanId);

    expect(generated.status).toBe('ready');
    expect(cached.status).toBe('ready');
    expect(generationCount).toBe(1);
    expect(await service.getInvestigationReport(scan.scanId)).toMatchObject({
      summary: { riskIndicator: 'medium' },
      findings: [{ code: 'LIQUIDITY_LOW' }],
    });
    expect(scans.scans.get(scan.scanId)?.status).toBe('completed');
  });
});
