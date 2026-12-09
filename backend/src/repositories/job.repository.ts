import type { PrismaClient } from '@prisma/client';
import type { JobDto, JobRepository } from './repository.types.js';

interface JobRow {
  id: string;
  scanId: string;
  kind: string;
  status: JobDto['status'];
  attempts: number;
  maxAttempts: number;
  priority: number;
  payload: JobDto['payload'];
  runAfter: Date;
}

function toJobDto(row: JobRow): JobDto {
  return {
    id: row.id,
    scanId: row.scanId,
    kind: row.kind,
    status: row.status,
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
    priority: row.priority,
    payload: row.payload,
    runAfter: row.runAfter,
  };
}

/**
 * PostgreSQL-backed job queue (Stage 1 replaces the in-memory mock queue).
 * Claims use SELECT ... FOR UPDATE SKIP LOCKED inside an UPDATE so two
 * workers can never claim the same job. Redis is deferred until scale
 * justifies it (cost-control requirement).
 */
export class PrismaJobRepository implements JobRepository {
  constructor(private readonly db: PrismaClient) {}

  async claimNext(workerId: string): Promise<JobDto | null> {
    const rows = await this.db.$queryRaw<JobRow[]>`
      UPDATE "Job"
      SET status = 'active',
          "lockedBy" = ${workerId},
          "lockedAt" = NOW(),
          attempts = attempts + 1,
          "updatedAt" = NOW()
      WHERE id = (
        SELECT id FROM "Job"
        WHERE status = 'waiting' AND "runAfter" <= NOW()
        ORDER BY priority DESC, "createdAt" ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, "scanId", kind, status, attempts, "maxAttempts", priority, payload, "runAfter"
    `;
    return rows.length ? toJobDto(rows[0] as JobRow) : null;
  }

  async complete(jobId: string): Promise<void> {
    await this.db.job.update({
      where: { id: jobId },
      data: { status: 'completed', lockedBy: null, lockedAt: null },
    });
  }

  async fail(
    jobId: string,
    errorMessage: string,
    retryAfterMs: number
  ): Promise<'waiting' | 'failed'> {
    const job = await this.db.job.findUnique({ where: { id: jobId } });
    if (!job) return 'failed';

    if (job.attempts >= job.maxAttempts) {
      await this.db.job.update({
        where: { id: jobId },
        data: { status: 'failed', lastError: errorMessage, lockedBy: null, lockedAt: null },
      });
      return 'failed';
    }

    await this.db.job.update({
      where: { id: jobId },
      data: {
        status: 'waiting',
        lastError: errorMessage,
        lockedBy: null,
        lockedAt: null,
        runAfter: new Date(Date.now() + retryAfterMs),
      },
    });
    return 'waiting';
  }

  async requeueStale(staleBefore: Date): Promise<number> {
    const stale = await this.db.job.findMany({
      where: { status: 'active', lockedAt: { lt: staleBefore } },
      select: { id: true, attempts: true, maxAttempts: true },
    });
    let requeued = 0;
    for (const job of stale) {
      const exhausted = job.attempts >= job.maxAttempts;
      await this.db.job.update({
        where: { id: job.id },
        data: {
          status: exhausted ? 'failed' : 'waiting',
          lockedBy: null,
          lockedAt: null,
          ...(exhausted ? { lastError: 'Job timed out (stale lock reaped)' } : {}),
        },
      });
      if (!exhausted) requeued++;
    }
    return requeued;
  }
}
