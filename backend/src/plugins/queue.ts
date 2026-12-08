import { FastifyPluginAsync, FastifyInstance } from 'fastify';
import { getEnv } from '../config/env.js';
import { setQueue, attachToFastify, MockQueue } from './shared-store.js';

function createMockQueue(): MockQueue {
  const jobs = new Map<string, Record<string, unknown>>();
  let jobCounter = 0;

  return {
    name: 'scans',
    add: async (name, data, opts) => {
      jobCounter++;
      const jobId = `job_${Date.now()}_${jobCounter}`;
      const job = { name, data, opts, status: 'waiting' };
      jobs.set(jobId, job);
      return { id: jobId, name, data, opts };
    },
    getJob: async (id) => jobs.get(id),
    getJobs: async (statuses) => Array.from(jobs.values()).filter(j => statuses.includes(j.status as string)),
    close: async () => {},
  };
}

const queuePlugin: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  const env = getEnv();

  if (!env.REDIS_URL) {
    fastify.log.warn('REDIS_URL not set, using mock queue');
  }

  const queue = createMockQueue();

  setQueue(queue);
  attachToFastify(fastify);

  fastify.log.info('Queue plugin registered, queue attached to global store');
};

export default queuePlugin;