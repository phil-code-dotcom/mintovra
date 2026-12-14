import { MarketSnapshot, TradeRecord, calculateTradeStats } from '../normalizers/market.normalizer.js';
import { NormalizedHolder, NormalizedHolders } from '../normalizers/token.normalizer.js';

export interface Finding {
  code: string;
  category: string;
  severity: 'info' | 'low' | 'medium' | 'high';
  confidence: number;
  title: string;
  description: string;
  measuredValue: EvidenceValue | null;
  unit?: string;
  verificationStatus: 'verified' | 'provider_reported' | 'derived' | 'unavailable';
  evidence: EvidenceReference[];
  limitations: string[];
  observedAt: string;
  sourceRefs: string[];
}

export type EvidenceValue =
  | string
  | number
  | boolean
  | null
  | EvidenceValue[]
  | { [key: string]: EvidenceValue };

export interface EvidenceReference {
  type: 'market' | 'trade' | 'holder' | 'token_control' | 'creator' | 'wallet_relationship';
  source: string;
  identifier: string;
  description: string;
  value?: EvidenceValue;
  unit?: string;
  timestamp: string;
}

export interface AnalysisContext {
  mint: string;
  marketSnapshot?: MarketSnapshot;
  trades?: TradeRecord[];
  holders?: NormalizedHolder[];
  tokenControls?: TokenControlsData;
  creatorData?: CreatorData;
  walletRelationships?: WalletRelationshipData;
}

export function hasMarketEvidence(snapshot: MarketSnapshot | undefined): boolean {
  return Boolean(snapshot && [
    snapshot.priceUsd,
    snapshot.marketCapUsd,
    snapshot.fdvUsd,
    snapshot.liquidityUsd,
    snapshot.volume24hUsd,
  ].some((value) => value !== null));
}

export interface TokenControlsData {
  mintAuthority: string | null;
  freezeAuthority: string | null;
  isMintable: boolean;
  isFreezable: boolean;
  source: string;
  observedAt: string;
}

export interface CreatorData {
  creatorAddress: string | null;
  launchSignature: string | null;
  launchTime: string | null;
  previousLaunches: PreviousLaunch[];
  source: string;
  observedAt: string;
}

export interface PreviousLaunch {
  mint: string;
  launchTime: string;
  outcome: 'active' | 'inactive' | 'rugged' | 'migrated';
  peakMarketCapUsd: number | null;
  currentMarketCapUsd: number | null;
}

export interface WalletRelationshipData {
  relationships: WalletRelationship[];
  source: string;
  observedAt: string;
}

export interface WalletRelationship {
  walletA: string;
  walletB: string;
  type: 'common_funder' | 'common_counterparty' | 'coordinated_timing' | 'shared_funding_path';
  strength: number;
  evidence: string[];
}

