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
| /v1/search?ticker=KCB&type=news&limit=10 | Search by text, ticker, evidence type, UTC date, offset and page size |
| /v1/market | Dated quote coverage and matched price comparisons |
| /v1/screen?q=unusual%20moves | Supported Radar screen over comparable market quotes |
| /v1/brief | Sourced briefing with optional AI synthesis |

Search type accepts disclosure, news and deal. Dates in results include an
explicit basis. A first-indexed date records discovery. Publisher dates come
from RSS metadata. A deal mention conveys the source's reporting without
establishing a completed transaction. Company artwork stays on issuer and
publisher hosts. The app provides local marks when issuer artwork is absent.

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
