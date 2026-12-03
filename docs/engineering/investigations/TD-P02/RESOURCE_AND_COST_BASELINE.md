# Resource and Cost Baseline

This is a usage model for the checked TradingDashboard source at `dc58a8582c053c630cd1f79a3b29b7f8d640e71c`, supplemented with a read-only Cloudflare control-plane snapshot on 2026-12-03. Public pricing was checked on 2026-12-02. The snapshot establishes configured resources, not invoice totals, service activity or supplier agreements.

## Read-only Cloudflare account snapshot (2026-12-03)

The authenticated Cloudflare connection exposed one account matching the project. Read-only API calls found:

| Resource | Observed state | Cost interpretation |
|---|---|---|
| Workers | `nse-portfolio-dashboard` and `ziidi-central-intelligence`; both report `usage_model: standard`, `fetch` and `scheduled` handlers. Latest deployment timestamps were 2026-12-02 and 2026-11-27 respectively. | `standard` identifies the script usage model; it does not reveal the account subscription plan or current bill. |
| Main Worker bindings | AI, Assets, D1, plus secret bindings for auth setup, MansaAPI and RapidAPI. Secret values were not requested or read. | A binding proves configured integration metadata, not that a provider key works or a feature is active. The AI route additionally checks the D1 feature marker. |
| Central Worker bindings | AI, D1, a plain-text `CENTRAL_AI_ENABLED` binding, and one secret binding. | Binding values were not collected in this snapshot. Source config says central AI is disabled; deployed flag value remains unverified. |
| Scheduled triggers | Main Worker: `10 16 * * *`, `15 14 * * MON-FRI`, and `*/5 * * * *`. Central Worker: `0,30,45 * * * *` and `15 * * * *`. | These match the broad source schedule inventory; listing a trigger does not prove a successful run. |
| D1 databases | Three production-version databases were listed: Central Intelligence (712,704 bytes), main staging (126,976 bytes), main production (397,312 bytes). Combined reported `file_size`: 1,236,992 bytes (about 1.18 MiB). | Current API-reported size is a point-in-time account value; it does not include future growth or establish migration state. |
| R2 buckets | Listing failed with an API response asking that R2 be enabled through the dashboard. | No R2 bucket inventory could be established; do not treat optional object storage in config as an active paid resource. |
| Worker Observability usage | The API returned 0 events and an empty breakdown for the preceding 30 days. | This is an observability event counter, not a billing/request-usage total. It may reflect what was ingested by that API; it cannot certify zero requests or zero cost. |
| Billing usage | Billing usage and billable-usage endpoints returned HTTP 403 authentication/permission errors. | No invoice, plan, metered request totals, CPU, D1 usage charges or current spend was obtained. |

The snapshot used read-only account, Worker, schedule, D1, R2, observability and billing endpoints. It did not read Worker source content, secret values, D1 user rows, or alter any resource. It was limited to the currently connected Cloudflare account.

## Work the configuration schedules

| Activity | Nominal cadence | What affects the work done |
|---|---:|---|
| Main Worker notification check | 288 invocations/day | The research inbox request requires push configuration and a subscriber. The cron requests a delivery batch of up to 10 queued items. Other paths can also trigger delivery. |
| Main Worker issuer and quote collection | One issuer run daily and one quote run per weekday | Quote capture requires provider configuration. Failed capture can stop monitor evaluation for that invocation. |
| Central Intelligence | 24 full and 72 news triggers/day | Lease contention or an already published edition can skip work. News ticks can perform a full catch-up. |
| Both Workers combined | 385 planned invocations on weekends and 386 on weekdays | Counts describe cron configuration before optional work, catch-up within existing invocations, retries, or platform delay. |

The browser can request a quote refresh on opening and periodically while visible. The 30-minute shared cache and locking reduce repeated provider calls within a cache scope. The two Workers use separate D1 bindings, so their provider caches are separate. Provider quotas and request charges depend on the actual plan and cache misses. The 90-snapshot quote archive query limits what each response retrieves. The reviewed quote archive writer upserts by date and has no age-based deletion in that path. Read limits therefore leave storage growth to be measured separately. See [scheduled operations](SCHEDULED_OPERATIONS_AUDIT.md) and [account data lifecycle](ACCOUNT_DATA_LIFECYCLE.md).

## Hypothetical steady activity

Assume one daily session per active user, eight Worker-handled requests per session including one quote-refresh request, 30 D1 rows read and two written per user per day, 100 KiB of retained account data per user in the modelled cohort, and 100 KiB of API response payload per session. Add 386 scheduled invocations per day as a conservative daily count. D1, retained data and response columns represent only the user activity assumptions. Optional inference is off for all rows. The development reference uses five hypothetical active users. No row reflects actual analytics.

| Daily users | Worker invocations/day | D1 rows read/day | D1 rows written/day | Account data | API responses/day |
|---:|---:|---:|---:|---:|---:|
| 5 | 426 | 150 | 10 | 0.49 MiB | 0.49 MiB |
| 100 | 1,186 | 3,000 | 200 | 9.77 MiB | 9.77 MiB |
| 1,000 | 8,386 | 30,000 | 2,000 | 97.66 MiB | 97.66 MiB |
| 10,000 | 80,386 | 300,000 | 20,000 | 0.95 GiB | 0.95 GiB |
| 100,000 | 800,386 | 3,000,000 | 200,000 | 9.54 GiB | 9.54 GiB |

Cloudflare lists 100,000 Worker requests per day on Free. Its published D1 Free limits include five million daily rows read, 100,000 daily rows written and 5 GB of total storage. Under the model, the 100,000-user tier exceeds the Worker request, D1 write and storage limits. The lower tiers fit these illustrative counters. Per-invocation CPU, row scans, indexed writes, cron work, inactive accounts and other workloads could change that result. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)

For a 30-day month, the largest tier models about 24.0 million Worker invocations. At an assumed five CPU milliseconds per user request, user traffic consumes 120 million CPU milliseconds. Using published Standard pricing, the subscription, request overage and user-request CPU overage subtotal about **US$11/month**. Cron CPU, database storage, provider fees and any optional services still need separate estimates. This subtotal is illustrative and cannot support an operating budget. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)

## Optional services and measurement priorities

- **Workers AI:** Both configs declare bindings. Central’s checked flag is off. Its optional path is bounded by one daily panel of up to four calls and six enhanced answers of up to two calls each. Main portfolio inference has a separate D1 marker. Measure model usage in neurons before enabling it. Public pricing lists a 10,000-neuron daily allocation and paid overage. [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- **Market data, email, push, optional storage and monitoring:** Source describes provider integrations or configuration gates. Actual subscriptions, allowances, data rights, account limits and any spend remain unknown.
- **P15 measurement inputs:** Billing API access is currently blocked by permission, and the 30-day observability endpoint returned zero events rather than a billing metric. Obtain an authorized cost/usage view or invoice export; then gather per-route invocations and CPU, D1 rows scanned and written, archive size and growth, provider cache hits by Worker, alert backlog, response bytes, and AI usage if already active. Separate peak usage from daily averages and choose thresholds for both before estimating production cost.