export function analyzeMarket(ctx: AnalysisContext): Finding[] {
  const findings: Finding[] = [];

  if (!ctx.marketSnapshot || !hasMarketEvidence(ctx.marketSnapshot)) {
    findings.push(createFinding(
      'MARKET_DATA_UNAVAILABLE',
      'market',
      'info',
      1.0,
      'Market data unavailable',
      'No market data could be retrieved from configured providers.',
      [],
      ['Market data may be unavailable for newly launched tokens.', 'Token may not be indexed by data providers.'],
      ctx.mint
    ));
    return findings;
  }

  const snapshot = ctx.marketSnapshot;

  if (snapshot.liquidityUsd !== null && snapshot.liquidityUsd < 1000) {
    findings.push(createFinding(
      'LIQUIDITY_VERY_LOW',
      'market',
      'high',
      0.9,
      'Very low liquidity',
      `Liquidity is $${snapshot.liquidityUsd.toLocaleString()}, which is extremely low.`,
      [{ type: 'market', source: snapshot.source, identifier: 'liquidity', description: `Liquidity: $${snapshot.liquidityUsd}`, value: snapshot.liquidityUsd, unit: 'USD', timestamp: snapshot.observedAt }],
      ['Low liquidity does not necessarily indicate fraud.', 'New tokens naturally start with low liquidity.'],
      ctx.mint,
      { measuredValue: snapshot.liquidityUsd, unit: 'USD' }
    ));
  } else if (snapshot.liquidityUsd !== null && snapshot.liquidityUsd < 10000) {
    findings.push(createFinding(
      'LIQUIDITY_LOW',
      'market',
      'medium',
      0.8,
      'Low liquidity',
      `Liquidity is $${snapshot.liquidityUsd.toLocaleString()}, which may cause high slippage.`,
      [{ type: 'market', source: snapshot.source, identifier: 'liquidity', description: `Liquidity: $${snapshot.liquidityUsd}`, value: snapshot.liquidityUsd, unit: 'USD', timestamp: snapshot.observedAt }],
      ['Low liquidity is common for new tokens.', 'Consider slippage tolerance when trading.'],
      ctx.mint,
      { measuredValue: snapshot.liquidityUsd, unit: 'USD' }
    ));
  }

  if (snapshot.volume24hUsd !== null && snapshot.liquidityUsd !== null && snapshot.liquidityUsd > 0) {
    const volumeToLiquidityRatio = snapshot.volume24hUsd / snapshot.liquidityUsd;
    if (volumeToLiquidityRatio > 50) {
      findings.push(createFinding(
        'VOLUME_TO_LIQUIDITY_HIGH',
        'market',
        'medium',
        0.7,
        'High volume-to-liquidity ratio',
        `24h volume ($${snapshot.volume24hUsd.toLocaleString()}) is ${volumeToLiquidityRatio.toFixed(1)}x liquidity.`,
        [
          { type: 'market', source: snapshot.source, identifier: 'volume_24h', description: `Volume 24h: $${snapshot.volume24hUsd}`, value: snapshot.volume24hUsd, unit: 'USD', timestamp: snapshot.observedAt },
          { type: 'market', source: snapshot.source, identifier: 'liquidity', description: `Liquidity: $${snapshot.liquidityUsd}`, value: snapshot.liquidityUsd, unit: 'USD', timestamp: snapshot.observedAt },
        ],
        ['High ratio can indicate wash trading or speculative activity.', 'Ratio alone does not prove manipulation.'],
        ctx.mint,
        { measuredValue: volumeToLiquidityRatio, unit: 'x' }
      ));
    }
  }

  if (ctx.trades && ctx.trades.length > 0) {
    const tradeStats = calculateTradeStats(ctx.trades);

    if (tradeStats.uniqueTraders < 10 && tradeStats.totalTrades > 20) {
      findings.push(createFinding(
        'TRADER_CONCENTRATION_HIGH',
        'market',
        'medium',
        0.75,
        'High trader concentration',
        `Only ${tradeStats.uniqueTraders} unique traders generated ${tradeStats.totalTrades} trades.`,
        [{ type: 'trade', source: ctx.trades[0]?.source ?? 'coingecko', identifier: 'trade_stats', description: `${tradeStats.uniqueTraders} traders, ${tradeStats.totalTrades} trades`, value: { uniqueTraders: tradeStats.uniqueTraders, totalTrades: tradeStats.totalTrades }, timestamp: ctx.trades[0]?.blockTime ?? new Date().toISOString() }],
        ['Low trader count is common for new tokens.', 'Concentration does not prove wash trading.'],
        ctx.mint,
        { measuredValue: tradeStats.uniqueTraders, unit: 'traders' }
      ));
    }

    if (tradeStats.traderConcentration !== null && tradeStats.traderConcentration > 0.5) {
      findings.push(createFinding(
        'TOP_TRADER_DOMINANCE',
        'market',
        'high',
        0.8,
        'Single trader dominates volume',
        `Top trader accounts for ${(tradeStats.traderConcentration * 100).toFixed(1)}% of total volume.`,
        [{ type: 'trade', source: ctx.trades[0]?.source ?? 'coingecko', identifier: 'trader_concentration', description: `Top trader: ${(tradeStats.traderConcentration * 100).toFixed(1)}% of volume`, value: tradeStats.traderConcentration * 100, unit: '%', timestamp: ctx.trades[0]?.blockTime ?? new Date().toISOString() }],
        ['Dominance may indicate a single entity controlling the market.', 'Could be a market maker providing liquidity.'],
        ctx.mint,
        { measuredValue: tradeStats.traderConcentration * 100, unit: '%' }
      ));
    }
  }

  return findings;
}

