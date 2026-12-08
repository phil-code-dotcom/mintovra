import { FastifyRequest, FastifyReply } from 'fastify';
import { ScanService } from '../services/scan.service.js';
import { CreateScanRequest, ScanListQuery } from '../schemas/scan.schema.js';
import { ValidationError } from '../utils/errors.js';

export class ScansController {
  constructor(private readonly scanService: ScanService) {}

  async createScan(
    request: FastifyRequest<{ Body: CreateScanRequest }>,
    reply: FastifyReply
  ): Promise<void> {
    const { mintAddress, depth = 'standard', priority = false } = request.body;

    const scan = await this.scanService.createScan({
      mintAddress,
      depth,
      priority,
    });

    return reply.code(202).send({
      scanId: scan.scanId,
      status: scan.status,
      mintAddress: scan.mintAddress,
      createdAt: scan.createdAt.toISOString(),
    });
  }

  async getScan(
    request: FastifyRequest<{ Params: { scanId: string } }>,
    reply: FastifyReply
  ): Promise<void> {
    const { scanId } = request.params;

    const scan = await this.scanService.getScan(scanId);
    const response = this.scanService['toResponse'](scan);

    return reply.send(response);
  }

  async listScans(
    request: FastifyRequest<{ Querystring: ScanListQuery }>,
    reply: FastifyReply
  ): Promise<void> {
    const query = request.query;
    const result = await this.scanService.listScans(query);
    return reply.send(result);
  }
}