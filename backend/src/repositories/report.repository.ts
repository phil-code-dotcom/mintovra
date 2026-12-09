import type { PrismaClient } from '@prisma/client';
import type { Finding } from '../analyzers/market.analyzer.js';
import type { ScanReport } from '../analyzers/risk-engine/rules.js';
import type { ProviderRunInput, ReportRepository } from './repository.types.js';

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
            limitations: finding.limitations,
            sourceRefs: finding.sourceRefs,
            observedAt: parseDate(finding.observedAt, generatedAt),
            evidence: {
              create: finding.evidence.map((e) => ({
                type: e.type,
                source: e.source,
                identifier: e.identifier,
                description: e.description,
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
      limitations: (f.limitations as string[]) ?? [],
      sourceRefs: (f.sourceRefs as string[]) ?? [],
      observedAt: f.observedAt.toISOString(),
      evidence: f.evidence.map((e) => ({
        type: e.type as Finding['evidence'][number]['type'],
        source: e.source,
        identifier: e.identifier,
        description: e.description,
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
}
