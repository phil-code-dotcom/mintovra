import { FastifyPluginAsync, FastifyInstance } from 'fastify';
import { getEnv } from '../config/env.js';
import { setDb, attachToFastify, MockDb } from './shared-store.js';

function createMockDb(): MockDb {
  const scans = new Map<string, Record<string, unknown>>();
  const providerRuns = new Map<string, Record<string, unknown>>();
  const findings: Record<string, unknown>[] = [];
  const reports = new Map<string, Record<string, unknown>>();

  return {
    scan: {
      create: async ({ data }) => {
        const id = data.scanId as string;
        scans.set(id, data);
        return { id, ...data };
      },
      findUnique: async ({ where }) => {
        const scanId = where.scanId as string;
        return scans.get(scanId) || null;
      },
      findMany: async (options) => {
        let result = Array.from(scans.values());
        if (options?.where) {
          const where = options.where as Record<string, unknown>;
          if (where.mintAddress) {
            result = result.filter(s => s.mintAddress === where.mintAddress);
          }
          if (where.status) {
            result = result.filter(s => s.status === where.status);
          }
        }
        if (options?.orderBy) {
          const orderBy = options.orderBy as Record<string, string>;
          const field = Object.keys(orderBy)[0];
          const direction = orderBy[field];
          result.sort((a, b) => {
            const aVal = String(a[field] ?? '');
            const bVal = String(b[field] ?? '');
            if (direction === 'desc') return aVal < bVal ? 1 : -1;
            return aVal > bVal ? 1 : -1;
          });
        }
        if (options?.skip) {
          result = result.slice(options.skip as number);
        }
        if (options?.take) {
          result = result.slice(0, options.take as number);
        }
        return result;
      },
      update: async ({ where, data }) => {
        const scanId = where.scanId as string;
        const existing = scans.get(scanId);
        if (existing) {
          const updated = { ...existing, ...data };
          scans.set(scanId, updated);
          return updated;
        }
        return data;
      },
    },
    providerRun: {
      create: async ({ data }) => {
        const id = `run_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        const run = { id, ...data };
        providerRuns.set(id, run);
        return run;
      },
      findMany: async () => Array.from(providerRuns.values()),
    },
    finding: {
      createMany: async () => undefined,
      findMany: async () => findings,
    },
    report: {
      create: async ({ data }) => {
        const id = data.scanId ? `report_${data.scanId}` : `report_${Date.now()}`;
        reports.set(id, { id, ...data });
        return { id, ...data };
      },
      findUnique: async ({ where }) => {
        const scanId = where.scanId as string;
        const reportId = `report_${scanId}`;
        return reports.get(reportId) || null;
      },
    },
  };
}

const databasePlugin: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  const env = getEnv();

  if (!env.DATABASE_URL) {
    fastify.log.warn('DATABASE_URL not set, using mock database client');
  }

  const db = createMockDb();

  setDb(db);
  attachToFastify(fastify);

  fastify.log.info('Database plugin registered, db attached to global store');
};

export default databasePlugin;