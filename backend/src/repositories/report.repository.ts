import type { Prisma, PrismaClient } from '@prisma/client';
import type { Finding } from '../analyzers/market.analyzer.js';
import type { ScanReport } from '../analyzers/risk-engine/rules.js';
import type {
  AiReportDto, AiReportInput, ProviderRunInput, ReportRepository,
  ScanObservationDto, ScanObservationInput,
} from './repository.types.js';

function parseDate(value: string | Date, fallback: Date): Date {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? fallback : d;
}

export class PrismaReportRepository implements ReportRepository {
  constructor(private readonly db: PrismaClient) {}

  async createWithFindings(report: ScanReport): Promise<void> {
    const generatedAt = parseDate(report.generatedAt, new Date());
    await this.db.$transaction(async (tx) => {
      const created = await tx.investigationReport.create({
        data: {
          reportId: report.reportId,
          scanId: report.scanId,
          mintAddress: report.mintAddress,
          status: report.status,
          rulesetVersion: report.rulesetVersion,
          riskIndicator: report.summary.riskIndicator,
          dataCompleteness: report.summary.dataCompleteness,
          findingCounts: report.summary.findingCounts,
          coverage: report.coverage,
          generatedAt,
        },
      });

      for (const finding of report.findings) {
        await tx.scanFinding.create({
          data: {
            scanId: report.scanId,
            reportId: created.id,
            code: finding.code,
            category: finding.category,
            severity: finding.severity,
            confidence: finding.confidence,
            title: finding.title,
            description: finding.description,
            measuredValue: finding.measuredValue as Prisma.InputJsonValue | undefined,
            unit: finding.unit,
            verificationStatus: finding.verificationStatus,
            limitations: finding.limitations,
            sourceRefs: finding.sourceRefs,
            observedAt: parseDate(finding.observedAt, generatedAt),
            evidence: {
              create: finding.evidence.map((e) => ({
                type: e.type,
                source: e.source,
                identifier: e.identifier,
                description: e.description,
                value: e.value as Prisma.InputJsonValue | undefined,
                unit: e.unit,
                timestamp: parseDate(e.timestamp, generatedAt),
              })),
            },
          },
        });
      }

      await tx.scan.update({
        where: { scanId: report.scanId },
        data: {
          riskIndicator: report.summary.riskIndicator,
          findingCount: report.findings.length,
        },
      });
    });
  }

