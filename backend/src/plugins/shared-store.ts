import { FastifyInstance } from 'fastify';

export interface MockDb {
  scan: {
    create: (data: { data: Record<string, unknown> }) => Promise<{ id: string } & Record<string, unknown>>;
    findUnique: (where: { where: Record<string, unknown> }) => Promise<Record<string, unknown> | null>;
    findMany: (options?: Record<string, unknown>) => Promise<Record<string, unknown>[]>;
    update: (options: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  };
  providerRun: {
    create: (data: { data: Record<string, unknown> }) => Promise<{ id: string } & Record<string, unknown>>;
    findMany: (options?: Record<string, unknown>) => Promise<Record<string, unknown>[]>;
  };
  finding: {
    createMany: (data: { data: unknown[] }) => Promise<unknown>;
    findMany: (options?: Record<string, unknown>) => Promise<Record<string, unknown>[]>;
  };
  report: {
    create: (data: { data: Record<string, unknown> }) => Promise<{ id: string } & Record<string, unknown>>;
    findUnique: (where: { where: Record<string, unknown> }) => Promise<Record<string, unknown> | null>;
  };
}

export interface MockQueue {
  name: string;
  add: (name: string, data: unknown, opts?: Record<string, unknown>) => Promise<{ id: string; name: string; data: unknown; opts?: Record<string, unknown> }>;
  getJob: (id: string) => Promise<Record<string, unknown> | undefined>;
  getJobs: (statuses: string[]) => Promise<Record<string, unknown>[]>;
  close: () => Promise<void>;
}

// Global store for sharing across Fastify encapsulation contexts
const globalStore = {
  db: null as MockDb | null,
  queue: null as MockQueue | null,
};

export function setDb(db: MockDb) {
  globalStore.db = db;
}

export function getDb(fastify: FastifyInstance): MockDb {
  if (globalStore.db) return globalStore.db;
  throw new Error('Database not initialized');
}

export function setQueue(queue: MockQueue) {
  globalStore.queue = queue;
}

export function getQueue(fastify: FastifyInstance): MockQueue {
  if (globalStore.queue) return globalStore.queue;
  throw new Error('Queue not initialized');
}

// Also attach to fastify instance for convenience
export function attachToFastify(fastify: FastifyInstance) {
  Object.defineProperty(fastify, 'db', {
    get() { return getDb(fastify); },
    configurable: true,
  });
  Object.defineProperty(fastify, 'queue', {
    get() { return getQueue(fastify); },
    configurable: true,
  });
}

declare module 'fastify' {
  interface FastifyInstance {
    db: MockDb;
    queue: MockQueue;
  }
}