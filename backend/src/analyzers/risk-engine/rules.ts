import { Finding, AnalysisContext, calculateRiskIndicator, calculateDataCompleteness, hasMarketEvidence } from '../market.analyzer.js';

export interface RulesetVersion {
  version: string;
  description: string;
  rules: string[];
}

export const CURRENT_RULESET: RulesetVersion = {
  version: '1.0.0',
  description: 'Initial ruleset for market, holder, token control, creator, and wallet relationship analysis',
  rules: [
    'MARKET_DATA_UNAVAILABLE',
    'LIQUIDITY_VERY_LOW',
    'LIQUIDITY_LOW',
    'VOLUME_TO_LIQUIDITY_HIGH',
    'TRADER_CONCENTRATION_HIGH',
    'TOP_TRADER_DOMINANCE',
    'HOLDER_DATA_UNAVAILABLE',
    'HOLDER_CONCENTRATION_EXTREME',
    'HOLDER_CONCENTRATION_HIGH',
    'TOP10_HOLDER_CONCENTRATION',
    'CONTRACT_HOLDERS_DETECTED',
    'TOKEN_CONTROLS_UNAVAILABLE',
    'MINT_AUTHORITY_ACTIVE',
    'FREEZE_AUTHORITY_ACTIVE',
    'CREATOR_UNAVAILABLE',
    'CREATOR_HAS_RUGGED_LAUNCHES',
    'CREATOR_MULTIPLE_INACTIVE_LAUNCHES',
    'COMMON_FUNDER_DETECTED',
    'COORDINATED_TIMING_DETECTED',
  ],
};

export interface ScanReport {
  reportId: string;
  scanId: string;
  mintAddress: string;
  status: 'completed' | 'partial';
  generatedAt: string;
  rulesetVersion: string;
  summary: {
    riskIndicator: 'low' | 'medium' | 'high' | 'unknown';
    dataCompleteness: number;
    findingCounts: {
      high: number;
      medium: number;
      low: number;
      info: number;
    };
  };
  findings: Finding[];
  coverage: {
    market: boolean;
    holders: boolean;
    tokenControls: boolean;
    creator: boolean;
    walletRelationships: boolean;
  };
}

export function generateReport(
  scanId: string,
  mintAddress: string,
  ctx: AnalysisContext,
  findings: Finding[]
): ScanReport {
  const riskIndicator = calculateRiskIndicator(findings);
  const dataCompleteness = calculateDataCompleteness(ctx);

  const findingCounts = {
    high: findings.filter(f => f.severity === 'high').length,
    medium: findings.filter(f => f.severity === 'medium').length,
    low: findings.filter(f => f.severity === 'low').length,
    info: findings.filter(f => f.severity === 'info').length,
  };

  return {
    reportId: `report_${scanId}`,
    scanId,
    mintAddress,
    status: dataCompleteness >= 0.6 ? 'completed' : 'partial',
    generatedAt: new Date().toISOString(),
    rulesetVersion: CURRENT_RULESET.version,
    summary: {
      riskIndicator,
      dataCompleteness,
      findingCounts,
    },
    findings,
    coverage: {
      market: hasMarketEvidence(ctx.marketSnapshot),
      holders: !!(ctx.holders && ctx.holders.length > 0),
      tokenControls: !!ctx.tokenControls,
      creator: !!(ctx.creatorData?.creatorAddress),
      walletRelationships: !!(ctx.walletRelationships?.relationships.length),
    },
  };
}