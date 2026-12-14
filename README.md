# Mintovra

Evidence-grounded Solana token due diligence: submit a mint address, review a
provider-backed report with Gemini interpretation when available, then explore
the same scan in a separate analytics dashboard.

**Live app:** https://mintovra.mintovra-app.workers.dev/

**Public repository:** https://github.com/phil-code-dotcom/mintovra

```text
WEB (frontend/) ──┐
                  ├──▶ Fastify API ──▶ InvestigationService ──▶ PostgreSQL
TELEGRAM BOT ─────┘        ▲                    ▲                     ▲
(src/telegram/)           │                    │                     │
                     routes (thin)      ScanWorker (PG job      Prisma
                                        queue, SKIP LOCKED)    repositories
```

Web routes, the background worker, and the Telegram bot all call the same
`InvestigationService` (`backend/src/services/investigation.service.ts`).
No interface reimplements scoring, analysis, or report generation.

## Long Tail AI Agents track

The public Git history starts on 8 December 2026, during the Long Tail
hackathon. Mintovra is a Solana token-investigation agent: it gathers available
market and security evidence, runs deterministic risk rules, and asks Gemini
to explain that evidence without changing the risk score or inventing facts.

The report is the primary result. The separate analytics dashboard exposes
persisted market, pool, trade, OHLCV, holder, token-control, creator, and
provider observations when those providers return them. Each scan is a point
in time; the activity timeline is not continuous monitoring and historical
observations are not fabricated or backfilled.

### How CoinGecko API is used

