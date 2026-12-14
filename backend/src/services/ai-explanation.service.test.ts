import { describe, expect, it } from 'vitest';
import {
  aiInvestigationContentSchema,
  GeminiExplanationService,
  reportForExplanationSchema,
} from './ai-explanation.service.js';

const report = reportForExplanationSchema.parse({
  scanId: 'scan_test',
  mintAddress: '11111111111111111111111111111111',
  summary: {
    riskIndicator: 'medium',
    dataCompleteness: 0.8,
    findingCounts: { high: 0, medium: 1, low: 0, info: 0 },
  },
  findings: [{
    code: 'LOW_LIQUIDITY',
    severity: 'medium',
    title: 'Low liquidity',
    description: 'Observed pool liquidity is low.',
    evidence: [{
      type: 'market',
      source: 'coingecko',
      identifier: 'liquidity',
      description: 'Liquidity: $5000',
      timestamp: '2026-12-07T00:00:00.000Z',
    }],
    limitations: ['Low liquidity is common for new tokens.'],
  }],
});

function responseWithExplanation(findingCodes: string[]): Response {
  return new Response(JSON.stringify({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            answer: 'The report observed low liquidity.',
            findingCodes,
          }),
        }],
      },
    }],
  }), { status: 200 });
}

function responseWithAiReport(evidenceRef: string): Response {
  return new Response(JSON.stringify({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            overallAssessment: 'The available evidence is limited.',
            executiveSummary: 'The report contains one market signal.',
            findingExplanations: [{
              findingCode: 'LOW_LIQUIDITY',
              explanation: 'The reported liquidity is low.',
              evidenceRefs: ['finding:LOW_LIQUIDITY:0'],
            }],
            positiveIndicators: [{ evidenceRef, explanation: 'The provider returned an observed market value.' }],
            missingInformation: [],
            recommendedInvestigations: ['Review additional market observations over time.'],
          }),
        }],
      },
    }],
  }), { status: 200 });
}

describe('GeminiExplanationService', () => {
  it('returns citations from the report rather than model-generated evidence', async () => {
    const service = new GeminiExplanationService(
      'test-key',
      'gemini-test',
      async (_input, init) => {
        expect(new Headers(init?.headers).get('x-goog-api-key')).toBe('test-key');
        return responseWithExplanation(['LOW_LIQUIDITY']);
      }
    );

    const result = await service.answer(report, 'What is the main market concern?');

    expect(result.answer).toBe('The report observed low liquidity.');
    expect(result.citations).toHaveLength(1);
    expect(result.citations[0]?.evidence[0]?.source).toBe('coingecko');
  });

  it('rejects citations that do not exist in the report', async () => {
    const service = new GeminiExplanationService(
      'test-key',
      'gemini-test',
      async () => responseWithExplanation(['INVENTED_FINDING'])
    );

    await expect(service.answer(report, 'What happened?'))
      .rejects.toThrow('Provider cited a finding outside the report');
  });

  it('creates a structured interpretation with citations limited to stored evidence', async () => {
    const service = new GeminiExplanationService(
      'test-key',
      'gemini-test',
      async () => responseWithAiReport('market:coingecko')
    );
    const facts = [
      { evidenceRef: 'market:coingecko', category: 'market', source: 'coingecko', observedAt: '2026-12-14T10:00:00Z', value: { liquidityUsd: 5000 } },
      { evidenceRef: 'finding:LOW_LIQUIDITY:0', category: 'market', source: 'coingecko', observedAt: '2026-12-14T10:00:00Z', value: 5000 },
    ];

    const result = await service.generateInvestigationReport(report, facts);

    expect(aiInvestigationContentSchema.safeParse(result).success).toBe(true);
    expect(result.positiveIndicators[0]?.evidenceRef).toBe('market:coingecko');
  });

  it('rejects generated positive claims citing evidence absent from the investigation', async () => {
    const service = new GeminiExplanationService(
      'test-key',
      'gemini-test',
      async () => responseWithAiReport('made-up-evidence')
    );
    const facts = [
      { evidenceRef: 'finding:LOW_LIQUIDITY:0', category: 'market', source: 'coingecko', observedAt: '2026-12-14T10:00:00Z', value: 5000 },
    ];

    await expect(service.generateInvestigationReport(report, facts))
      .rejects.toThrow('Provider cited evidence outside the investigation');
  });
});
