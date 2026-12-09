# Pumpfun It — Formal Specification (Stage 1)

This document states the contracts the Stage 1 implementation must satisfy.
Each invariant names its enforcement point. It describes required behaviour,
including where the pre-Stage-1 code violated it (see `AUDIT_REPORT.md`).

## 1. Inputs

### User-supplied

| Field | Type | Valid range |
|---|---|---|
| `mintAddress` / `mint` | string | 32–44 chars, base58 alphabet (`utils/solana.ts: isValidMintAddress`) |
| `depth` | enum | `quick` \| `standard` \| `deep` (default `standard`) |
| `priority` | boolean | default `false` |
| `scanId` (path) | string | matches `^scan_` (route schema) |
| `question` (AI ask) | string | trimmed length ≥ 3, ≤ 1000 chars |
| Telegram `/scan` argument | string | same mint rule |

Note: mint validation is charset+length only (no 32-byte decode). A
syntactically valid but nonexistent mint is accepted and investigated;
providers will report unavailable. This is deliberate: existence is an
evidence question, not a format question.

### External data

| Source | Data used |
|---|---|
| CoinGecko onchain API | token, pools, trades, holders (OHLCV on `deep` only) |
| Helius DAS/RPC | token metadata incl. mint/freeze authorities |
| RugCheck | token report incl. creator, risks |
| Gemini (optional) | explanation of an already-generated report only |

## 2. Preconditions

| # | Precondition | Rationale |
|---|---|---|
| P1 | `DATABASE_URL` set and PostgreSQL reachable at boot | Stage 1 has no mock fallback; fail fast with setup instructions |
| P2 | Mint passes format validation before any DB write or provider call | No garbage scans/jobs |
| P3 | Job row and Scan row are created in one transaction | A scan without a job (or job without scan) must be impossible |
| P4 | A job is processed only after an atomic claim (`SKIP LOCKED`) | Two workers must never process the same job |
| P5 | Report questions require a stored, completed/partial report | AI explains evidence; it never invents an investigation |
| P6 | Telegram webhook requires configured secret + matching header | Unauthenticated webhook = anyone can forge updates |
| P7 | Telegram `update_id` not seen before | Redelivery must not duplicate scans/notifications |
| P8 | Private scan requested by its owner | Existence of private scans must not leak to non-owners |

## 3. Scan lifecycle (state machine)

```
queued ──▶ collecting ──▶ analyzing ──▶ generating_report ──▶ completed
                                                              └─▶ partial
   │            │               │                 │
   └────────────┴───(attempts exhausted)──────────┴───▶ failed
```

- Statuses: `queued`, `collecting`, `analyzing`, `generating_report`,
  `completed`, `partial`, `failed`.
- Terminal statuses (`completed`, `partial`, `failed`) are **immutable**:
  any further transition attempt is rejected with `409 INVALID_TRANSITION`
  (`InvestigationService.updateInvestigationStatus`).
- `completed` requires data completeness ≥ 0.6 (existing rules engine);
  otherwise the terminal status is `partial`. **Incomplete investigations
  must never be marked `completed`.**
- `failed` is reached only when job attempts are exhausted or a stale lock
  is reaped past `maxAttempts`. Transient failures retry with backoff and
  leave the scan non-terminal.

## 4. Postconditions

**createInvestigation**
- One `Scan` (`status=queued`, unique `scanId`, progress providersTotal by depth) and one `Job` (`waiting`, attempts=0) exist; `Token` row upserted by mint.
- Caller with a user id ⇒ `visibility=private`, `ownerUserId` set. Anonymous ⇒ `visibility=public`, `ownerUserId=null` (legacy web flow).

**getInvestigation / report / token history (access rule)**
- Public scan: readable by anyone.
- Private scan: readable only when `requester.userId === ownerUserId`;
  otherwise behaves exactly like a nonexistent scan (`404 NOT_FOUND`).

**getInvestigationReport**
- Scan in queued/collecting/analyzing/generating_report ⇒ `202`-style pending result `{pending, status}`.
- Scan `failed` ⇒ `404 REPORT_NOT_AVAILABLE`.
- Scan completed/partial but no report row ⇒ `404 REPORT_NOT_FOUND` (data-integrity alarm, not a success).
- Otherwise returns the persisted report: findings with evidence rows,
  limitations, `rulesetVersion`, summary counts consistent with findings.

**Worker processing (per attempt)**
- Every provider collection (success, error, or unavailable) produces one
  `ProviderRun` provenance row.
