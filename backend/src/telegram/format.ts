import type { ScanReport } from '../analyzers/risk-engine/rules.js';
import type { ScanDto } from '../repositories/repository.types.js';

export const TELEGRAM_MESSAGE_MAX = 4096;

export const START_TEXT = [
  'Welcome to Pumpfun It.',
  '',
  'Pumpfun It investigates Solana token launches and collects evidence about',
  'market activity, holder distribution, token controls, and creator signals.',
  'It does not tell you whether a token is safe to buy.',
  '',
  'Commands:',
  '/scan <mint_address> — start an investigation',
  '/status <scan_id> — check investigation progress',
  '/report <scan_id> — view a finished report',
  '/latest — your recent investigations',
  '/help — how to use this bot',
].join('\n');

export const HELP_TEXT = [
  'How to use Pumpfun It:',
  '',
  '1. Paste a Solana mint address (32–44 base58 characters), e.g.:',
  '   /scan EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyEXTt1',
  '2. You get a scan ID. Track it with /status <scan_id>.',
  '3. When it finishes, open the report with /report <scan_id>.',
  '   You will also get a notification here when it completes.',
  '',
  'Your investigations are private: only you can view them, unless',
  'created through the public web app.',
  '“No findings” does not prove a token is safe.',
].join('\n');

/** Telegram rejects messages over 4096 chars; hard-truncate with an ellipsis. */
export function truncateForTelegram(text: string, max: number = TELEGRAM_MESSAGE_MAX): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

export function shortMint(mint: string): string {
  return mint.length > 16 ? `${mint.slice(0, 8)}…${mint.slice(-6)}` : mint;
}

export function formatScanCreated(scan: ScanDto): string {
  return truncateForTelegram([
    'Investigation started.',
    `Mint: ${scan.mintAddress}`,
    `Scan ID: ${scan.scanId}`,
    `Depth: ${scan.depth}`,
    '',
    `Track it with: /status ${scan.scanId}`,
    'You will be notified here when the report is ready.',
    `Or check /report ${scan.scanId}`,
  ].join('\n'));
}

export function formatScanStatus(scan: ScanDto): string {
  const lines = [
    `Scan ID: ${scan.scanId}`,
    `Mint: ${shortMint(scan.mintAddress)}`,
    `Status: ${scan.status}`,
    `Depth: ${scan.depth}`,
    `Created: ${scan.createdAt.toISOString()}`,
  ];
  if (scan.progress) {
    lines.push(
      `Progress: ${scan.progress.stage} (${scan.progress.providersCompleted}/${scan.progress.providersTotal} providers)`,
    );
  }
  if (scan.error) {
    lines.push('', `Error: ${scan.error.message}`);
  }
  if (scan.status === 'completed' || scan.status === 'partial') {
    lines.push('', `Report ready: /report ${scan.scanId}`);
  }
  return truncateForTelegram(lines.join('\n'));
}

const SEVERITY_RANK: Record<string, number> = { high: 3, medium: 2, low: 1, info: 0 };

export function formatReportSummary(report: ScanReport): string {
  const lines = [
    `Report for ${shortMint(report.mintAddress)}`,
    `Scan ID: ${report.scanId}`,
    `Status: ${report.status.toUpperCase()}`,
    `Risk indicator: ${report.summary.riskIndicator.toUpperCase()}`,
    `Data completeness: ${Math.round(report.summary.dataCompleteness * 100)}%`,
    `Findings: ${report.findings.length} ` +
      `(high ${report.summary.findingCounts.high}, medium ${report.summary.findingCounts.medium}, ` +
      `low ${report.summary.findingCounts.low}, info ${report.summary.findingCounts.info})`,
  ];

  if (report.status === 'partial') {
    lines.push('', 'Partial evidence coverage — this report is incomplete and must not be treated as proof of safety.');
  }

  if (report.findings.length > 0) {
    const top = [...report.findings]
      .sort((a, b) =>
        (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0)
        || b.confidence - a.confidence)
      .slice(0, 5);
    lines.push('', 'Top findings:');
    for (const f of top) {
      lines.push(`• [${f.severity.toUpperCase()}] ${f.title} — ${truncateForTelegram(f.description, 180)}`);
    }
    if (report.findings.length > top.length) {
      lines.push(`…and ${report.findings.length - top.length} more.`);
    }
  } else {
    lines.push('', 'No findings were returned. This does not establish that the token is safe.');
  }

  lines.push('', 'Open the web app report for full evidence and limitations.');
  return truncateForTelegram(lines.join('\n'));
}

export interface LatestScanItem {
  scanId: string;
  status: string;
  mintAddress: string;
  createdAt: Date | string;
}

export function formatLatestList(scans: LatestScanItem[]): string {
  if (scans.length === 0) {
    return 'No investigations yet. Start one with /scan <mint_address>.';
  }
  const lines = ['Your recent investigations:'];
  for (const scan of scans) {
    const date = scan.createdAt instanceof Date ? scan.createdAt : new Date(scan.createdAt);
    lines.push(
      `${scan.scanId} — ${scan.status} — ${shortMint(scan.mintAddress)} — ${date.toISOString().slice(0, 10)}`,
    );
  }
  lines.push('', 'Use /status <scan_id> or /report <scan_id> for details.');
  return truncateForTelegram(lines.join('\n'));
}

export function formatScanCompletedNotification(scanId: string, mintAddress: string, status: string): string {
  return truncateForTelegram([
    'Investigation finished.',
    `Mint: ${shortMint(mintAddress)}`,
    `Scan ID: ${scanId}`,
    `Status: ${status}`,
    '',
    `Get the report: /report ${scanId}`,
  ].join('\n'));
}
