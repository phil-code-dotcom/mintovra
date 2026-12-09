# Pumpfun It — Time and Space Complexity Analysis (Stage 1)

## Methodology

Standard applied (from prior project standards): every operation on
unbounded input states a complexity; no unbounded loops or load-all queries;
every outbound call has a timeout; algorithmic complexity is assessed
separately from network latency. Variables: `S` scans, `J` jobs, `T` trades
(request-bounded ≤ 100), `H` holders (≤ 100), `F` findings (≤ 19 rules),
`E` evidence rows, `s` string length (mint ≤ 44), `limit` page size (≤ 100
by schema).

## 1. Base58 mint validation — `isValidMintAddress`

| Metric | Value |
|---|---|
| Time | O(s), s ≤ 44 → effectively O(1) |
| Space | O(1) |

Single charset scan. Input length is schema-bounded before JS sees it on
HTTP paths; Telegram path checks the same bound explicitly. No issue.

## 2. createInvestigation

| Metric | Value |
|---|---|
| Time | O(log T + log S + log J) — one transaction: token upsert by unique mint, scan insert, job insert |
| Space | O(1) application memory |

Three indexed writes; no read-modify-write. Atomicity cost is one tx commit.

## 3. getInvestigation / access check

| Metric | Value |
|---|---|
| Time | O(log S) — unique lookup on `scanId` |
| Space | O(1) |

## 4. listInvestigations (pagination) — fixed from O(N)

| Metric | Value |
|---|---|
| Time | O(log S + limit) — indexed (`visibility, createdAt` / `ownerUserId, createdAt`) count + page fetch in DB |
| Space | O(limit), limit ≤ 100 |

**Pre-Stage-1:** loaded every scan, filtered and sliced in memory:
O(S) time **and** O(S) space, unbounded (audit F8). Now the database returns
only the page; application memory is independent of total scans.

## 5. Token overview / history

| Metric | Value |
|---|---|
| Time | O(log S) latest-scan lookup via `(mintAddress, createdAt)` index; history O(log S + limit) |
| Space | O(1) / O(limit) |

Overview additionally loads one report (O(F + E)) only when the latest scan
is terminal.

## 6. Job claim — `PrismaJobRepository.claimNext`

| Metric | Value |
|---|---|
| Time | O(log J) — index on `(status, runAfter, priority)`, single-row `FOR UPDATE SKIP LOCKED` update |
| Space | O(1) |

SKIP LOCKED makes contention non-blocking: a worker that finds the next row
locked moves on instead of queueing. Worst case per claim attempt is one
index probe. This is why the PG queue needs no Redis at Stage 1 scale.

## 7. Worker collection (wave-parallel provider calls)

Calls per scan by depth: **quick = 4, standard = 6, deep = 7** (bounded cost
budget; pre-Stage-1 always paid 7 and fetched pools 3×).

| Metric | Value |
|---|---|
| Wall time | ≈ max(provider latencies) per wave, not the sum — up to 5 calls in parallel (`Promise.allSettled`), trades/OHLCV in a second wave using the already-fetched pools |
| Time (CPU) | O(T + H + P) normalization over bounded arrays |
| Space | O(T + H) ≈ ≤ 200 records |

Each provider call: 10–20s timeout, ≤ 3 retries with backoff (worst case
bounded per call; retries are per-call, still bounded by 7 × 3 calls/scan).

## 8. Normalizers + trade statistics

| Function | Time | Space |
|---|---|---|
| `normalizeToken/Pools/Trades/Holders` | O(n) single map over provider arrays | O(n) |
| `calculateTradeStats` | O(T) — one pass; trader volumes in a `Map` | O(U), U ≤ T unique traders |
| `aggregateMarketData` | O(1) — primary pool only | O(1) |

All optimal for their input sizes (every element must be inspected once).

## 9. Analyzers (rules engine)

| Analyzer | Time | Notes |
|---|---|---|
| `analyzeMarket` | O(T) when trades present | calls `calculateTradeStats` once |
| `analyzeHolders` | O(H), H ≤ 100 | top-10 slice is O(10) |
| `analyzeTokenControls` | O(1) | |
| `analyzeCreator` | O(P) previous launches | P from RugCheck payload |
| `analyzeWalletRelationships` | O(R) relationships | currently always empty input |

Total: O(T + H + P) with tiny constants; findings ≤ 19 (one per rule).
Pure functions, no I/O — determinism makes them unit-testable (invariant I8).

## 10. Report persistence

| Metric | Value |
|---|---|
| Time | O(F × (1 + E)) sequential inserts inside one transaction (F ≤ ~19, E small) |
| Space | O(F + E) |

Sequential inserts are acceptable at this bound; if a future analyzer emits
hundreds of findings, switch findings+evidence to `createMany` (noted, not
done — premature). Denormalized scan update is O(log S) in the same tx.

## 11. Telegram layer

| Operation | Time | Space |
|---|---|---|
| `truncateForTelegram` | O(min(n, 4096)) | O(4096) max |
| `formatReportSummary` | O(F log F) sort + O(5) lines, descriptions capped at 180 chars | O(F) |
| Rate limiter check | O(k), k = hits in window (≤ limit + stale), map sweep at 10k keys | O(users × limit) worst case, pruned |

Message size is hard-capped at Telegram's 4096 limit before sending;
oversized reports degrade to top-5 findings instead of API errors.

## 12. Notification outbox

Claim: indexed `(status, createdAt)` findFirst + guarded `updateMany` ⇒
O(log N). Dispatcher processes sequentially (one in flight); send latency is
Telegram-API-bound, attempts capped at 3. Duplicate creation is an O(1)
unique-index rejection.

## 13. Stale-lock reaper

`requeueStale` scans `status='active' AND lockedAt < staleBefore`. The
active set is ≤ concurrency × worker processes in practice, so this is
effectively O(active). If worker count grows, add a `(status, lockedAt)`
index — flagged, not needed at Stage 1 scale.

## 14. AI ask

Report assembly O(F + E); Gemini call is network-bound with a hard 20s
timeout; answer length ≤ 4000 chars by schema. No unbounded buffering.

## 15. Budgets (per scan, worst case)

- Provider calls: ≤ 7 (≤ 21 with retries), each timeout-bounded
- DB writes: ~3 (create) + ≤ 7 (provider runs) + ~2 + F (report tx) ≈ ≤ 30
- Application memory: O(a few hundred records) — independent of `S` and `J`
- Loops: worker poll sleeps (`WORKER_POLL_MS`); job attempts ≤ 3; notification attempts ≤ 3 — no unbounded iteration anywhere

## 16. Measured (local smoke test, 2026-12-08)

USDC scan with no provider keys: terminal `partial` in < 5s wall
(fast provider failures), 6 provider-run rows, 4 findings, job completed on
attempt 1. Pagination and restart-persistence verified live. These are
single-machine observations, not load benchmarks — load testing is out of
scope for Stage 1.
