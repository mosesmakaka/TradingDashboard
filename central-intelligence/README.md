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
| /v1/analysis and /v1/analysis/KCB | Multi-pillar market and stock synthesis combining documents, briefings, macro context, news trends, catalysts and price action |
| /v1/companies and /v1/companies/KCB | Indexed issuers and a dossier with disclosures, media, news, signals, analysis summary and market observation when available |
| /v1/compare?tickers=KCB,EQTY | Side-by-side comparison of 2–5 roster companies with disclosures, news, events, logos and market observations |
| /v1/deals | Attributed deal mentions with the underlying source link |
| /v1/events?ticker=KCB | Groups related issuer disclosures and publisher headlines by company, with source-level evidence |
| /v1/macro | Official macro and regulatory sources (CBK, KNBS, CMA, National Treasury, NSE notices) plus macro/regulatory reporting |
| /v1/topics | Evidence grouped by topic (`deal`, `corporate action`, `results`, `macro`, `regulatory`, `market news`) with active tickers |
| /v1/logos | NSE company artwork directory with source attribution |
| /v1/search?ticker=KCB&type=news&limit=10 | Search by text, ticker, evidence type, UTC date, offset and page size |
| /v1/market | Dated quote coverage and matched price comparisons |
| /v1/screen?q=unusual%20moves | Supported Radar screen over comparable market quotes |
| /v1/brief | Sourced briefing with optional AI synthesis |

Search type accepts `disclosure`, `news`, `deal`, `macro`, `regulatory` and `official`. Dates in results include an
explicit basis. A first-indexed date records discovery. Publisher dates come
from RSS metadata. A deal mention conveys the source's reporting without
establishing a completed transaction. News images use publisher URLs.
Company marks use the attributed artwork catalog below.

## Operations

Run Wrangler from the repository root with
`--config central-intelligence/wrangler.toml`. Initialize the dedicated
database with `central-intelligence/schema.sql` when bringing up a new
environment. See the scheduled research desk below for collection times. The optional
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

## Scheduled research desk

The Worker checks publisher feeds every 15 minutes and runs issuer and market
collection once an hour at minute 15 UTC. It retains the last successful
data from a source during feed failures. A D1 lease serializes the scheduled
and operator collection paths. Apply the additive `research_days` table in
`schema.sql` before releasing the Worker.

A news tick also runs the full collection when the last completed full pass is
at least 60 minutes old and the last full attempt is at least 30 minutes old.
If quote history or issuer indexing fails, the edition can still publish new
headlines, reuse dated observations and identify which stage needs a retry.
A failed edition write preserves the previously published edition and archive.

`GET /v1/status` includes a `collection` object. `lastNewsCheckAt` and
`lastFullCheckAt` record attempts in the published edition. `lastCompleteFullAt`
advances when the full collection stages finish. Individual source availability
remains visible in the coverage fields. `overdue` flags news after 30 minutes
and full collection after 90 minutes. `issues` identifies a failed stage or
an entire source group with no currently indexed data. A fresh scheduled check
can still report partial coverage.

- `GET /v1/desk` serves the market pulse, source freshness, catalyst follow-ups
  and conditional scenarios. Supply `tickers=KCB,SCOM` to scope the follow-ups
  and scenarios to up to 20 roster companies. Coverage counts remain market-wide.
- `GET /v1/inbox` lists recently triggered research alerts. Alerts carry an ID,
  ticker, event type, headline and UTC trigger time. No subscriber data is public.
- `GET /v1/archive` returns up to 14 daily edition summaries with source links
  and coverage. Days are UTC and include the latest recorded run for that day.

The first desk build establishes a baseline without issuing historical alerts.
New evidence can qualify a developing story for an alert once. The account
Worker checks the research inbox from its existing delivery schedule, queues
only future events for opted-in accounts with registered devices and reuses
its signed Apple push transport. Deploy the account Worker with migration
`0005_research_alerts.sql` and verify a push-enabled iPhone build before enabling
remote alerts. APNs keys and watchlist account data stay in the account service.

The optional daily analyst panel gives the same bounded set of public
evidence to GPT-OSS 20B, Llama 4 Scout and Gemma 4 26B. The models review
the business transmission channel, counterevidence and next primary check
respectively. Only validated source IDs may appear in the published brief.
All three use the same Workers AI budget and require verification of the
account's included allowance before enabling `CENTRAL_AI_ENABLED`. The
collector and deterministic analysis continue with the model flag off.

## Embedded iPhone feed

`GET /v1/feed` returns a bounded, versioned set of evidence cards for
`intent=market`, `intent=following` or `intent=company`. Following takes up
to 20 NSE tickers. The company scope takes one. Each card has a kind,
attribution, source link and date basis. It can include a conditional
scenario, a publisher thumbnail or publisher-declared video and a company
logo URL. The client chooses the appropriate layout and keeps holding-based
ordering local. Only explicit watchlist scope or the public listing being
viewed is sent to the public API.

`GET /v1/sources` reports the monitored issuer, regulator and publisher
indexes. The hourly collector checks NSE listed-company announcements and
notices, CBK monetary policy and treasury bills/bonds, CMA statistical
bulletins, KNBS and the National Treasury for supported headline links, while
publisher collection parses RSS and Atom feeds from Business Daily, The
Standard, Nation Africa, Capital FM Business and The EastAfrican. The source
registry distinguishes current data, retained evidence and unavailable sources.
It does not imply that a market data license is configured.

`POST /v1/answer` accepts only the question and an optional public ticker
from the native assistant. The request has an 8 KiB body cap, a 1,200
character question cap and a non-cacheable response. Results carry the
source edition date, answer status and validated citations. The paid-use
flag remains off under the project's free-only constraint until a
hard free allowance can be verified. When enabled, question inference
shares a separate D1 allowance of at most six model attempts per UTC day.
Sourced answers and insufficient-evidence responses continue when model
calls are disabled, unavailable or exhausted.
