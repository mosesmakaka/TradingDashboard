# API, Data and Trust-Boundary Inventory — Initial Pass

This is a route-family map from source dispatch and module boundaries, not a fully validated API contract. Methods, schemas, response codes and every consumer still need a detailed audit. Authentication generally occurs before the `/api/` dispatch in both app servers; listed public exceptions are identified separately.

## Main app API families

| Route family | Owner / consumer | Access and state (static source) |
|---|---|---|
| `/healthz`, `/api/health` | `worker.mjs`, `server.js`; web status UI | Health endpoint exposes provider readiness and AI mode; `/api/health` is behind session in Worker dispatcher |
| `/auth/*` | Worker and Node auth routers; `public/auth.js`; native `Connection.swift` / `scripts/mobile-auth.mjs` | Signup, email verification, invite, recovery, claim, WebAuthn registration/login, logout and credential management in both runtimes. Native mobile PKCE handoff is mounted by the Worker only; no equivalent Node route was found. |
| `/data/portfolio.json`, `/data/prices.json` | Main Worker and Node server; browser and native AccountConnection | Authenticated, no-store account reads. Worker keys D1 rows by session user and augments prices with public market history; Node reads that tenant's portfolio/price files. A paired GET regression verifies raw Node versus archive-merged Worker prices and no tenant/archive mutation. Node allows GET/HEAD only; the Worker exact-path branch does not check the method. iPhone retries a fallback host that cannot receive the primary host-only session (F-05). See [route contract audit](ROUTE_CONTRACT_COVERAGE.md#authenticated-portfolio-and-price-data-endpoints). |
| `/api/v1/ledger/*` | `scripts/performance-ledger.js`; records/performance UI | Authenticated reads, origin-checked event writes; portfolio JSON persistence |
| `/api/v1/monitor/*` | `scripts/order-monitor.js`; monitor UI/device notifications | Worker-only dispatch. Authenticated per-user order/rule/event/device state; delivery triggered on selected writes |
| `/api/v1/research/*` | `scripts/research/index.js`; iOS Research Lab and account-backed tools | Authenticated, read-only calculations; market results include coverage statuses and reject non-representable return calculations rather than serializing them as apparently valid null values. Opportunity Radar uses a stable midpoint for even-sample MAD medians. Full per-tool response and runtime parity remain open. See [route contracts](ROUTE_CONTRACT_COVERAGE.md#main-research-api-contract-and-caller-trace). |
| `/api/v1/research-edition`, `/api/v1/research/library`, `/api/v1/search/documents` | `scripts/research-shell.js`; iOS Research Lab | Authenticated but public-only indexing is passed explicitly; portfolio load callback is separately scoped |
| `/api/v1/documents/*` | `scripts/document-desk.js`; web/iOS Document Desk | Curated public issuer/document data stored in the main app D1/fixture; distinct from private uploads |
| `/api/v1/private/documents/*` | `scripts/document-storage.js`; upload/consent UI | Authenticated and tenant-scoped; storage configuration is fail-closed in Worker, current deployment unverified |
| `/api/refresh` | `scripts/market-data.js`; dashboard refresh | Authenticated, request-origin checked; invokes a configured provider on a shared-cache miss. Node persists the merged snapshot to the tenant's price file; Worker writes only shared D1 cache/archive state and returns public quotes merged with the tenant's private price data, leaving that tenant's D1 price row unchanged. See [quote refresh trace](QUOTE_REFRESH_FLOW_TRACE.md) and [route contract](ROUTE_CONTRACT_COVERAGE.md). |
| `/api/mpesa/{preview,import,reconcile,delete}` | `scripts/mpesa-import.js`; records UI | Authenticated, size bounded, origin checked; import/reconcile/delete require explicit confirmation where applicable |
| `/api/insights` | `scripts/portfolio-assistant.mjs`; conditional web assistant caller | Runtime-dependent: Node returns 410 after session/trusted-request checks; Worker same-origin POST is gated by binding + D1 marker, accepts an 8 KiB JSON body with a 1–1,200 character question, then sends bounded portfolio-derived evidence to Workers AI. Browser uses this route only when health advertises the Worker AI gate; a failed model request shows an error without local retry. Native summaries are local. See [route contract audit](ROUTE_CONTRACT_COVERAGE.md#portfolio-assistant-endpoint-contract-and-caller-trace). |
| `/api/v1/issuer-intelligence` | Main `worker.mjs`; no tracked web/iOS direct caller | Exact public GET before the authenticated Worker API router; reads D1 `app_meta.issuer_intelligence_v1` (written by the main Worker's scheduled collector), returns 200 snapshot or 503 before first indexing. Node has no handler and returns authenticated 404. The iPhone uses the separate Central Intelligence `/v1/edition?view=iphone` API. See [route contract audit](ROUTE_CONTRACT_COVERAGE.md#issuer-intelligence-public-snapshot-endpoint). |

### Research calculation catalogue

`GET /api/v1/research` returns the catalogue. The calculation family is `POST /api/v1/research/<tool>` (both runtimes currently dispatch supported read-only GET aliases through the shell; the earlier Worker ordering defect is recorded as remediated F-11):

`radar`, `screener`, `breadth`, `movers`, `momentum`, `drawdown`, `breakout`, `relative-strength`, `correlation`, `concentration`, `stress`, `exit-targets`, `allocation-drift`, `position-size`, `reward-risk`, `book-fill`, and `order-preview`.

The engine validates fields/ranges before loading tenant portfolio or quote data. The analysis/plan calculations do not place broker orders. Order-monitor imports user-supplied order reports and reconciles reports to saved trades; it has no observed broker execution endpoint. `book-fill` and `order-preview` are modeled calculations.

### Order monitor subroutes

`GET /api/v1/monitor` returns account rules/events/imported order reports; `GET /reconciliation?id=...` and `/revisions?id=...` return per-user views. Same-origin POST subroutes are `/rules`, `/rules/remove`, `/orders/import`, `/research-alerts`, and `/device`. Import accepts bounded report batches and stores revisions; source shows push delivery code gated by provider configuration. This is report monitoring, not order placement.

### Curated document desk status

`GET /api/v1/documents`, `/api/v1/documents/<id>`, `/api/v1/documents/<id>/facts`, `/api/v1/comparisons?base=...&compare=...`, and `/api/v1/briefings?scope=...` are read-only source contracts. The checked seed asset `public/data/document-desk.json` explicitly labels its records as synthetic sample fixtures and says they were not fetched from NSE, CBK or a broker. The service persists that fixture and returns its notice/status. This is not a live filings connector. iOS status surfaces sample labels in its document rows/briefing; runtime rendering was not exercised.

## Central Intelligence API

Separate `central-intelligence/worker.mjs` exposes `GET /healthz`, logo routes `/v1/logos[/<ticker>.png]`, private/internal `/internal/index`, `POST /v1/answer`, plus allow-listed `GET /v1/{edition,news,market,macro,compare,topics,lab,analysis,brief,deals,events,desk,inbox,archive,feed,sources,status,search,screen,companies}` and ticker-qualified dossier/analysis routes. The model-team invocation is conditional; checked config sets `CENTRAL_AI_ENABLED=0`. Data is read from its distinct edition D1. No live endpoint was queried.

## Identity and data ownership observations

- Main app D1 schemas add `user_id` to credentials, sessions, challenges, invites, email tokens, portfolio rows, monitor state and related tables. `worker.mjs` lookup/query paths commonly include current `userId`; broad tenant-isolation audit is pending.
- Node server uses per-tenant local data directories and process-memory sessions/challenges; this persistence model differs from Cloudflare D1.
- Authentication contracts also differ: the Worker mounts `/auth/mobile/*` for native one-time code exchange; the Node server does not import this module or expose those routes. The native client targets the hosted Worker origin, so this is not evidence that the checked mobile app should connect to Node.
- Public market quotes are intentionally shared/cacheable, while portfolio/trade content is tenant-specific. `scripts/market-data.js` separates shared quote cache from each account's saved price history.
- Central Intelligence dataset is public/research-oriented and runs in a separate worker/database configuration from private portfolio records.
- Native upload files exist in the repository but are not listed in the Xcode target's explicit source phase. Their current call sites name missing `DocumentEncryptionKey` and `FileManagerDocumentStorage` helpers, while the target includes different encryption and storage abstractions. Combined with the founder's disabled-upload choice and fail-closed backend, treat private upload as a prototype fragment, not an available feature (F-08).
- The app's research calculations and order-monitor reports are read-only tools; no live trade-execution API was identified in the traced main app route families.
- Do not infer production database state, private data isolation, or active route access from source alone.

## Native quote-alert integration trace

The repository contains `Services/QuoteService.swift` and `Services/PriceAlertEngine.swift`, but neither file is referenced by the Xcode project; all 12 Swift files under `Services/` are outside the app and widget targets. In that uncompiled source subsystem, `PriceAlertEngine` schedules a one-minute timer that evaluates `QuoteService.shared.quotes`. The service has a refresh method that POSTs `/api/quotes/batch`, but repository search found no caller of its refresh methods and no matching endpoint in either `worker.mjs` or `server.js`; the documented connected-account quote path is `/api/refresh`. No compiled app view or application entry point references `PriceAlertEngine.shared`. No active notification behavior or production impact is established.

## Preliminary security controls observed

Static source includes `HttpOnly`, `SameSite=Strict`, conditional `Secure` session cookies; hashed session/token storage; WebAuthn challenge/origin/RP checks; same-origin checks for writes; request-body limits; rate limits for email actions; CSP, frame denial, no-referrer and no-store headers. This is a control inventory, not a complete security assessment. Cookie proxy behavior, recovery state transitions, session revocation, per-route authorization, logging, object storage policy and cross-tenant access require deeper tests.