export function analyzeHolders(ctx: AnalysisContext): Finding[] {
  const findings: Finding[] = [];

  if (!ctx.holders || ctx.holders.length === 0) {
    findings.push(createFinding(
      'HOLDER_DATA_UNAVAILABLE',
      'holders',
      'info',
      1.0,
      'Holder data unavailable',
      'No holder distribution data could be retrieved.',
      [],
      ['Holder data may be unavailable for newly launched tokens.', 'Token may not be indexed by data providers.'],
      ctx.mint
    ));
    return findings;
  }

  const topHolder = ctx.holders[0];
  const top10Holders = ctx.holders.slice(0, 10);

  const top1Percentage = topHolder?.percentage ?? null;
  const hasCompleteTop10Percentages = top10Holders.length === 10
    && top10Holders.every((holder) => holder.percentage !== null);
  const top10Percentage = hasCompleteTop10Percentages
    ? top10Holders.reduce((sum, holder) => sum + (holder.percentage ?? 0), 0)
    : null;

  if (top1Percentage !== null && top1Percentage > 50) {
    findings.push(createFinding(
      'HOLDER_CONCENTRATION_EXTREME',
      'holders',
      'high',
      0.85,
      'Extreme holder concentration',
      `Top holder owns ${top1Percentage.toFixed(1)}% of supply.`,
      [{ type: 'holder', source: topHolder.source, identifier: 'top_holder', description: `Top holder: ${top1Percentage.toFixed(1)}%`, value: top1Percentage, unit: '%', timestamp: new Date().toISOString() }],
      ['Concentration at token account level, not necessarily owner level.', 'May be a pool or exchange address.'],
      ctx.mint,
      { measuredValue: top1Percentage, unit: '%' }
    ));
  } else if (top1Percentage !== null && top1Percentage > 20) {
    findings.push(createFinding(
      'HOLDER_CONCENTRATION_HIGH',
      'holders',
      'medium',
      0.75,
      'High holder concentration',
      `Top holder owns ${top1Percentage.toFixed(1)}% of supply.`,
      [{ type: 'holder', source: topHolder.source, identifier: 'top_holder', description: `Top holder: ${top1Percentage.toFixed(1)}%`, value: top1Percentage, unit: '%', timestamp: new Date().toISOString() }],
      ['Concentration at token account level, not necessarily owner level.', 'May be a pool or exchange address.'],
      ctx.mint,
      { measuredValue: top1Percentage, unit: '%' }
    ));
  }

  if (top10Percentage !== null && top10Percentage > 90) {
    findings.push(createFinding(
      'TOP10_HOLDER_CONCENTRATION',
      'holders',
      'medium',
      0.8,
      'Top 10 holders control majority',
      `Top 10 holders control ${top10Percentage.toFixed(1)}% of supply.`,
      [{ type: 'holder', source: top10Holders[0]?.source ?? 'coingecko', identifier: 'top10_holders', description: `Top 10: ${top10Percentage.toFixed(1)}%`, value: top10Percentage, unit: '%', timestamp: new Date().toISOString() }],
      ['Concentration at token account level.', 'Pool and exchange addresses may be included.'],
      ctx.mint,
      { measuredValue: top10Percentage, unit: '%' }
    ));
  }

  const contractHolders = ctx.holders.filter(h => h.isContract);
  if (contractHolders.length > 0) {
    const knownContractPercentages = contractHolders.flatMap((holder) =>
      holder.percentage === null ? [] : [holder.percentage]
    );
    const contractPercentage = knownContractPercentages.length > 0
      ? knownContractPercentages.reduce((sum, value) => sum + value, 0)
      : null;
    findings.push(createFinding(
      'CONTRACT_HOLDERS_DETECTED',
      'holders',
      'info',
      0.9,
      'Contract addresses hold tokens',
      contractPercentage === null
        ? `${contractHolders.length} provider-classified program/contract account(s) were reported; percentages were unavailable.`
        : `${contractHolders.length} provider-classified program/contract account(s) hold ${contractPercentage.toFixed(1)}% of supply.`,
      contractHolders.map(h => ({
        type: 'holder',
        source: h.source,
        identifier: 'contract_holder',
        description: h.percentage === null ? `Provider-classified account ${h.wallet}; balance percentage unavailable.` : `Provider-classified account ${h.wallet}: ${h.percentage.toFixed(2)}%`,
        value: h.percentage,
        unit: h.percentage === null ? undefined : '%',
        timestamp: new Date().toISOString(),
      })),
      ['Contract holders are typically pools, bridges, or programs.', 'Not inherently suspicious.'],
      ctx.mint,
      { measuredValue: contractPercentage, unit: contractPercentage === null ? undefined : '%' }
    ));
  }

  return findings;
}

