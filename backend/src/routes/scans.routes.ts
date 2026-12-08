import { FastifyPluginAsync } from 'fastify';
import { ScansController } from '../controllers/scans.controller.js';
import { ScanService } from '../services/scan.service.js';
import {
  createScanRequestJsonSchema,
  scanResponseJsonSchema,
  scanListQueryJsonSchema,
  scanListResponseJsonSchema,
} from '../schemas/scan.schema.js';

const scansRoutes: FastifyPluginAsync = async (fastify) => {
  const scanService = new ScanService(fastify);
  const controller = new ScansController(scanService);

  fastify.post('/scans', {
    schema: {
      tags: ['Scans'],
      body: createScanRequestJsonSchema,
      response: {
        202: {
          type: 'object',
          properties: {
            scanId: { type: 'string' },
            status: { type: 'string', enum: ['queued'] },
            mintAddress: { type: 'string' },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        400: { $ref: 'errorResponse' },
        429: { $ref: 'errorResponse' },
      },
    },
  }, controller.createScan.bind(controller));

  fastify.get('/scans/:scanId', {
    schema: {
      tags: ['Scans'],
      params: {
        type: 'object',
        properties: {
          scanId: { type: 'string', pattern: '^scan_' },
        },
        required: ['scanId'],
      },
      response: {
        200: scanResponseJsonSchema,
        404: { $ref: 'errorResponse' },
      },
    },
  }, controller.getScan.bind(controller));

  fastify.get('/scans', {
    schema: {
      tags: ['Scans'],
      querystring: scanListQueryJsonSchema,
      response: {
        200: scanListResponseJsonSchema,
      },
    },
  }, controller.listScans.bind(controller));
};

export default scansRoutes;