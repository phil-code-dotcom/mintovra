import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeliusClient } from './helius.client.js';

// Fixtures trimmed from LIVE Helius responses captured 2026-12-08 (BONK):
// getAccountInfo jsonParsed mint info + DAS getAsset content.metadata.
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

const accountInfoFixture = {
  jsonrpc: '2.0',
  id: 1,
  result: {
    context: { slot: 479183722, apiVersion: '4.5.0-rc.1' },
    value: {
      lamports: 1092343898134,
      owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      data: {
        program: 'spl-token',
        parsed: {
          type: 'mint',
          info: {
            decimals: 5,
            freezeAuthority: null,
            isInitialized: true,
            mintAuthority: null,
            supply: '8799426208817611475',
          },
        },
        space: 82,
      },
    },
  },
};

const dasFixture = {
  jsonrpc: '2.0',
  id: 1,
  result: {
    interface: 'FungibleToken',
    id: BONK,
    content: {
      metadata: { name: 'Bonk', symbol: 'Bonk', token_standard: 'Fungible' },
    },
    token_info: { supply: 8799426208817612000, decimals: 5 },
  },
};

interface RpcCall { method: string; params: unknown }

function stubRpc(respond: (call: RpcCall) => { httpStatus?: number; body: unknown }) {
  const calls: RpcCall[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: { body?: string }) => {
    const parsed = JSON.parse(String(init?.body ?? '{}')) as { method: string; params: unknown };
    const call = { method: parsed.method, params: parsed.params };
    calls.push(call);
    const { httpStatus = 200, body } = respond(call);
    return {
      ok: httpStatus >= 200 && httpStatus < 300,
      status: httpStatus,
      json: async () => body,
    } as unknown as Response;
  }));
  return calls;
}

function client() {
  return new HeliusClient({ apiKey: 'test-key', maxRetries: 1 });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HeliusClient.getTokenMetadata (regression: getAccountInfo + DAS object params)', () => {
  it('extracts controls from parsed mint info and name/symbol from DAS', async () => {
    const calls = stubRpc((call) => ({
      body: call.method === 'getAccountInfo' ? accountInfoFixture : dasFixture,
    }));
    const result = await client().getTokenMetadata(BONK);
    expect(result.status).toBe('success');
    expect(result.data).toMatchObject({
      mint: BONK, name: 'Bonk', symbol: 'Bonk', decimals: 5,
      supply: '8799426208817611475', is_initialized: true,
      mint_authority: null, freeze_authority: null,
      token_program: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });
    // Regression: getAsset must use OBJECT params {id}, not [{id}] (array form → -32602 live).
    const dasCall = calls.find((c) => c.method === 'getAsset');
    expect(dasCall?.params).toEqual({ id: BONK });
    expect(calls[0]?.method).toBe('getAccountInfo');
  });

  it('surfaces active mint/freeze authorities when present (no invented nulls)', async () => {
    const withAuthorities = JSON.parse(JSON.stringify(accountInfoFixture)) as typeof accountInfoFixture;
    withAuthorities.result.value.data.parsed.info.mintAuthority = 'SomeMintAuthority111111111111111111111111111';
    withAuthorities.result.value.data.parsed.info.freezeAuthority = 'SomeFreezeAuthority11111111111111111111111';
    stubRpc((call) => ({ body: call.method === 'getAccountInfo' ? withAuthorities : dasFixture }));
    const result = await client().getTokenMetadata(BONK);
    expect(result.data?.mint_authority).toContain('SomeMintAuthority');
    expect(result.data?.freeze_authority).toContain('SomeFreezeAuthority');
  });

  it('DAS failure degrades name/symbol to nulls but keeps controls', async () => {
    stubRpc((call) => call.method === 'getAccountInfo'
      ? { body: accountInfoFixture }
      : { body: { jsonrpc: '2.0', id: 1, error: { code: -32000, message: 'Asset Not Found' } } });
    const result = await client().getTokenMetadata(BONK);
    expect(result.status).toBe('success');
    expect(result.data?.name).toBeNull();
    expect(result.data?.symbol).toBeNull();
    expect(result.data?.decimals).toBe(5);
  });

  it('null account → unavailable (not a fabricated success)', async () => {
    stubRpc(() => ({ body: { jsonrpc: '2.0', id: 1, result: { context: { slot: 1 }, value: null } } }));
    const result = await client().getTokenMetadata(BONK);
    expect(result.status).toBe('unavailable');
    expect(result.errorCode).toBe('NOT_FOUND');
  });

  it('missing parsed info → unavailable, no crash', async () => {
    stubRpc(() => ({
      body: {
        jsonrpc: '2.0', id: 1,
        result: { value: { owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', data: { program: 'spl-token', parsed: { type: 'mint' } } } },
      },
    }));
    const result = await client().getTokenMetadata(BONK);
    expect(result.status).toBe('unavailable');
  });

  it('HTTP 401 → error UNAUTHORIZED; 429 → error RATE_LIMITED', async () => {
    stubRpc(() => ({ httpStatus: 401, body: {} }));
    expect((await client().getTokenMetadata(BONK)).errorCode).toBe('UNAUTHORIZED');

    stubRpc(() => ({ httpStatus: 429, body: {} }));
    const rateLimited = await client().getTokenMetadata(BONK);
    expect(rateLimited.status).toBe('error');
    expect(rateLimited.errorCode).toBe('RATE_LIMITED');
  });

  it('missing API key → error MISSING_API_KEY without calling fetch', async () => {
    const calls = stubRpc(() => ({ body: accountInfoFixture }));
    const result = await new HeliusClient({ apiKey: '', maxRetries: 1 }).getTokenMetadata(BONK);
    expect(result.status).toBe('error');
    expect(result.errorCode).toBe('MISSING_API_KEY');
    expect(calls).toHaveLength(0);
  });
});
