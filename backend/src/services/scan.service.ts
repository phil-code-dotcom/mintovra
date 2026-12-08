import { FastifyInstance } from 'fastify';
import { validateMintAddress } from '../utils/solana.js';
import { ValidationError, NotFoundError } from '../utils/errors.js';
import {
  CreateScanRequest,
  ScanStatus,
  ScanResponse,
  ScanListQuery,
  ScanListResponse,
} from '../schemas/scan.schema.js';
import { getDb, getQueue, MockDb, MockQueue } from '../plugins/shared-store.js';

export type { ScanStatus };

export interface ScanCreateInput {
  mintAddress: string;
  depth: 'quick' | 'standard' | 'deep';
  priority: boolean;
}

export interface ScanRecord {
  scanId: string;
  mintAddress: string;
  status: ScanStatus;
  depth: 'quick' | 'standard' | 'deep';
  priority: boolean;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
  progress?: {
    stage: string;
    providersCompleted: number;
    providersTotal: number;
    currentProvider?: string;
  };
  error?: { code: string; message: string };
  [key: string]: unknown;
}

function toScanRecord(data: Record<string, unknown>): ScanRecord {
  return {
    scanId: data.scanId as string,
    mintAddress: data.mintAddress as string,
    status: data.status as ScanStatus,
    depth: data.depth as 'quick' | 'standard' | 'deep',
    priority: data.priority as boolean,
    createdAt: data.createdAt as Date,
    updatedAt: data.updatedAt as Date,
    completedAt: data.completedAt as Date | null,
    progress: data.progress as ScanRecord['progress'],
    error: data.error as ScanRecord['error'],
  };
}

export class ScanService {
  private db: MockDb;
  private queue: MockQueue;

  constructor(private readonly fastify: FastifyInstance) {
    this.db = getDb(fastify);
    this.queue = getQueue(fastify);
  }

  async createScan(input: ScanCreateInput): Promise<ScanRecord> {
    validateMintAddress(input.mintAddress);

    const scanId = `scan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = new Date();

    const scan: ScanRecord = {
      scanId,
      mintAddress: input.mintAddress,
      status: 'queued',
      depth: input.depth,
      priority: input.priority,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      progress: {
        stage: 'queued',
        providersCompleted: 0,
        providersTotal: 3,
      },
    };

    await this.db.scan.create({
      data: scan as Record<string, unknown>,
    });

    await this.queue.add('process-scan', {
      scanId,
      mintAddress: input.mintAddress,
      depth: input.depth,
    }, {
      priority: input.priority ? 10 : 0,
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    });

    return scan;
  }

  async getScan(scanId: string): Promise<ScanRecord> {
    const scan = await this.db.scan.findUnique({
      where: { scanId },
    });

    if (!scan) {
      throw new NotFoundError('Scan', scanId);
    }

    return toScanRecord(scan as Record<string, unknown>);
  }

  async listScans(query: ScanListQuery): Promise<ScanListResponse> {
    const scans = await this.db.scan.findMany();

    const filtered = scans.filter((scan: Record<string, unknown>) => {
      if (query.status && scan.status !== query.status) return false;
      if (query.mintAddress && scan.mintAddress !== query.mintAddress) return false;
      return true;
    });

    const total = filtered.length;
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const start = (page - 1) * limit;
    const paginated = filtered.slice(start, start + limit);

    return {
      scans: paginated.map(s => this.toResponse(toScanRecord(s))),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async updateScanStatus(
    scanId: string,
    status: ScanStatus,
    updates: Partial<ScanRecord> = {}
  ): Promise<ScanRecord> {
    const scan = await this.getScan(scanId);

    const updated: ScanRecord = {
      ...scan,
      status,
      updatedAt: new Date(),
      ...updates,
    };

    if (status === 'completed' || status === 'partial' || status === 'failed') {
      updated.completedAt = new Date();
    }

    await this.db.scan.update({
      where: { scanId },
      data: updated as Record<string, unknown>,
    });

    return updated;
  }

  async recordProviderRun(
    scanId: string,
    provider: string,
    status: 'success' | 'error' | 'unavailable',
    data?: unknown,
    error?: { code: string; message: string }
  ): Promise<void> {
    await this.db.providerRun.create({
      data: {
        scanId,
        provider,
        status,
        data,
        error,
        fetchedAt: new Date(),
      },
    });
  }

  toResponse(scan: ScanRecord): ScanResponse {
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
}