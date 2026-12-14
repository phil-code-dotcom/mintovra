import { afterEach, describe, expect, it, vi } from 'vitest';
import { RugCheckClient } from './rugcheck.client.js';
import { toCreatorData, toRugCheckHolders } from '../../workers/scan.worker.js';

// Fixture trimmed from the REAL RugCheck report captured live 2026-12-08 (BONK).
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const CREATOR = '9AhKqLR67hwapvG8SA2JFXaCshXc9nALJjpKaHZrsbkw';

const reportFixture = {
  mint: BONK,
  tokenProgram: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  creator: CREATOR,
  creatorBalance: 14608202508,
  token: {
    mintAuthority: null, supply: 8799426208817612000,
    decimals: 5, isInitialized: true, freezeAuthority: null,
  },
  token_extensions: null,
  tokenMeta: { name: 'Bonk', symbol: 'Bonk', uri: 'https://arweave.net/x', mutable: true, updateAuthority: CREATOR },
  fileMeta: { description: '', name: 'Bonk', symbol: 'Bonk', image: '' },
  topHolders: [
    {
      address: '2vPvEovB1gw8bAUqasThEv6YMAdJ77AU3RxiUNqknEiw',
      amount: 914709517327373200, decimals: 5, pct: 10.395104130889504,
      uiAmount: 9147095173273.732, uiAmountString: '9147095173273.73143',
      owner: '51yZyDSnec4xnUv7XLRVYcDyV4x3wUtzrDcRaYbmQU5j', insider: false,
    },
  ],
  freezeAuthority: null,
  mintAuthority: null,
  risks: [{ name: 'Mutable metadata', value: '', description: 'Token metadata can be changed by the owner', score: 100, level: 'warn' }],
  score: 101,
  score_normalised: 7,
  totalHolders: 2129469,
  rugged: false,
};

function stubFetch(outcome: { status: number; body: unknown } | 'malformed') {
  vi.stubGlobal('fetch', vi.fn(async () => {
    if (outcome === 'malformed') {
      return { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token'); } } as unknown as Response;
    }
    return {
      ok: outcome.status >= 200 && outcome.status < 300,
      status: outcome.status,
      json: async () => outcome.body,
    } as unknown as Response;
  }));
}

function client() {
  return new RugCheckClient({ apiKey: 'test-key', maxRetries: 1 });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('RugCheckClient real-shape mapping (regression)', () => {
  it('returns creator string, tokenMeta, topHolders, score and risks', async () => {
    stubFetch({ status: 200, body: reportFixture });
    const result = await client().getTokenReport(BONK);
    expect(result.status).toBe('success');
    expect(result.data?.creator).toBe(CREATOR);
    expect(result.data?.tokenMeta?.name).toBe('Bonk');
    expect(result.data?.score).toBe(101);
    expect(result.data?.risks[0]?.name).toBe('Mutable metadata');
    expect(result.data?.topHolders[0]?.pct).toBeCloseTo(10.395);
  });

  it('worker receives correct creator via toCreatorData (string form)', async () => {
    stubFetch({ status: 200, body: reportFixture });
    const result = await client().getTokenReport(BONK);
    const creatorData = toCreatorData(result);
    expect(creatorData?.creatorAddress).toBe(CREATOR);
    expect(creatorData?.source).toBe('rugcheck');
  });

  it('worker maps topHolders for holder analysis', async () => {
    stubFetch({ status: 200, body: reportFixture });
    const result = await client().getTokenReport(BONK);
    const holders = toRugCheckHolders(result.data);
    expect(holders).toHaveLength(1);
    expect(holders[0]).toMatchObject({
      wallet: '2vPvEovB1gw8bAUqasThEv6YMAdJ77AU3RxiUNqknEiw',
      tokenAccount: null,
      ownerAddress: '51yZyDSnec4xnUv7XLRVYcDyV4x3wUtzrDcRaYbmQU5j',
      amount: '9147095173273.73143',
      isContract: null,
      accountClassification: 'unknown',
      source: 'rugcheck',
    });
    expect(holders[0]?.percentage).toBeCloseTo(10.395);
  });

  it('toCreatorData returns undefined without data (untracked token)', async () => {
    stubFetch({ status: 400, body: { error: 'not found' } });
    const result = await client().getTokenReport(BONK);
    expect(result.status).toBe('error'); // RugCheck signals untracked tokens with 400
    expect(toCreatorData(result)).toBeUndefined();
    expect(toRugCheckHolders(result.data)).toEqual([]);
  });
});

describe('RugCheckClient failure modes', () => {
  it('404 → unavailable', async () => {
    stubFetch({ status: 404, body: { error: 'not found' } });
    const result = await client().getTokenReport(BONK);
    expect(result.status).toBe('unavailable');
  });

  it('429 → error RATE_LIMITED; 401 → error', async () => {
    stubFetch({ status: 429, body: {} });
    const limited = await client().getTokenReport(BONK);
    expect(limited.status).toBe('error');
    expect(limited.errorCode).toBe('RATE_LIMITED');

    stubFetch({ status: 401, body: {} });
    expect((await client().getTokenReport(BONK)).status).toBe('error');
  });

  it('malformed JSON → error, no crash', async () => {
    stubFetch('malformed');
    const result = await client().getTokenReport(BONK);
    expect(result.status).toBe('error');
  });

  it('missing optional fields do not crash mapping', async () => {
    stubFetch({ status: 200, body: { mint: BONK, creator: CREATOR, risks: [], score: 0, score_normalised: 0, tokenMeta: null, fileMeta: null, topHolders: [] } });
    const result = await client().getTokenReport(BONK);
    expect(result.status).toBe('success');
    expect(toRugCheckHolders(result.data)).toEqual([]);
    expect(toCreatorData(result)?.creatorAddress).toBe(CREATOR);
  });
});
