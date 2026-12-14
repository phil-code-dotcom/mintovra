import { describe, expect, it } from 'vitest';
import {
  runAllAnalyzers, calculateRiskIndicator, type AnalysisContext,
} from './market.analyzer.js';

const MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyEXTt1';

describe('analyzers (determinism + unavailable-data honesty)', () => {
  it('emits info findings (never safety conclusions) when no data exists', () => {
    const findings = runAllAnalyzers({ mint: MINT } satisfies AnalysisContext);
    const codes = findings.map((f) => f.code);
    expect(codes).toContain('MARKET_DATA_UNAVAILABLE');
    expect(codes).toContain('HOLDER_DATA_UNAVAILABLE');
    expect(codes).toContain('TOKEN_CONTROLS_UNAVAILABLE');
    expect(codes).toContain('CREATOR_UNAVAILABLE');
    expect(findings.every((f) => f.severity === 'info')).toBe(true);
  });

  it('is deterministic for the same context', () => {
    const ctx: AnalysisContext = {
      mint: MINT,
      marketSnapshot: {
        mint: MINT, poolAddress: 'pool1', priceUsd: 1, liquidityUsd: 500,
        volume24hUsd: 100, volume1hUsd: 10, priceChange1h: 0, priceChange6h: 0,
        priceChange12h: 0, priceChange24h: 0, fdvUsd: null, marketCapUsd: null,
        observedAt: new Date().toISOString(), source: 'coingecko',
      },
    };
    const a = runAllAnalyzers(ctx).map((f) => f.code);
    const b = runAllAnalyzers(ctx).map((f) => f.code);
    expect(a).toEqual(b);
    expect(a).toContain('LIQUIDITY_VERY_LOW');
  });

  it('maps finding severities to risk indicators', () => {
    const base = {
      category: 'market',
      confidence: 0.9,
      title: 't',
      description: 'd',
      measuredValue: null,
      verificationStatus: 'provider_reported' as const,
      evidence: [],
      limitations: [],
      observedAt: new Date().toISOString(),
      sourceRefs: [],
    };
    expect(calculateRiskIndicator([])).toBe('unknown');
    expect(calculateRiskIndicator([{ ...base, code: 'X', severity: 'info' }])).toBe('unknown');
    expect(calculateRiskIndicator([{ ...base, code: 'Z', severity: 'low' }])).toBe('low');
    expect(calculateRiskIndicator([{ ...base, code: 'Y', severity: 'high' }])).toBe('high');
  });

  it('attributes RugCheck fallback holders to RugCheck', () => {
    const findings = runAllAnalyzers({
      mint: MINT,
      holders: [{
        wallet: 'holder1',
        tokenAccount: null,
        ownerAddress: null,
        amount: '100',
        percentage: 33,
        rank: 1,
        isContract: null,
        accountClassification: 'unknown',
        source: 'rugcheck',
      }],
    });

    const holderFinding = findings.find((finding) => finding.code === 'HOLDER_CONCENTRATION_HIGH');
    expect(holderFinding?.evidence[0]?.source).toBe('rugcheck');
  });

  it('does not claim top-10 concentration when fewer than ten holders are observed', () => {
    const findings = runAllAnalyzers({
      mint: MINT,
      holders: Array.from({ length: 9 }, (_, index) => ({
        wallet: `holder_${index}`,
        tokenAccount: null,
        ownerAddress: null,
        amount: '100',
        percentage: 10,
        rank: index + 1,
        isContract: null,
        accountClassification: 'unknown' as const,
        source: 'coingecko',
      })),
    });

    expect(findings.some((finding) => finding.code === 'TOP10_HOLDER_CONCENTRATION')).toBe(false);
  });
});
