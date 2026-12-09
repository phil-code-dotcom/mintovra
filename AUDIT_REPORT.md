# Pumpfun It — Stage 1 Audit Report (Phase A)

Baseline audited: commit `affa42c` (backend + frontend as found on disk).
Method: full read of every backend/frontend source file, `package.json` files,
live boot of both servers, and API exercised end-to-end before changes.

## 1. Project shape as found

| Area | As found |
|---|---|
| Backend | Fastify 5 + TypeScript (strict) + Zod, ~2,800 LOC, 31 files under `backend/src/` |
| Frontend | React 19 + Vite + TanStack Query + Zod contracts, single-file `App.tsx` (334 LOC) + typed `lib/api.ts` |
| Tests | Backend: 1 file / 2 tests (Gemini service only). Frontend: 1 file / 2 tests |
| Docs | Frontend README only. No root README, no API docs, no schema |

## 2. Implemented vs mocked (pre-Stage 1)

**Really implemented (preserved in Stage 1):**
- Fastify wiring: helmet, CORS, rate-limit, pino redaction, global error handler, graceful shutdown (`backend/src/app.ts`)
- Provider HTTP clients for CoinGecko, Helius, RugCheck with timeouts and retry (`backend/src/providers/**`)
- Normalizers (`token.normalizer.ts`, `market.normalizer.ts`)
- Rule-based analyzers + risk engine: 19 deterministic rules, findings carry evidence + limitations (`backend/src/analyzers/**`) — the strongest part of the codebase
- Gemini explanation service with citation validation (rejects invented finding codes) — genuinely well built, has the only backend tests
- Frontend API layer (`frontend/src/lib/api.ts`) with Zod-validated responses matching backend contracts

**Mocked / stubbed / broken (fixed or replaced in Stage 1):**

| # | Finding | Evidence |
|---|---|---|
| F1 | Database was an in-memory mock; `DATABASE_URL` ignored beyond a warning | `src/plugins/database.ts:91-104` |
| F2 | `finding.createMany` was a silent no-op; findings never persisted even in mock | `src/plugins/database.ts:73` |
| F3 | Queue was an in-memory mock; jobs never changed status | `src/plugins/queue.ts:5-22` |
| F4 | Worker was never started by the server → scans stuck `queued` forever (verified live) | `src/server.ts` (no worker), `src/workers/scan.worker.ts:256` |
| F5 | Worker loop reprocessed every waiting job every 5s forever (jobs never completed) | old `scan.worker.ts:232-254` |
| F6 | Business logic inside route handlers (tokens, reports, AI, health) instead of services | `src/routes/tokens.routes.ts`, `reports.routes.ts`, `ai.routes.ts` |
| F7 | Token overview/history returned placeholders (`riskIndicator: 'unknown'`, `dataCompleteness: 0`, undefined name/symbol/supply) and wrong pagination totals (page length as total) | old `tokens.routes.ts:32-42, 77-82` |
| F8 | `listScans` loaded **all** scans into memory then filtered/paginated — O(N) time+space, unbounded | old `scan.service.ts:115-139` |
| F9 | Global mutable store + `as any` casts for cross-plugin sharing (`shared-store.ts`, worker `getDb({} as any)`) | old `plugins/shared-store.ts`, `scan.worker.ts:23-24` |
| F10 | Provider provenance never recorded (`recordProviderRun` existed, never called) | old `scan.service.ts:167-184` |
| F11 | Worker fetched CoinGecko pools 3× (token pools + inside trades + inside OHLCV collectors); OHLCV collected then discarded | old `scan.worker.ts:43-51, 96-114, 128-194` |
| F12 | Retry predicate never matched `ProviderError` (checks `.status`, errors expose `.statusCode`) → HTTP 429/5xx never retried | `src/utils/retry.ts:51-70` |
| F13 | Empty `DATABASE_URL=` in `.env` crashed boot (`z.string().url()` on `''`) — verified live | `src/config/env.ts:9-15` |
| F14 | AJV validation failures surfaced as `500 INTERNAL_ERROR` instead of `400` — verified live | `src/utils/errors.ts` `toAppError` |
| F15 | Default `GEMINI_MODEL=gemini-4-hydrogen` is not a real Gemini model (would 404 with a key) | `src/config/env.ts:16` |
| F16 | No ownership/access control: anyone with a scan ID could read any report; scan IDs are timestamp+6-char random (guessable) | old `reports.routes.ts`, `tokens.routes.ts` |
| F17 | Status-enum drift between Zod schemas, hand-written JSON schemas, and live values (history enum excluded `queued` etc.) | `src/schemas/token.schema.ts` |
| F18 | Helius `getTokenAccounts` misuses `getTokenAccountsByOwner` (mint passed as owner); unused by worker | `providers/helius/helius.client.ts:97-115` |
| F19 | `/ready` always 503 in mock mode (requires `DATABASE_URL` while DB was mock) | old `health.routes.ts:110-112` |
| F20 | Frontend `HistoryPage` search filters only the current page client-side | `frontend/src/App.tsx:222` |

