import {
  aiInvestigationContentSchema,
  type AiInvestigationContent,
  type ReportEvidenceFact,
} from './ai-explanation.service.js';
import type { AiReportDto, ScanObservationDto } from '../repositories/repository.types.js';
import type { AiReportResponse } from './investigation.service.js';

export function toAiReportResponse(record: AiReportDto): AiReportResponse {
  let content: AiInvestigationContent | undefined;
  if (record.content) {
    const parsed = aiInvestigationContentSchema.safeParse(record.content);
    if (parsed.success) content = parsed.data;
  }
  return {
    scanId: record.scanId,
    status: record.status,
    version: record.version,
    model: record.model,
    promptVersion: record.promptVersion,
    generatedAt: record.generatedAt?.toISOString(),
    content,
    errorCode: record.errorCode,
  };
}

export function toAiEvidenceFacts(observations: ScanObservationDto[]): ReportEvidenceFact[] {
  return observations.map((observation) => ({
    evidenceRef: `${observation.kind}:${observation.provider}`,
    category: observation.kind,
    source: observation.provider,
    observedAt: observation.observedAt.toISOString(),
    value: summarizeObservation(observation.kind, observation.data),
  }));
}

function summarizeObservation(kind: string, value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  if (kind === 'pools') {
    return value.slice(0, 10).map((pool) => selectFields(pool, [
      'poolAddress', 'dex', 'name', 'liquidityUsd', 'volume24hUsd',
      'volume1hUsd', 'priceChange24h', 'createdAt',
    ]));
  }
  if (kind === 'holders') {
    return value.slice(0, 10).map((holder) => selectFields(holder, [
      'rank', 'amount', 'percentage', 'isContract', 'accountClassification',
    ]));
  }
  if (kind === 'trades') {
    const trades = value as Array<Record<string, unknown>>;
    const knownVolumes = trades.flatMap((trade) =>
      typeof trade.amountUsd === 'number' && Number.isFinite(trade.amountUsd) ? [trade.amountUsd] : []
    );
    return {
      observedTradeCount: trades.length,
      knownVolumeUsd: knownVolumes.reduce((sum, volume) => sum + volume, 0),
      tradesWithKnownVolume: knownVolumes.length,
      buyCount: trades.filter((trade) => trade.side === 'buy').length,
      sellCount: trades.filter((trade) => trade.side === 'sell').length,
    };
  }
  if (kind === 'ohlcv') {
    return {
      barCount: value.length,
      firstObservedBar: value[0],
      lastObservedBar: value.at(-1),
    };
  }
  return value.slice(0, 10);
}

function selectFields(value: unknown, fields: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  return Object.fromEntries(fields.flatMap((field) =>
    record[field] === undefined ? [] : [[field, record[field]]]
  ));
}