- Findings come only from `runAllAnalyzers` + `generateReport` (rules
  engine). No finding is fabricated from provider scores or names.
- Report + findings + evidence are persisted in one transaction, and the
  scan's denormalized `riskIndicator`/`findingCount` are updated with it.
- On terminal completion with an owner who has a Telegram account allowing
  notifications: exactly one outbox `Notification` (`scan_completed`) exists.
  Its later delivery success/failure never changes the scan outcome.

**Telegram commands**
- `/scan` invalid mint ⇒ usage error, no scan created.
- `/scan` over rate limit (5/min/user) ⇒ refusal, no scan created.
- `/status`, `/report`, `/latest` see only the caller's scans (private rule).
- Duplicate `update_id` ⇒ no side effects at all.
- Every reply ≤ 4096 chars.

## 5. Invariants

| # | Invariant | Enforced by |
|---|---|---|
| I1 | Terminal scans never change status | `updateInvestigationStatus` guard (409) |
| I2 | Scan+Job creation is atomic | `PrismaScanRepository.createWithJob` `$transaction` |
| I3 | A job is claimed by at most one worker | `PrismaJobRepository.claimNext` `FOR UPDATE SKIP LOCKED` + attempt increment |
| I4 | `attempts ≤ maxAttempts`; exhaustion ⇒ job `failed` + scan `failed` | `JobRepository.fail`, stale reaper |
| I5 | Private scans are invisible to non-owners (404, not 403) | `InvestigationService.assertVisible`; repository access filters |
| I6 | Mint address is the sole token identity; names/symbols are enrichment only | `Token` upsert by mint; analyzers key on mint |
| I7 | No evidence ⇒ no risk conclusion: all-provider failure yields `partial` + info findings only | rules engine (`calculateDataCompleteness`, availability findings) |
| I8 | Findings are deterministic: same normalized context ⇒ same findings | pure analyzers (`market.analyzer.ts`) |
| I9 | Every finding in a report traces to evidence rows or is an explicit unavailable-data finding | `PrismaReportRepository.createWithFindings` |
| I10 | AI answers cite only finding codes present in the report | `GeminiExplanationService` citation validation (pre-existing) |
| I11 | Duplicate Telegram updates cause no duplicate scans/notifications | `TelegramUpdate.updateId` unique + `Notification` unique `(scanId,type,telegramAccountId)` |
| I12 | Notification failure never fails or alters an investigation | outbox dispatcher isolation (`worker` try/catch + dispatcher markFailed) |
| I13 | Secrets never appear in responses or logs | env only on server; pino redaction; webhook secret compared in constant time |
| I14 | Client validation failures are `400 VALIDATION_ERROR`, never `500` | `toAppError` AJV branch (Stage 1 fix) |
| I15 | System remains functional with AI/Telegram/providers unconfigured | optional deps degrade to recorded errors / 503s, never boot failure (except DB, P1) |

## 6. Error mapping

| Condition | HTTP | Code |
|---|---|---|
| Invalid mint / body / query | 400 | `VALIDATION_ERROR` |
| Scan/token/report not found (or private, non-owner) | 404 | `NOT_FOUND` |
| Report for failed scan | 404 | `REPORT_NOT_AVAILABLE` |
| Completed scan without report row | 404 | `REPORT_NOT_FOUND` |
| Transition out of terminal status | 409 | `INVALID_TRANSITION` |
| Report pending (AI ask) | 409 | `REPORT_NOT_READY` |
| Gemini not configured | 503 | `AI_NOT_CONFIGURED` |
| Telegram not configured / webhook secret unset | 503 | `TELEGRAM_NOT_CONFIGURED` / `TELEGRAM_WEBHOOK_NOT_CONFIGURED` |
| Webhook secret mismatch | 401 | `UNAUTHORIZED` |
| Invalid stored report shape (AI) | 500 | `INVALID_REPORT` |

## 7. Known specification debt

- Mint validation does not decode base58 to 32 bytes (see §1 note).
- Web tier has no authentication: `public` anonymous scans are readable by
  anyone holding the scan ID. Moving web scans behind accounts is a Stage 2
  decision; the data model (`ownerUserId`, `visibility`) already supports it.
- `riskIndicator` for info-only findings is `low` (rules engine behaviour,
  preserved). Consumers must pair it with `dataCompleteness`/report status;
  the frontend already warns on `partial` coverage.
