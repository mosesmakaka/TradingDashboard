# Central Intelligence API

The public research service is deployed separately at
[ziidi-central-intelligence.moseskax.workers.dev](https://ziidi-central-intelligence.moseskax.workers.dev/v1/status).
It has its own Cloudflare Worker, D1 database and schedule. The iPhone reads this
service without sending portfolio credentials, account identifiers or holdings.

| GET route | Result |
| --- | --- |
| /healthz | Service identity and runtime reachability |
| /v1/status | Edition freshness, issuer and publisher coverage, quote and AI readiness |
| /v1/edition | Research edition consumed by the iPhone |
| /v1/news | Attributed publisher headlines, image links and feed coverage |
| /v1/companies and /v1/companies/KCB | Indexed issuers and a dossier with disclosures, media, news, signals and market observation when available |
| /v1/deals | Attributed deal mentions with the underlying source link |
| /v1/events?ticker=KCB | Groups related issuer disclosures and publisher headlines by company, with source-level evidence |
| /v1/logos | NSE company artwork directory with source attribution |
| /v1/search?ticker=KCB&type=news&limit=10 | Search by text, ticker, evidence type, UTC date, offset and page size |
| /v1/market | Dated quote coverage and matched price comparisons |
| /v1/screen?q=unusual%20moves | Supported Radar screen over comparable market quotes |
| /v1/brief | Sourced briefing with optional AI synthesis |

Search type accepts disclosure, news and deal. Dates in results include an
explicit basis. A first-indexed date records discovery. Publisher dates come
from RSS metadata. A deal mention conveys the source's reporting without
establishing a completed transaction. News images use publisher URLs.
Company marks use the attributed artwork catalog below.

## Operations

Run Wrangler from the repository root with
`--config central-intelligence/wrangler.toml`. Initialize the dedicated
database with `central-intelligence/schema.sql` when bringing up a new
environment. The cron runs every six hours in UTC. The optional
`CENTRAL_REFRESH_TOKEN` secret authorizes operator-only POST /internal/index.
Supply it in the Authorization header as a bearer token through a protected
local configuration. Public requests read the saved edition.

A licensed market quote provider can be configured using the existing
`RAPIDAPI_NSE_KEY` or `MANSA_API_KEY` server setting for this service. Verify
the source's redistribution terms before publishing a quote dataset. Until
then, market data reports its provider readiness and the screen endpoint
returns 503 when it lacks comparable prices.

Workers AI can synthesize the public briefing after enabling
`CENTRAL_AI_ENABLED` on an account with a confirmed free allowance. The
database reserves at most one model attempt per UTC day. Citations must
resolve to provided evidence IDs. The deployed default serves a sourced
briefing without model inference because the billing plan could not be
verified.

## NSE company artwork

`GET /v1/logos` lists the 64 company counters in CMA Q3 2026 Table 40 plus
Quick Mart, which began trading on 12 November 2026. It includes counters
that appear in the roster with trading suspended. Funds and non-company
instruments are outside this directory. Each entry identifies the source
page, original asset and source type. The edition response carries the same
catalog as `logoDirectory` for iOS.

`GET /v1/logos/{ticker}.png` and `HEAD` serve normalized PNGs from Central
Intelligence with a 24-hour cache lifetime and a content-derived ETag. Both
HFCK and HFCB resolve to HF Group. Unmapped artwork returns 404.

To update the catalog, first reconcile the issuer with the CMA roster or
the latest listing notice. Prefer issuer artwork, followed by a regulatory
filing or a named market-data source. Verify the mark against the company
identity and add the attributed PNG under `logos/artwork`. Update
`logos/roster.json` and `logos/sources.json` together. Run
`node --test test/central-logos.test.mjs` to check coverage. Seed D1 before
deploying the updated catalog.

```sh
node central-intelligence/logos/seed.mjs > /tmp/ziidi-logo-seed.sql
npx wrangler d1 execute ziidi-central-intelligence --remote \
  --config central-intelligence/wrangler.toml --file /tmp/ziidi-logo-seed.sql
```

After deployment, fetch the directory and verify every advertised image.
Company artwork retains its original attribution. Source changes and new
listings require a catalog review.

## Company events

`GET /v1/events` accepts optional `ticker`, `type` and `limit`. Use
`deal`, `corporate action` or `results` for type and 1–30 for limit
(default 15). An omitted ticker covers the full company roster. An
invalid filter returns 400.

The endpoint derives events from recent publisher headlines and newly
indexed issuer disclosures. It returns `checkedAt`, total `matches` and
`events`, with a headline, last evidence date, distinct source count and
original evidence per event. The issuer evidence flag identifies groups
with an issuer index entry. Each item names its source, date basis and
source freshness. The matching algorithm is deterministic and can run
against saved editions. It does not need model inference.
