import { FastifyRequest, FastifyReply } from 'fastify';
import {
  InvestigationService,
  toScanResponse,
} from '../services/investigation.service.js';
import { CreateScanRequest, ScanListQuery } from '../schemas/scan.schema.js';

export class ScansController {
  constructor(private readonly investigation: InvestigationService) {}

  async createScan(
    request: FastifyRequest<{ Body: CreateScanRequest }>,
    reply: FastifyReply
  ): Promise<void> {
    const { mintAddress, depth = 'standard', priority = false } = request.body;

    const scan = await this.investigation.createInvestigation({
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

    const scan = await this.investigation.getInvestigation(scanId);
    return reply.send(toScanResponse(scan));
  }

  async listScans(
    request: FastifyRequest<{ Querystring: ScanListQuery }>,
    reply: FastifyReply
  ): Promise<void> {
    const result = await this.investigation.listInvestigations(request.query);
    return reply.send(result);
  }
}
