import { z } from 'zod'

export const mintAddressSchema = z
  .string()
  .trim()
  .regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'Enter a valid Solana mint address')

export const scanStatusSchema = z.enum([
  'queued',
  'collecting',
  'analyzing',
  'generating_report',
  'completed',
  'partial',
  'failed',
])

export type ScanStatus = z.infer<typeof scanStatusSchema>

export const createScanResponseSchema = z.object({
  scanId: z.string(),
  status: z.literal('queued'),
  mintAddress: z.string(),
  createdAt: z.string(),
})

export type CreateScanResponse = z.infer<typeof createScanResponseSchema>

export const scanResponseSchema = z.object({
  scanId: z.string(),
  status: scanStatusSchema,
  mintAddress: z.string(),
  depth: z.enum(['quick', 'standard', 'deep']).optional(),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
  completedAt: z.string().optional(),
  progress: z.object({
    stage: z.string(),
    providersCompleted: z.number(),
    providersTotal: z.number(),
    currentProvider: z.string().optional(),
  }).optional(),
  error: z.object({ code: z.string(), message: z.string() }).optional(),
})

export type ScanResponse = z.infer<typeof scanResponseSchema>

export const scanListSchema = z.object({
  scans: z.array(scanResponseSchema),
  pagination: z.object({
    page: z.number(),
    limit: z.number(),
    total: z.number(),
    totalPages: z.number(),
  }),
})

export type ScanList = z.infer<typeof scanListSchema>

export const reportSchema = z.object({
  reportId: z.string(),
  scanId: z.string(),
  mintAddress: z.string(),
  status: z.enum(['completed', 'partial']),
  generatedAt: z.string(),
  rulesetVersion: z.string(),
  summary: z.object({
    riskIndicator: z.enum(['low', 'medium', 'high', 'unknown']),
    dataCompleteness: z.number(),
    findingCounts: z.object({
      high: z.number(),
      medium: z.number(),
      low: z.number(),
      info: z.number(),
    }),
  }),
  findings: z.array(z.object({
    code: z.string(),
    category: z.string(),
    severity: z.enum(['info', 'low', 'medium', 'high']),
    confidence: z.number(),
    title: z.string(),
    description: z.string(),
    evidence: z.array(z.record(z.string(), z.unknown())),
    limitations: z.array(z.string()),
    observedAt: z.string().optional(),
    sourceRefs: z.array(z.string()).optional(),
  })),
  coverage: z.object({
    market: z.boolean(),
    holders: z.boolean(),
    tokenControls: z.boolean(),
    creator: z.boolean(),
    walletRelationships: z.boolean(),
  }),
})

export type Report = z.infer<typeof reportSchema>

export const reportExplanationSchema = z.object({
  scanId: z.string(),
  mintAddress: z.string(),
  answer: z.string(),
  citations: z.array(z.object({
    code: z.string(),
    severity: z.enum(['info', 'low', 'medium', 'high']),
    title: z.string(),
    evidence: z.array(z.record(z.string(), z.unknown())),
    limitations: z.array(z.string()),
  })),
})

export type ReportExplanation = z.infer<typeof reportExplanationSchema>
