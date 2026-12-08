import { z } from 'zod';
import { validateMintAddress } from '../utils/solana.js';

export const createScanRequestSchema = z.object({
  mintAddress: z.string().refine(validateMintAddress, 'Invalid Solana mint address'),
  depth: z.enum(['quick', 'standard', 'deep']).optional().default('standard'),
  priority: z.boolean().optional().default(false),
});

export type CreateScanRequest = z.infer<typeof createScanRequestSchema>;

export const scanStatusSchema = z.enum([
  'queued',
  'collecting',
  'analyzing',
  'generating_report',
  'completed',
  'partial',
  'failed',
]);

export type ScanStatus = z.infer<typeof scanStatusSchema>;

export const scanProgressSchema = z.object({
  stage: z.string(),
  providersCompleted: z.number(),
  providersTotal: z.number(),
  currentProvider: z.string().optional(),
});

export const scanErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
});

export const scanResponseSchema = z.object({
  scanId: z.string(),
  status: scanStatusSchema,
  mintAddress: z.string(),
  depth: z.enum(['quick', 'standard', 'deep']),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
  progress: scanProgressSchema.optional(),
  error: scanErrorSchema.optional(),
});

export type ScanResponse = z.infer<typeof scanResponseSchema>;

export const scanListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: scanStatusSchema.optional(),
  mintAddress: z.string().optional(),
});

export type ScanListQuery = z.infer<typeof scanListQuerySchema>;

export const scanListResponseSchema = z.object({
  scans: z.array(scanResponseSchema),
  pagination: z.object({
    page: z.number(),
    limit: z.number(),
    total: z.number(),
    totalPages: z.number(),
  }),
});

export type ScanListResponse = z.infer<typeof scanListResponseSchema>;

// JSON Schema converters for Fastify
export const createScanRequestJsonSchema = {
  type: 'object',
  required: ['mintAddress'],
  properties: {
    mintAddress: { type: 'string', pattern: '^[1-9A-HJ-NP-Za-km-z]{32,44}$' },
    depth: { type: 'string', enum: ['quick', 'standard', 'deep'], default: 'standard' },
    priority: { type: 'boolean', default: false },
  },
};

export const scanProgressJsonSchema = {
  type: 'object',
  properties: {
    stage: { type: 'string' },
    providersCompleted: { type: 'number' },
    providersTotal: { type: 'number' },
    currentProvider: { type: 'string' },
  },
};

export const scanErrorJsonSchema = {
  type: 'object',
  properties: {
    code: { type: 'string' },
    message: { type: 'string' },
  },
};

export const scanResponseJsonSchema = {
  type: 'object',
  properties: {
    scanId: { type: 'string' },
    status: { type: 'string', enum: ['queued', 'collecting', 'analyzing', 'generating_report', 'completed', 'partial', 'failed'] },
    mintAddress: { type: 'string' },
    depth: { type: 'string', enum: ['quick', 'standard', 'deep'] },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
    completedAt: { type: 'string', format: 'date-time' },
    progress: scanProgressJsonSchema,
    error: scanErrorJsonSchema,
  },
};

export const scanListQueryJsonSchema = {
  type: 'object',
  properties: {
    page: { type: 'integer', minimum: 1, default: 1 },
    limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
    status: { type: 'string', enum: ['queued', 'collecting', 'analyzing', 'generating_report', 'completed', 'partial', 'failed'] },
    mintAddress: { type: 'string' },
  },
};

export const scanListResponseJsonSchema = {
  type: 'object',
  properties: {
    scans: { type: 'array', items: scanResponseJsonSchema },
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