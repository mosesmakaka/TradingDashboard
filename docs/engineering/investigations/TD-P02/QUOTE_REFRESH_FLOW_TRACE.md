# Market Quote Refresh — End-to-End Source Trace

## Scope and evidence

This trace follows the authenticated web dashboard's first-load, scheduled and manual quote refresh through the UI, API dispatch, provider selection, shared-cache and account snapshot/archive paths, and back into visible price dates and error status. It compares Node and Worker behavior at the pinned P02 source revision `dc58a8582c053c630cd1f79a3b29b7f8d640e71c`. This is source evidence plus inspection of existing market-data tests; no live provider, account or deployment was accessed.

## Refresh lifecycle

| Stage | Behavior | Evidence and limits |
|---|---|---|
| Dashboard startup | The app loads portfolio and prices first, fetches `/api/health`, then enables refresh only when the health response advertises it. It checks immediately on dashboard start, repeats a one-minute timer with a 30-minute eligibility interval, and rechecks on visibility and online events. | `public/js/app.js`; saved data remains usable if health is unreachable. The provider's live availability is not established by the health payload. |
| Manual or scheduled refresh | `refreshPrices()` prevents overlapping requests, disables the refresh button, shows a polite status message, and posts to `/api/refresh`. Success replaces the in-memory price history and rerenders the dashboard. Failure keeps the saved state and reports “Showing saved values.” with the error. | `public/index.html`; `public/js/app.js`. No browser runtime scenario was exercised in this pass. |
| API trust boundary | Both dispatchers require an authenticated account before serving app APIs and enforce trusted/same-origin checks for refresh writes. Node calls the shared refresh module with that user's price reader/writer and shared cache store. Worker calls the same module with D1-backed account data and its shared cache/archive. | `server.js`; `worker.mjs`; `scripts/market-data.js`. The host's production route and applied bindings are unverified. |
| Provider and shared cache | RapidAPI takes precedence when its server secret is configured; otherwise MansaAPI is selected. Provider replies must have valid symbols, prices and a valid observation timestamp. Requests have a 10-second timeout. The normalized public quote cache is shared, has a 30-minute TTL, and in-flight requests are coalesced; Worker refresh uses a D1 lease to coordinate callers. | `scripts/market-data.js`; existing `test/market-data.test.js` covers normalization, provider precedence, cache reuse, timeout/error preservation and tenant-separated price writes. No secret value was read. |
| Node persistence | The provider snapshot is merged into the tenant's price history by session/source, preferring newer observation/capture metadata. The account price file is then written. The cache stores provider quotes, not user portfolio data. | `scripts/market-data.js`; `server.js`. Failure to read or save account prices returns an error and does not report successful refresh. Live disk state was not examined. |
| Worker persistence and history | Worker refresh captures the shared snapshot into the dated `nse-day/*` archive. The response combines that market history with the user's prices. On later dashboard data reads, the shared archive is merged into that user's response; the provider cache remains shared while portfolio and account records are user-scoped. | `scripts/market-data.js`; `worker.mjs`. Actual D1 rows, retention and deployed schedules were not observed. |
| User-visible provenance | The web keeps the snapshot's provider, date, observation timestamp and cache time, shows the latest snapshot date, marks older/missing holding quotes, and publishes refresh progress in status regions. An automatic refresh preserves in-progress M-Pesa mapping controls. | `public/js/app.js`; `public/index.html`. Formatting and screen-reader announcements require browser acceptance. |

## Failure behavior and constraints

- Missing credentials, invalid provider responses, upstream errors, quota exhaustion and account-price storage failures return explicit errors; the refresh module does not replace saved prices on provider or write failure.
- A provider cache hit is still a dated snapshot, not evidence that the underlying observation is current. The dashboard can label older holding quotes against the latest snapshot, while history calculations have separate freshness rules documented in F-19.
- Opening and retry cadence describe application behavior in source. They do not prove a provider key exists, that a refresh succeeds, or that a user receives a quote with exchange-session freshness.
- The Node and Worker persistence paths differ: Node writes the user's price file; Worker archives shared daily snapshots and merges them into per-account reads. This is intentional separation of public market observations from private portfolio data, but live storage behavior remains unverified.

## Verification boundary

The existing market-data tests cover normalized provider fixtures, shared public caching across two synthetic users, provider failures preserving prior account prices, and Worker capture behavior. This trace did not rerun tests or invoke real providers. Production secret configuration, vendor terms, actual refresh cadence, live cache contents and account-specific D1/file state remain unverified.
