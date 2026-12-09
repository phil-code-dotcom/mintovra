import type { Finding } from '../analyzers/market.analyzer.js';
import type { ScanReport } from '../analyzers/risk-engine/rules.js';

export type { Finding, ScanReport };

export type ScanStatusValue =
  | 'queued' | 'collecting' | 'analyzing' | 'generating_report'
  | 'completed' | 'partial' | 'failed';
export type ScanDepthValue = 'quick' | 'standard' | 'deep';
export type VisibilityValue = 'public' | 'private';

export interface ScanProgress {
  stage: string;
  providersCompleted: number;
  providersTotal: number;
  currentProvider?: string;
}

export interface ScanErrorInfo {
  code: string;
  message: string;
}

export interface ScanDto {
  scanId: string;
  mintAddress: string;
  status: ScanStatusValue;
  depth: ScanDepthValue;
  priority: boolean;
  visibility: VisibilityValue;
  ownerUserId: string | null;
  progress?: ScanProgress;
  error?: ScanErrorInfo;
  riskIndicator: string | null;
  findingCount: number;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
}

export interface CreateScanInput {
  scanId: string;
  mintAddress: string;
  depth: ScanDepthValue;
  priority: boolean;
  visibility: VisibilityValue;
  ownerUserId: string | null;
  progress: ScanProgress;
}

export interface ScanListFilter {
  status?: string;
  mintAddress?: string;
  /** When set, private scans owned by this user are visible too. */
  accessUserId?: string;
  skip: number;
  take: number;
}

export interface ScanUpdate {
  status?: ScanStatusValue;
  progress?: ScanProgress;
  error?: ScanErrorInfo;
  completedAt?: Date | null;
  riskIndicator?: string | null;
  findingCount?: number;
}

export interface TokenDto {
  mintAddress: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  supply: string | null;
}

export interface JobDto {
  id: string;
  scanId: string;
  kind: string;
  status: 'waiting' | 'active' | 'completed' | 'failed';
  attempts: number;
  maxAttempts: number;
  priority: number;
  payload: { scanId: string; mintAddress: string; depth: ScanDepthValue };
  runAfter: Date;
}

export interface ProviderRunInput {
  scanId: string;
  provider: string;
  endpoint?: string;
  status: 'success' | 'error' | 'unavailable';
  errorCode?: string;
  message?: string;
  durationMs?: number;
}

export interface TelegramAccountDto {
  id: string;
  telegramUserId: bigint;
  userId: string | null;
  lastChatId: bigint | null;
}

export interface NotificationDto {
  id: string;
  scanId: string;
  type: string;
  chatId: bigint;
  attempts: number;
}

/** Outbound persistence ports. Implemented by Prisma adapters in this folder;
 *  unit tests substitute in-memory fakes with the same shapes. */
export interface ScanRepository {
  createWithJob(scan: CreateScanInput, job: { priority: number; maxAttempts: number }): Promise<ScanDto>;
  findByScanId(scanId: string): Promise<ScanDto | null>;
  findMany(filter: ScanListFilter): Promise<{ items: ScanDto[]; total: number }>;
  findLatestByMint(mintAddress: string, accessUserId?: string): Promise<ScanDto | null>;
  update(scanId: string, data: ScanUpdate): Promise<ScanDto>;
}

export interface TokenRepository {
  upsertByMint(mintAddress: string, data?: Partial<Omit<TokenDto, 'mintAddress'>>): Promise<TokenDto>;
  findByMint(mintAddress: string): Promise<TokenDto | null>;
}

export interface ReportRepository {
  createWithFindings(report: ScanReport): Promise<void>;
  findByScanId(scanId: string): Promise<ScanReport | null>;
  recordProviderRun(input: ProviderRunInput): Promise<void>;
}

export interface JobRepository {
  claimNext(workerId: string): Promise<JobDto | null>;
  complete(jobId: string): Promise<void>;
  /** Returns 'waiting' if scheduled for retry, 'failed' if attempts exhausted. */
  fail(jobId: string, errorMessage: string, retryAfterMs: number): Promise<'waiting' | 'failed'>;
  requeueStale(staleBefore: Date): Promise<number>;
}

export interface UserRepository {
  upsertTelegramAccount(input: {
    telegramUserId: bigint;
    username?: string;
    firstName?: string;
    lastChatId?: bigint;
  }): Promise<TelegramAccountDto>;
  findTelegramAccountById(id: string): Promise<TelegramAccountDto | null>;
  findTelegramAccountByUserId(userId: string): Promise<TelegramAccountDto | null>;
  /** Creates a User for the account if needed and links both ways. */
  ensureUserForTelegramAccount(telegramAccountId: string): Promise<string>;
  scanCompletedNotificationsEnabled(userId: string): Promise<boolean>;
  /** False when this update was already processed (idempotency). */
  tryRecordTelegramUpdate(updateId: bigint): Promise<boolean>;
}

export interface NotificationRepository {
  createIfAbsent(input: { scanId: string; telegramAccountId: string; chatId: bigint; type: string }): Promise<boolean>;
  claimNext(): Promise<NotificationDto | null>;
  markSent(notificationId: string): Promise<void>;
  markFailed(notificationId: string, errorMessage: string, exhausted: boolean): Promise<void>;
}