export function analyzeTokenControls(ctx: AnalysisContext): Finding[] {
  const findings: Finding[] = [];

  if (!ctx.tokenControls) {
    findings.push(createFinding(
      'TOKEN_CONTROLS_UNAVAILABLE',
      'token_controls',
      'info',
      1.0,
      'Token controls data unavailable',
      'Could not retrieve mint/freeze authority information.',
      [],
      ['Token controls require on-chain data from Solana RPC.'],
      ctx.mint
    ));
    return findings;
  }

  if (ctx.tokenControls.isMintable) {
    findings.push(createFinding(
      'MINT_AUTHORITY_ACTIVE',
      'token_controls',
      'high',
      0.95,
      'Mint authority is active',
      `Mint authority: ${ctx.tokenControls.mintAuthority}. New tokens can be created.`,
      [{ type: 'token_control', source: ctx.tokenControls.source, identifier: 'mint_authority', description: `Mint authority: ${ctx.tokenControls.mintAuthority}`, value: ctx.tokenControls.mintAuthority, timestamp: ctx.tokenControls.observedAt }],
      ['Active mint authority allows supply inflation.', 'Many legitimate tokens retain mint authority initially.'],
      ctx.mint,
      { measuredValue: ctx.tokenControls.mintAuthority }
    ));
  }

  if (ctx.tokenControls.isFreezable) {
    findings.push(createFinding(
      'FREEZE_AUTHORITY_ACTIVE',
      'token_controls',
      'medium',
      0.9,
      'Freeze authority is active',
      `Freeze authority: ${ctx.tokenControls.freezeAuthority}. Token accounts can be frozen.`,
      [{ type: 'token_control', source: ctx.tokenControls.source, identifier: 'freeze_authority', description: `Freeze authority: ${ctx.tokenControls.freezeAuthority}`, value: ctx.tokenControls.freezeAuthority, timestamp: ctx.tokenControls.observedAt }],
      ['Freeze authority can prevent transfers from specific accounts.', 'Common in regulated tokens or early-stage projects.'],
      ctx.mint,
      { measuredValue: ctx.tokenControls.freezeAuthority }
    ));
  }

  return findings;
}

export function analyzeCreator(ctx: AnalysisContext): Finding[] {
  const findings: Finding[] = [];

  if (!ctx.creatorData || !ctx.creatorData.creatorAddress) {
    findings.push(createFinding(
      'CREATOR_UNAVAILABLE',
      'creator',
      'info',
      1.0,
      'Creator data unavailable',
      'Could not identify the token creator from launch data.',
      [],
      ['Creator identification requires parsing Pump.fun launch events.', 'May not be available for all tokens.'],
      ctx.mint
    ));
    return findings;
  }

  if (ctx.creatorData.previousLaunches.length > 0) {
    const ruggedCount = ctx.creatorData.previousLaunches.filter(l => l.outcome === 'rugged').length;
    const inactiveCount = ctx.creatorData.previousLaunches.filter(l => l.outcome === 'inactive').length;

    if (ruggedCount > 0) {
      findings.push(createFinding(
        'CREATOR_HAS_RUGGED_LAUNCHES',
        'creator',
        'high',
        0.8,
        'Creator has previous rugged launches',
        `Creator has ${ruggedCount} previous launch(es) that rugged.`,
        ctx.creatorData.previousLaunches
          .filter(l => l.outcome === 'rugged')
          .map(l => ({ type: 'creator', source: ctx.creatorData!.source, identifier: 'rugged_launch', description: `Rugged: ${l.mint} (${l.launchTime})`, value: { mint: l.mint, launchTime: l.launchTime, outcome: l.outcome }, timestamp: l.launchTime })),
        ['Past rugged launches do not guarantee current token will rug.', 'Creator address does not prove real-world identity.'],
        ctx.mint,
        { measuredValue: ruggedCount, unit: 'launches' }
      ));
    }

    if (inactiveCount > 2) {
      findings.push(createFinding(
        'CREATOR_MULTIPLE_INACTIVE_LAUNCHES',
        'creator',
        'medium',
        0.7,
        'Creator has multiple inactive launches',
        `Creator has ${inactiveCount} previous launch(es) with little activity.`,
        ctx.creatorData.previousLaunches
          .filter(l => l.outcome === 'inactive')
          .map(l => ({ type: 'creator', source: ctx.creatorData!.source, identifier: 'inactive_launch', description: `Inactive: ${l.mint} (${l.launchTime})`, value: { mint: l.mint, launchTime: l.launchTime, outcome: l.outcome }, timestamp: l.launchTime })),
        ['Multiple inactive launches may indicate spray-and-pray strategy.', 'Not inherently malicious.'],
        ctx.mint,
        { measuredValue: inactiveCount, unit: 'launches' }
      ));
    }
  }

  return findings;
}