CoinGecko is a core data provider, not just a source of token names. The
backend uses its Solana Onchain API for token metadata and pools, and requests
available pool trades, hourly OHLCV, and top-holder data according to scan
depth and provider availability. Normalized observations support market and
holder findings and are persisted for the analytics dashboard. Missing values
remain unknown rather than being presented as zero. CoinGecko sources are
credited in the application and linked to the [CoinGecko API](https://www.coingecko.com/en/api).

### How Solana is used

Users submit a Solana mint address. CoinGecko requests use its `solana`
network endpoints; Helius supplies Solana token metadata, while RugCheck
provides additional Solana token-security and creator information. Mintovra
does not connect a wallet, sign transactions, or execute trades.

### Screenshots

![Mintovra landing page](docs/screenshots/landing.png)

![Evidence-grounded investigation report](docs/screenshots/investigation-report.png)

![Detailed token analytics dashboard](docs/screenshots/analytics.png)

## Quickstart (local development)

Requirements: Node ≥ 20, PostgreSQL 16+ (Docker or local install).

```bash
# 1. Database (Docker, repo root) — or point DATABASE_URL at any Postgres on :5433
docker compose up -d db

# 2. Backend
cd backend
cp .env.example .env        # defaults target localhost:5433/mintovra
npm install
npm run db:migrate          # creates tables from prisma/migrations
npm run dev                 # API + scan worker on http://localhost:3000

# 3. Frontend (new terminal)
cd ../frontend
npm install
cp .env.example .env.local  # VITE_API_BASE_URL=http://localhost:3000
npm run dev                 # http://localhost:5173
```

Health check: `curl http://localhost:3000/health` → `database: connected`.

### Try it

```bash
curl -X POST http://localhost:3000/api/v1/scans \
  -H 'Content-Type: application/json' \
  -d '{"mintAddress":"EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyEXTt1","depth":"standard"}'
# → 202 { scanId, status: "queued", ... }  (worker picks it up within ~1s)
curl http://localhost:3000/api/v1/scans/<scanId>
curl http://localhost:3000/api/v1/scans/<scanId>/report
```

Without provider API keys, scans still complete as `partial` with
"data unavailable" findings — nothing is fabricated. Add keys
(`HELIUS_API_KEY`, `RUGCHECK_API_KEY`, `COINGECKO_API_KEY`) to `.env` for
real coverage.

## Environment variables

See `backend/.env.example` for the full annotated list. Essentials:

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | **yes** | PostgreSQL connection string |
| `HELIUS_API_KEY` / `RUGCHECK_API_KEY` / `COINGECKO_API_KEY` | no | Provider coverage; missing ⇒ recorded provider errors, partial reports |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | no | Evidence-grounded AI reports and report Q&A; deterministic reports work without it |
| `GEMINI_REPORTS_PER_DAY` | no | Maximum AI report generations per UTC day (default 20) |
| `JOB_CONCURRENCY`, `WORKER_POLL_MS`, `JOB_TIMEOUT_MS` | no | Worker tuning (defaults 2 / 1000 / 600000) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` | no | Enables the bot; empty ⇒ bot disabled, web unaffected |
| `TELEGRAM_MODE` | no | `polling` (dev) or `webhook` (prod) |
| `TELEGRAM_WEBHOOK_SECRET` | no* | Required for webhook mode |
| `REDIS_URL` | no | Reserved for a future stage; **unused** (PG-backed queue) |

## Telegram bot setup

1. Talk to [@BotFather](https://t.me/BotFather), run `/newbot`, copy the token.
2. Set `TELEGRAM_BOT_TOKEN` (and optionally username) in `backend/.env`.
3. **Local dev (`polling`):** just start the backend — the bot long-polls.
4. **Production (`webhook`):** set `TELEGRAM_MODE=webhook` and a random
   `TELEGRAM_WEBHOOK_SECRET`, serve the backend over HTTPS, then register:
   `https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://YOUR.host/telegram/webhook&secret_token=<SECRET>`
5. Commands: `/start`, `/help`, `/scan <mint>`, `/status <scan_id>`,
   `/report <scan_id>`, `/latest`. Telegram scans are **private** to the
   user who created them; completion notifications arrive automatically.

## Testing

```bash
cd backend
npm test                                   # unit suite (no DB or keys needed)
# Integration test against a real test database:
createdb mintovra_test                     # or via docker/postgres client
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/mintovra_test npm run db:migrate
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/mintovra_test npm test
```

## Production / operations notes (cost-conscious)

- **Infra you actually need:** one PostgreSQL (any free tier / small VPS —
  note free tiers may not guarantee persistence or uptime; use a volume you
  control), one backend process (API + worker can run together, or split
  with `npm run worker` in a second process), HTTPS endpoint if using
  Telegram webhooks. No Redis, no paid services required.
- **Scale path:** the PG job queue (`SKIP LOCKED`) supports multiple worker
  processes today. Introduce Redis/BullMQ only when Postgres polling or
  lock contention measurably hurts.
- **Backups:** `pg_dump` on a schedule; migrations are in
  `backend/prisma/migrations` (`npm run db:migrate` = `prisma migrate deploy`
  in prod).
- **Secrets:** all provider/Telegram/Gemini keys are server-side `.env` only.
  Never put them in `VITE_*` variables.

## Stage 1 status & limitations

Stage 1 (this tree) delivered: persistent PostgreSQL via Prisma, shared
application services, PG-backed job queue, Telegram-ready architecture with
commands + notifications, expanded tests (28 unit + 1 DB integration).

Still true (see `AUDIT_REPORT.md` §5): provider coverage needs real API keys
to produce non-`partial` reports; the bot needs a real token for a first live
shake-down; web scans are anonymous/public (no web auth yet — Telegram scans
are private). `FORMAL_SPECIFICATION.md` states the behavioural contracts;
`TIME_SPACE_COMPLEXITY.md` states the performance budgets.

## Repo layout

| Path | Contents |
|---|---|
| `backend/` | Fastify API, workers, providers, Telegram adapter |
| `frontend/` | React + Vite web app |
| `docker-compose.yml` | Local PostgreSQL for development |
| `AUDIT_REPORT.md` | Phase A audit of the pre-Stage-1 codebase |
| `FORMAL_SPECIFICATION.md` | Behavioural contracts and invariants |
| `TIME_SPACE_COMPLEXITY.md` | Complexity budgets per operation |
