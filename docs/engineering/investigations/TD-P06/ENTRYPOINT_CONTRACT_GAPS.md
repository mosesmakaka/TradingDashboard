# P06 — Node and Worker Contract Gaps

**Classification:** source-level comparison of committed entrypoints at `e0d2cee973fc933027eeb465134682b20607cb6f`. It is not a complete OpenAPI inventory or live/deployed verification.
**Scope:** `server.js`, `worker.mjs`, clean shared route modules and checked browser caller. Shared M-Pesa and performance-ledger modules were dirty at admission; their current detailed behavior is excluded from baseline claims.

## Shared account route families

| Route family | Node behavior | Main Worker behavior | Contract implication |
| --- | --- | --- | --- |
| `GET /api/health` | Requires a session via the `/api/` gate; reports `ai: false`, `assistance: "on-device"`, quote-refresh availability and market-data status. | Requires a session; reports whether the AI binding plus D1 feature marker enable the model route, assistance mode, and market-data status. | One endpoint describes host-specific capabilities. Browser selection is correct only when served from the same host's matching health response; health shape and error semantics need a versioned contract. |
| `POST /api/refresh` | Requires session and `trusted(req)`; invokes shared market refresh with a Node file-backed price loader/writer and local cache store. | Requires session and same-origin; invokes shared refresh with Worker bindings/D1; schedules a market-history/order-monitor tick through `waitUntil`. | Route name and shared refresh implementation hide different persistence/cache adapters and Worker-only follow-up work. Freshness, write durability and completion semantics are not interchangeable. |
| `POST /api/insights` | Requires session and trusted request, then returns `410` directing the user to on-device AI. It does not read the request body in this branch. | Requires session and same-origin; returns `503` if AI is disabled; otherwise accepts a bounded body, validates a question up to 1,200 characters, builds portfolio evidence and calls Workers AI. | Material product/API divergence: same route is intentionally unavailable on Node and provider-backed on Worker. The current health flag lets the browser choose local vs hosted behavior, but native and future clients need explicit capability negotiation and stable response schemas. |
| Private documents | Non-production handler uses a memory backend; `NODE_ENV=production` returns `503`. | Requires a configured durable backend; missing or memory configuration returns `503`; storage may use configured KV or S3-compatible bindings. | “Same private document API” is not a portability guarantee. Availability and durability differ by host/configuration. Do not treat Node memory as recoverable storage. |
| Research shell and alpha tools | Same shared read-only modules; loaders read tenant JSON files, and vector adapter comes from Node options. | Same shared read-only modules; loaders read account D1 rows and Worker market history; vector adapter comes from the Worker environment. | Shared route code reduces calculation/serialization drift, but host storage, history enrichment and search adapter remain different. Source-level parity does not establish equivalent output for the same account/data. |
| Document desk | Loads the checked static JSON fixture (or injected test fixture) for each request. | Loads a fixture into the main Worker's D1 on first access, then reads sources, documents, facts and briefings from D1. | The endpoint family can expose data with different lifecycle and persistence semantics. Compare version, seed state, freshness and update ownership before treating results as equivalent. |
| M-Pesa import and performance ledger | Same route dispatches and shared handler names, but persistence callbacks read/write Node tenant files. | Same route dispatches and shared handler names, but persistence callbacks read/write D1. | Dispatch shape is similar; imported shared modules were dirty at admission, so detailed committed schemas/branches and exact handler contracts must be reviewed from baseline before closing parity. |

## Caller observations

- The checked browser reads `/api/health`, selects local/on-device assistance when `backend.ai` is false, and calls `/api/insights` only for the hosted mode. It calls `/api/refresh` from its quote-refresh flow. See [browser AI selection](../../../../public/js/app.js#L1275), [health lookup](../../../../public/js/app.js#L1371) and [refresh caller](../../../../public/js/app.js#L1318).
- The checked iOS connection layer calls `/api/refresh` in foreground quote refresh. Its two account/private-research origins are current-worktree-only because the relevant Swift files were dirty at admission; they are not included here as baseline architecture facts.
- Source caller and route wiring do not demonstrate that a client reached a deployed host, that a provider was enabled, or that a user completed the flow.

## Security and failure behavior requiring a common contract

1. Both route families place authentication before ordinary `/api/` dispatch. An unauthenticated Worker `/api/` request returns JSON 401. Node's `requireSession` redirects unauthenticated GET/HEAD requests with 303 to `/login` and returns JSON 401 for other methods. Clients therefore cannot assume identical status/redirect behavior.
2. Node `trusted(req)` and Worker `sameOrigin(request)` are different guard functions. Both appear before sensitive refresh, M-Pesa writes and AI behavior, but equivalence across proxy, host, origin and forwarded-header cases is unproven.
3. Worker route results are wrapped in security headers; Node uses `sendJson`/`serveFile` paths with its own headers. Header parity, cache behavior, cookie attributes, status branches and response schemas need direct comparison.
4. Worker `/api/insights` can expose account context to a hosted model when configuration gates pass. Node's checked route avoids hosted inference. A future multi-provider design needs an explicit per-request data classification and consent boundary; provider availability must never imply permission to send account data.

## Bounded conclusions and next steps

- Node and Worker are currently better described as two related adapters with overlapping URL families than as interchangeable backends.
- The largest confirmed API semantic mismatch in this slice is `/api/insights`; the largest data-lifecycle mismatch is document desk fixture versus D1-backed rows; the largest account-state mismatch remains tenant files versus D1.
- Do not select active-active replication as a parity mechanism. First define the canonical account owner, versioned schemas, error/status contract, idempotency, freshness, and migration/recovery path.
- Next compare authentication route branches and cookie/session schema; then compare all method/status/field branches from clean baseline copies of shared M-Pesa and performance-ledger modules via Agent 3; finally map each browser and iOS call to those contracts.

No route, model, database, external provider, test, build or deployed service was invoked for this comparison.