export function analyzeWalletRelationships(ctx: AnalysisContext): Finding[] {
  const findings: Finding[] = [];

  if (!ctx.walletRelationships || ctx.walletRelationships.relationships.length === 0) {
    return findings;
  }

  const commonFunder = ctx.walletRelationships.relationships.filter(r => r.type === 'common_funder');
  if (commonFunder.length > 0) {
    findings.push(createFinding(
      'COMMON_FUNDER_DETECTED',
      'wallet_relationships',
      'medium',
      0.7,
      'Wallets share common funder',
      `${commonFunder.length} wallet pair(s) appear to share a funding source.`,
      commonFunder.map(r => ({ type: 'wallet_relationship', source: ctx.walletRelationships!.source, identifier: 'common_funder', description: `${r.walletA} <-> ${r.walletB}: common funder`, value: { walletA: r.walletA, walletB: r.walletB, type: r.type, strength: r.strength, evidence: r.evidence }, timestamp: ctx.walletRelationships!.observedAt })),
      ['Common funder does not prove common ownership.', 'Could be exchange, bridge, or service.'],
      ctx.mint
    ));
  }

  const coordinatedTiming = ctx.walletRelationships.relationships.filter(r => r.type === 'coordinated_timing');
  if (coordinatedTiming.length > 0) {
    findings.push(createFinding(
      'COORDINATED_TIMING_DETECTED',
      'wallet_relationships',
      'medium',
      0.65,
      'Coordinated trading timing detected',
      `${coordinatedTiming.length} wallet pair(s) show suspiciously similar timing patterns.`,
      coordinatedTiming.map(r => ({ type: 'wallet_relationship', source: ctx.walletRelationships!.source, identifier: 'coordinated_timing', description: `${r.walletA} <-> ${r.walletB}: coordinated timing`, value: { walletA: r.walletA, walletB: r.walletB, type: r.type, strength: r.strength, evidence: r.evidence }, timestamp: ctx.walletRelationships!.observedAt })),
      ['Similar timing does not prove coordination.', 'Could be bot activity or shared strategy.'],
      ctx.mint
    ));
  }

  return findings;
}

export { generateReport } from './risk-engine/rules.js';

export function runAllAnalyzers(ctx: AnalysisContext): Finding[] {
  const allFindings: Finding[] = [];

  allFindings.push(...analyzeMarket(ctx));
  allFindings.push(...analyzeHolders(ctx));
  allFindings.push(...analyzeTokenControls(ctx));
  allFindings.push(...analyzeCreator(ctx));
  allFindings.push(...analyzeWalletRelationships(ctx));

  return allFindings;
}

function createFinding(
  code: string,
  category: string,
  severity: 'info' | 'low' | 'medium' | 'high',
  confidence: number,
  title: string,
  description: string,
  evidence: EvidenceReference[],
  limitations: string[],
  mint: string,
  measurement: { measuredValue: EvidenceValue | null; unit?: string } = { measuredValue: null }
): Finding {
  return {
    code,
    category,
    severity,
    confidence,
    title,
    description,
    measuredValue: measurement.measuredValue,
    unit: measurement.unit,
    verificationStatus: code.endsWith('_UNAVAILABLE') ? 'unavailable' : 'provider_reported',
    evidence,
    limitations,
    observedAt: new Date().toISOString(),
    sourceRefs: evidence.map(e => `${e.source}:${e.identifier}`),
  };
}

export function calculateRiskIndicator(findings: Finding[]): 'low' | 'medium' | 'high' | 'unknown' {
  if (!findings.some((finding) => finding.severity !== 'info')) return 'unknown';

  const highCount = findings.filter(f => f.severity === 'high').length;
  const mediumCount = findings.filter(f => f.severity === 'medium').length;

  if (highCount > 0) return 'high';
  if (mediumCount > 1) return 'medium';
  if (mediumCount === 1) return 'medium';
  return 'low';
}

export function calculateDataCompleteness(ctx: AnalysisContext): number {
  let available = 0;
  let total = 5;

  if (hasMarketEvidence(ctx.marketSnapshot)) available++;
  if (ctx.trades && ctx.trades.length > 0) available++;
  if (ctx.holders && ctx.holders.length > 0) available++;
  if (ctx.tokenControls) available++;
  if (ctx.creatorData?.creatorAddress) available++;

  return available / total;
}