import { z } from 'zod';
import { validateMintAddress } from '../utils/solana.js';

export const tokenParamsSchema = z.object({
  mint: z.string().refine(validateMintAddress, 'Invalid Solana mint address'),
});

export type TokenParams = z.infer<typeof tokenParamsSchema>;

export const tokenOverviewSchema = z.object({
  mint: z.string(),
  name: z.string().optional(),
  symbol: z.string().optional(),
  decimals: z.number().int().optional(),
  supply: z.string().optional(),
  lastScanAt: z.string().datetime().optional(),
  latestScanStatus: z.enum(['queued', 'collecting', 'analyzing', 'generating_report', 'completed', 'partial', 'failed', 'none']).optional(),
  riskIndicator: z.enum(['low', 'medium', 'high', 'unknown']).optional(),
  dataCompleteness: z.number().min(0).max(1).optional(),
});

export type TokenOverview = z.infer<typeof tokenOverviewSchema>;

export const scanHistoryQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type ScanHistoryQuery = z.infer<typeof scanHistoryQuerySchema>;

export const scanHistoryItemSchema = z.object({
  scanId: z.string(),
  status: z.enum(['queued', 'collecting', 'analyzing', 'generating_report', 'completed', 'partial', 'failed']),
  depth: z.enum(['quick', 'standard', 'deep']),
  createdAt: z.string().datetime(),
  completedAt: z.string().datetime().optional(),
  riskIndicator: z.enum(['low', 'medium', 'high', 'unknown']).optional(),
  findingCount: z.number().int().nonnegative(),
});

export type ScanHistoryItem = z.infer<typeof scanHistoryItemSchema>;

export const scanHistoryResponseSchema = z.object({
  mint: z.string(),
  scans: z.array(scanHistoryItemSchema),
  pagination: z.object({
    page: z.number(),
    limit: z.number(),
    total: z.number(),
    totalPages: z.number(),
  }),
});

export type ScanHistoryResponse = z.infer<typeof scanHistoryResponseSchema>;

// JSON Schema converters for Fastify
export const tokenParamsJsonSchema = {
  type: 'object',
  required: ['mint'],
  properties: {
    mint: { type: 'string', pattern: '^[1-9A-HJ-NP-Za-km-z]{32,44}$' },
  },
};

export const tokenOverviewJsonSchema = {
  type: 'object',
  properties: {
    mint: { type: 'string' },
    name: { type: 'string' },
    symbol: { type: 'string' },
    decimals: { type: 'integer' },
    supply: { type: 'string' },
    lastScanAt: { type: 'string', format: 'date-time' },
    latestScanStatus: { type: 'string', enum: ['queued', 'collecting', 'analyzing', 'generating_report', 'completed', 'partial', 'failed', 'none'] },
    riskIndicator: { type: 'string', enum: ['low', 'medium', 'high', 'unknown'] },
    dataCompleteness: { type: 'number', minimum: 0, maximum: 1 },
  },
};

export const scanHistoryQueryJsonSchema = {
  type: 'object',
  properties: {
    page: { type: 'integer', minimum: 1, default: 1 },
    limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
  },
};

export const scanHistoryItemJsonSchema = {
  type: 'object',
  properties: {
    scanId: { type: 'string' },
    status: { type: 'string', enum: ['queued', 'collecting', 'analyzing', 'generating_report', 'completed', 'partial', 'failed'] },
    depth: { type: 'string', enum: ['quick', 'standard', 'deep'] },
    createdAt: { type: 'string', format: 'date-time' },
    completedAt: { type: 'string', format: 'date-time' },
    riskIndicator: { type: 'string', enum: ['low', 'medium', 'high', 'unknown'] },
    findingCount: { type: 'integer', minimum: 0 },
  },
};

export const scanHistoryResponseJsonSchema = {
  type: 'object',
  properties: {
    mint: { type: 'string' },
    scans: { type: 'array', items: scanHistoryItemJsonSchema },
    pagination: {
      type: 'object',
      properties: {
        page: { type: 'integer' },
        limit: { type: 'integer' },
        total: { type: 'integer' },
        totalPages: { type: 'integer' },
      },
    },
  },
};