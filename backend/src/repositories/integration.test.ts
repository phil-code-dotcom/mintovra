import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { PrismaScanRepository } from './scan.repository.js';
import { PrismaJobRepository } from './job.repository.js';

/**
 * Integration tests against a REAL PostgreSQL database (spec §10).
 * Skipped unless TEST_DATABASE_URL is set. Setup:
 *   createdb mintovra_test
 *   DATABASE_URL=postgresql://postgres@127.0.0.1:5433/mintovra_test \
 *     npx prisma migrate deploy
 *   TEST_DATABASE_URL=... npm test
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

describeIfDb('Prisma repositories (integration)', () => {
  let prisma: PrismaClient;
  let scans: PrismaScanRepository;
  let jobs: PrismaJobRepository;
  const scanId = `scan_integration_${Date.now()}`;

  beforeAll(() => {
    prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    scans = new PrismaScanRepository(prisma);
    jobs = new PrismaJobRepository(prisma);
  });

  afterAll(async () => {
    await prisma.scan.deleteMany({ where: { scanId } }).catch(() => undefined);
    await prisma.$disconnect();
  });

  it('creates scan+job atomically, claims the job once, and persists updates', async () => {
    const created = await scans.createWithJob(
      {
        scanId,
        mintAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyEXTt1',
        depth: 'standard',
        priority: false,
        visibility: 'public',
        ownerUserId: null,
        progress: { stage: 'queued', providersCompleted: 0, providersTotal: 6 },
      },
      { priority: 0, maxAttempts: 3 }
    );
    expect(created.status).toBe('queued');

    const found = await scans.findByScanId(scanId);
    expect(found?.mintAddress).toContain('EPjFW');

    const claimed = await jobs.claimNext('test-worker');
    expect(claimed?.scanId).toBe(scanId);
    expect(claimed?.attempts).toBe(1);

    // Second claim must not return the same (now active) job.
    const second = await jobs.claimNext('test-worker-2');
    expect(second?.scanId).not.toBe(scanId);

    await scans.update(scanId, { status: 'partial', completedAt: new Date() });
    const updated = await scans.findByScanId(scanId);
    expect(updated?.status).toBe('partial');

    await jobs.complete(claimed!.id);
  });
});