  async findByScanId(scanId: string): Promise<ScanReport | null> {
    const report = await this.db.investigationReport.findUnique({
      where: { scanId },
      include: {
        findings: {
          include: { evidence: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!report) return null;

    const findings: Finding[] = report.findings.map((f) => ({
      code: f.code,
      category: f.category,
      severity: f.severity,
      confidence: f.confidence,
      title: f.title,
      description: f.description,
      measuredValue: f.measuredValue as Finding['measuredValue'],
      unit: f.unit ?? undefined,
      verificationStatus: f.verificationStatus,
      limitations: (f.limitations as string[]) ?? [],
      sourceRefs: (f.sourceRefs as string[]) ?? [],
      observedAt: f.observedAt.toISOString(),
      evidence: f.evidence.map((e) => ({
        type: e.type as Finding['evidence'][number]['type'],
        source: e.source,
        identifier: e.identifier,
        description: e.description,
        value: e.value as Finding['evidence'][number]['value'],
        unit: e.unit ?? undefined,
        timestamp: e.timestamp.toISOString(),
      })),
    }));

    return {
      reportId: report.reportId,
      scanId: report.scanId,
      mintAddress: report.mintAddress,
      status: report.status,
      generatedAt: report.generatedAt.toISOString(),
      rulesetVersion: report.rulesetVersion,
      summary: {
        riskIndicator: report.riskIndicator,
        dataCompleteness: report.dataCompleteness,
        findingCounts: report.findingCounts as ScanReport['summary']['findingCounts'],
      },
      findings,
      coverage: report.coverage as ScanReport['coverage'],
    };
  }

  async recordProviderRun(input: ProviderRunInput): Promise<void> {
    await this.db.providerRun.create({
      data: {
        scanId: input.scanId,
        provider: input.provider,
        endpoint: input.endpoint,
        status: input.status,
        errorCode: input.errorCode,
        message: input.message,
        durationMs: input.durationMs,
      },
    });
  }

  async listProviderRuns(scanId: string): Promise<ProviderRunInput[]> {
    const runs = await this.db.providerRun.findMany({
      where: { scanId },
      orderBy: { fetchedAt: 'asc' },
      select: {
        scanId: true,
        provider: true,
        endpoint: true,
        status: true,
        errorCode: true,
        message: true,
        durationMs: true,
      },
    });
    return runs.map((run) => ({
      scanId: run.scanId,
      provider: run.provider,
      endpoint: run.endpoint ?? undefined,
      status: run.status,
      errorCode: run.errorCode ?? undefined,
      message: run.message ?? undefined,
      durationMs: run.durationMs ?? undefined,
    }));
  }

  async saveObservations(inputs: ScanObservationInput[]): Promise<void> {
    if (inputs.length === 0) return;
    await this.db.$transaction(
      inputs.map((input) => this.db.scanObservation.upsert({
        where: {
          scanId_kind_provider: {
            scanId: input.scanId,
            kind: input.kind,
            provider: input.provider,
          },
        },
        create: {
          scanId: input.scanId,
          kind: input.kind,
          provider: input.provider,
          observedAt: input.observedAt,
          data: input.data,
        },
        update: {
          observedAt: input.observedAt,
          data: input.data,
        },
      }))
    );
  }

  async findObservations(scanId: string): Promise<ScanObservationDto[]> {
    const rows = await this.db.scanObservation.findMany({
      where: { scanId },
      orderBy: [{ kind: 'asc' }, { provider: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      scanId: row.scanId,
      kind: row.kind,
      provider: row.provider,
      observedAt: row.observedAt,
      data: row.data,
    }));
  }

  async findAiReport(scanId: string, evidenceHash?: string): Promise<AiReportDto | null> {
    const row = evidenceHash
      ? await this.db.aiInvestigationReport.findFirst({
          where: { scanId, evidenceHash },
          orderBy: { version: 'desc' },
        })
      : await this.db.aiInvestigationReport.findFirst({
          where: { scanId },
          orderBy: { version: 'desc' },
        });
    return row ? {
      id: row.id,
      scanId: row.scanId,
      version: row.version,
      status: row.status,
      evidenceHash: row.evidenceHash,
      model: row.model,
      promptVersion: row.promptVersion,
      content: row.content ?? undefined,
      errorCode: row.errorCode ?? undefined,
      generatedAt: row.generatedAt ?? undefined,
      createdAt: row.createdAt,
    } : null;
  }

  async createAiReport(input: AiReportInput): Promise<AiReportDto> {
    const row = await this.db.aiInvestigationReport.create({
      data: {
        scanId: input.scanId,
        version: input.version,
        status: input.status,
        evidenceHash: input.evidenceHash,
        model: input.model,
        promptVersion: input.promptVersion,
        content: input.content,
        errorCode: input.errorCode,
        generatedAt: input.generatedAt,
      },
    });
    return {
      id: row.id,
      scanId: row.scanId,
      version: row.version,
      status: row.status,
      evidenceHash: row.evidenceHash,
      model: row.model,
      promptVersion: row.promptVersion,
      content: row.content ?? undefined,
      errorCode: row.errorCode ?? undefined,
      generatedAt: row.generatedAt ?? undefined,
      createdAt: row.createdAt,
    };
  }

  async updateAiReport(
    id: string,
    input: Pick<AiReportInput, 'status' | 'content' | 'errorCode' | 'generatedAt'>
  ): Promise<AiReportDto> {
    const row = await this.db.aiInvestigationReport.update({
      where: { id },
      data: {
        status: input.status,
        content: input.content,
        errorCode: input.errorCode,
        generatedAt: input.generatedAt,
      },
    });
    return {
      id: row.id,
      scanId: row.scanId,
      version: row.version,
      status: row.status,
      evidenceHash: row.evidenceHash,
      model: row.model,
      promptVersion: row.promptVersion,
      content: row.content ?? undefined,
      errorCode: row.errorCode ?? undefined,
      generatedAt: row.generatedAt ?? undefined,
      createdAt: row.createdAt,
    };
  }

  countAiReportsSince(since: Date): Promise<number> {
    return this.db.aiInvestigationReport.count({
      where: { createdAt: { gte: since } },
    });
  }
}
