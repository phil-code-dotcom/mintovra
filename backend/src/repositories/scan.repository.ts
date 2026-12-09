import type { Prisma, PrismaClient, Scan } from '@prisma/client';
import type {
  ScanDto, ScanRepository, ScanListFilter, CreateScanInput, ScanUpdate,
  TokenDto, TokenRepository,
} from './repository.types.js';

function toScanDto(row: Scan): ScanDto {
  return {
    scanId: row.scanId,
    mintAddress: row.mintAddress,
    status: row.status,
    depth: row.depth,
    priority: row.priority,
    visibility: row.visibility,
    ownerUserId: row.ownerUserId,
    progress: (row.progress as unknown as ScanDto['progress']) ?? undefined,
    error: (row.error as unknown as ScanDto['error']) ?? undefined,
    riskIndicator: row.riskIndicator,
    findingCount: row.findingCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    completedAt: row.completedAt,
  };
}

function accessWhere(accessUserId?: string) {
  return accessUserId
    ? { OR: [{ visibility: 'public' as const }, { ownerUserId: accessUserId }] }
    : { visibility: 'public' as const };
}

export class PrismaScanRepository implements ScanRepository {
  constructor(private readonly db: PrismaClient) {}

  async createWithJob(
    scan: CreateScanInput,
    job: { priority: number; maxAttempts: number }
  ): Promise<ScanDto> {
    return this.db.$transaction(async (tx) => {
      const token = await tx.token.upsert({
        where: { mintAddress: scan.mintAddress },
        create: { mintAddress: scan.mintAddress },
        update: {},
      });
      const created = await tx.scan.create({
        data: {
          scanId: scan.scanId,
          mintAddress: scan.mintAddress,
          tokenId: token.id,
          depth: scan.depth,
          priority: scan.priority,
          visibility: scan.visibility,
          ownerUserId: scan.ownerUserId,
          progress: scan.progress as unknown as Prisma.InputJsonValue,
        },
      });
      await tx.job.create({
        data: {
          scanId: scan.scanId,
          priority: job.priority,
          maxAttempts: job.maxAttempts,
          payload: {
            scanId: scan.scanId,
            mintAddress: scan.mintAddress,
            depth: scan.depth,
          },
        },
      });
      return toScanDto(created);
    });
  }

  async findByScanId(scanId: string): Promise<ScanDto | null> {
    const row = await this.db.scan.findUnique({ where: { scanId } });
    return row ? toScanDto(row) : null;
  }

  async findMany(filter: ScanListFilter): Promise<{ items: ScanDto[]; total: number }> {
    const where = {
      ...accessWhere(filter.accessUserId),
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(filter.mintAddress ? { mintAddress: filter.mintAddress } : {}),
    };
    const [items, total] = await this.db.$transaction([
      this.db.scan.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: filter.skip,
        take: filter.take,
      }),
      this.db.scan.count({ where }),
    ]);
    return { items: items.map(toScanDto), total };
  }

  async findLatestByMint(mintAddress: string, accessUserId?: string): Promise<ScanDto | null> {
    const row = await this.db.scan.findFirst({
      where: { mintAddress, ...accessWhere(accessUserId) },
      orderBy: { createdAt: 'desc' },
    });
    return row ? toScanDto(row) : null;
  }

  async update(scanId: string, data: ScanUpdate): Promise<ScanDto> {
    const row = await this.db.scan.update({
      where: { scanId },
      data: {
        ...(data.status ? { status: data.status } : {}),
        ...(data.progress ? { progress: data.progress as unknown as Prisma.InputJsonValue } : {}),
        ...(data.error !== undefined ? { error: (data.error as unknown as Prisma.InputJsonValue) ?? undefined } : {}),
        ...(data.completedAt !== undefined ? { completedAt: data.completedAt } : {}),
        ...(data.riskIndicator !== undefined ? { riskIndicator: (data.riskIndicator as never) ?? undefined } : {}),
        ...(data.findingCount !== undefined ? { findingCount: data.findingCount } : {}),
      },
    });
    return toScanDto(row);
  }
}

export class PrismaTokenRepository implements TokenRepository {
  constructor(private readonly db: PrismaClient) {}

  async upsertByMint(
    mintAddress: string,
    data: Partial<Omit<TokenDto, 'mintAddress'>> = {}
  ): Promise<TokenDto> {
    const row = await this.db.token.upsert({
      where: { mintAddress },
      create: { mintAddress, ...data },
      update: data,
    });
    return {
      mintAddress: row.mintAddress,
      name: row.name,
      symbol: row.symbol,
      decimals: row.decimals,
      supply: row.supply,
    };
  }

  async findByMint(mintAddress: string): Promise<TokenDto | null> {
    const row = await this.db.token.findUnique({ where: { mintAddress } });
    if (!row) return null;
    return {
      mintAddress: row.mintAddress,
      name: row.name,
      symbol: row.symbol,
      decimals: row.decimals,
      supply: row.supply,
    };
  }
}