## 3. Architectural problems (summary)

1. **No persistence seam** — routes/services/worker all talked to a hand-rolled
   mock `MockDb` shape; nothing could survive a restart.
2. **No composition root** — a global mutable store substituted for dependency
   injection, making services untestable without the whole Fastify app.
3. **Logic in transport handlers** — tokens/reports/AI routes queried the DB
   and shaped responses inline; a second interface (Telegram) would have
   duplicated all of it.
4. **Worker lifecycle unmanaged** — never started by the server, infinite
   reprocessing, no claim/retry/timeout semantics.
5. **Two schema systems** (Zod + hand-written JSON Schema) already drifting.

## 4. Stage 1 response (what changed, mapped to spec phases)

- **Phase B**: `backend/prisma/schema.prisma` (11 models), migration
  `stage1_init`, Prisma repositories in `backend/src/repositories/`. Mock
  DB/queue/global-store deleted.
- **Phase C**: `InvestigationService` (`createInvestigation`,
  `getInvestigation`, `listInvestigations`, `getInvestigationReport`,
  `getTokenOverview`, `getTokenHistory`, `askInvestigationQuestion`) is the
  single entry point for web routes, worker, and Telegram.
- **Phase D**: PostgreSQL job queue (`Job` rows, `SKIP LOCKED` claim),
  bounded concurrency, exponential-backoff retries, stale-lock reaping,
  terminal-status guard. Worker starts with the server (or standalone via
  `npm run worker`).
- **Phase E/F**: grammY Telegram adapter (`bot.ts`, `handlers.ts`,
  `format.ts`, `webhook.ts`, `dispatcher.ts`), commands
  `/start /help /scan /status /report /latest`, update-id idempotency ledger,
  per-user rate limit, webhook secret verification, outbox notifications.
- **Phase G**: env validation hardened (empty-string → unset, Telegram/job
  vars), AJV→400 error mapping fix, retry predicate fix, health checks
  against real DB.
- **Phase H**: 28 unit tests + 1 DB integration test (gated on
  `TEST_DATABASE_URL`), up from 2 tests.

## 5. Explicitly NOT verified / still limited

- Provider clients are real HTTP code but were **not** verified against live
  APIs (no API keys in this environment). Live smoke test 2026-12-08 recorded
  `HTTP_ERROR` (CoinGecko/RugCheck) and `MISSING_API_KEY` (Helius) provider
  runs; scans correctly completed as `partial` with unavailable-data findings.
- Telegram bot implemented and unit-tested with fakes, but **not** exercised
  against a real bot token in this environment (none available). Polling and
  webhook paths are code-complete; treat first real-token run as unverified.
- No web authentication exists: anonymous web scans are `public` by design
  (legacy flow); Telegram-originated scans are `private` to their owner.
