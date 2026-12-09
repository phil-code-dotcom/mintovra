import { describe, expect, it } from 'vitest';
import {
  TELEGRAM_MESSAGE_MAX, truncateForTelegram, formatScanStatus,
  formatReportSummary, formatLatestList, formatScanCompletedNotification,
} from './format.js';
import type { ScanDto } from '../repositories/repository.types.js';
import type { ScanReport } from '../analyzers/risk-engine/rules.js';

const scan: ScanDto = {
  scanId: 'scan_test_1', mintAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyEXTt1',
  status: 'analyzing', depth: 'standard', priority: false, visibility: 'public',
  ownerUserId: null,
  progress: { stage: 'analyzing', providersCompleted: 2, providersTotal: 6 },
  riskIndicator: null, findingCount: 0,
  createdAt: new Date('2026-12-08T00:00:00Z'), updatedAt: new Date(), completedAt: null,
};

describe('telegram format', () => {
  it('truncates to the Telegram 4096-char limit', () => {
    const long = 'x'.repeat(10000);
    const out = truncateForTelegram(long);
    expect(out.length).toBeLessThanOrEqual(TELEGRAM_MESSAGE_MAX);
    expect(out.endsWith('…')).toBe(true);
    expect(truncateForTelegram('short')).toBe('short');
  });

  it('formats scan status with id, status and progress', () => {
    const text = formatScanStatus(scan);
    expect(text).toContain('scan_test_1');
    expect(text).toContain('analyzing');
    expect(text).toContain('2/6');
  });

  it('bounds report summaries and surfaces high findings first', () => {
    const report: ScanReport = {
      reportId: 'report_scan_test_1', scanId: 'scan_test_1',
      mintAddress: scan.mintAddress, status: 'partial',
      generatedAt: new Date().toISOString(), rulesetVersion: '1.0.0',
      summary: { riskIndicator: 'high', dataCompleteness: 0.4, findingCounts: { high: 1, medium: 0, low: 0, info: 0 } },
      findings: [{
        code: 'MINT_AUTHORITY_ACTIVE', category: 'token_controls', severity: 'high', confidence: 0.95,
        title: 'Mint authority is active', description: 'y'.repeat(500),
        evidence: [], limitations: [], observedAt: new Date().toISOString(), sourceRefs: [],
      }],
      coverage: { market: false, holders: false, tokenControls: true, creator: false, walletRelationships: false },
    };
    const text = formatReportSummary(report);
    expect(text.length).toBeLessThanOrEqual(TELEGRAM_MESSAGE_MAX);
    expect(text).toContain('Partial evidence coverage');
    expect(text).toContain('Mint authority is active');
    expect(text).toContain('[HIGH]');
  });

  it('handles empty latest list and completion notifications', () => {
    expect(formatLatestList([])).toContain('No investigations yet');
    expect(formatScanCompletedNotification('scan_x', scan.mintAddress, 'completed'))
      .toContain('/report scan_x');
  });
});
