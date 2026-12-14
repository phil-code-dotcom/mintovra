import { z } from 'zod'
import {
  createScanResponseSchema,
  aiReportSchema,
  analyticsSchema,
  reportSchema,
  reportExplanationSchema,
  scanListSchema,
  scanResponseSchema,
  type CreateScanResponse,
  type AiReport,
  type Analytics,
  type Report,
  type ReportExplanation,
  type ScanList,
  type ScanResponse,
} from './types'

const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')

export class ApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(
    message: string,
    status: number,
    code?: string,
  ) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function request<T>(path: string, options: RequestInit, schema: z.ZodType<T>): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers },
    })
  } catch {
    throw new ApiError('Unable to reach the investigation service.', 0, 'NETWORK_ERROR')
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new ApiError('The service returned an unreadable response.', response.status)
  }

  if (!response.ok) {
    const error = payload as { code?: string; message?: string }
    throw new ApiError(error.message ?? 'The request could not be completed.', response.status, error.code)
  }

  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    throw new ApiError('The service returned a response that could not be interpreted.', response.status, 'INVALID_RESPONSE')
  }
  return parsed.data
}

export async function createScan(mintAddress: string): Promise<CreateScanResponse> {
  return request('/api/v1/scans', {
    method: 'POST',
    body: JSON.stringify({ mintAddress, depth: 'standard', priority: false }),
  }, createScanResponseSchema)
}

export async function getScan(scanId: string): Promise<ScanResponse> {
  return request(`/api/v1/scans/${encodeURIComponent(scanId)}`, { method: 'GET' }, scanResponseSchema)
}

export async function listScans(page = 1, limit = 20): Promise<ScanList> {
  return request(`/api/v1/scans?page=${page}&limit=${limit}`, { method: 'GET' }, scanListSchema)
}

export async function getReport(scanId: string): Promise<Report | { pending: true; status: string; message: string }> {
  const response = await fetch(`${baseUrl}/api/v1/scans/${encodeURIComponent(scanId)}/report`, {
    headers: { 'Content-Type': 'application/json' },
  })
  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new ApiError('The service returned an unreadable response.', response.status)
  }
  if (response.status === 202) {
    const pending = payload as { status?: string; message?: string }
    return { pending: true, status: pending.status ?? 'unknown', message: pending.message ?? 'Report not yet ready' }
  }
  if (!response.ok) {
    const error = payload as { code?: string; message?: string }
    throw new ApiError(error.message ?? 'The report could not be loaded.', response.status, error.code)
  }
  const parsed = reportSchema.safeParse(payload)
  if (!parsed.success) {
    throw new ApiError('The report response could not be interpreted.', response.status, 'INVALID_RESPONSE')
  }
  return parsed.data
}

export async function askReportQuestion(scanId: string, question: string): Promise<ReportExplanation> {
  return request(`/api/v1/scans/${encodeURIComponent(scanId)}/ask`, {
    method: 'POST',
    body: JSON.stringify({ question }),
  }, reportExplanationSchema)
}

export async function requestAiReport(scanId: string, regenerate = false): Promise<AiReport> {
  return request(`/api/v1/scans/${encodeURIComponent(scanId)}/ai-report`, {
    method: 'POST',
    body: JSON.stringify({ regenerate }),
  }, aiReportSchema)
}

export async function getInvestigationAnalytics(scanId: string): Promise<Analytics> {
  return request(`/api/v1/scans/${encodeURIComponent(scanId)}/analytics`, {
    method: 'GET',
  }, analyticsSchema)
}
