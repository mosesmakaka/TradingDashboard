# P06 — Scheduled Work and Cross-Service Integration

**Baseline:** committed entrypoints and deployment configuration at `e0d2cee973fc933027eeb465134682b20607cb6f`. This records configured source behavior only; no scheduled job or live endpoint was invoked.

## Configured schedules

| Deployment unit | Cron expression | Source handler branch | Work initiated | Primary state boundary |
| --- | --- | --- | --- | --- |
| Main account Worker | `15 14 * * MON-FRI` | `worker.mjs` scheduled fallback branch | Captures market-day data/history when market data is available, then evaluates the order monitor | Main Worker `DB` and configured market-data provider |
| Main account Worker | `*/5 * * * *` | Explicit five-minute branch | Pulls research alerts when APNs is configured and a subscription exists; then runs push delivery | Main `DB`, Central Intelligence fixed HTTPS inbox, APNs |
| Main account Worker | `10 16 * * *` | Explicit daily branch | Calls `collectIntelligence` using the main Worker D1 and market-history loader | Main Worker `DB` |
| Central Intelligence Worker | `15 * * * *` | `scheduled()` selects `full` | Calls `collectWithLease(..., "full")` to refresh its public research edition | Separate Central Intelligence `DB` |
| Central Intelligence Worker | `0,30,45 * * * *` | `scheduled()` selects `news` | Calls `collectWithLease(..., "news")` | Separate Central Intelligence `DB` |

These are configured cron strings from two Wrangler files, not proof that either deployment is active. The main Worker has three expressions; Central Intelligence has two. Both files set `workers_dev = true`, which is local/configuration evidence only.

## Source-level integration flow

```mermaid
sequenceDiagram
  participant Main as Main Worker scheduler
  participant MainDB as Main D1
  participant Central as Central /v1/inbox
  participant APNs as Apple Push Notification service
  Main->>Central: GET fixed inbox URL (only when APNs and subscription gates pass)
  Central-->>Main: public research alerts
  Main->>MainDB: normalize, deduplicate, queue alert delivery
  Main->>APNs: scheduled delivery from Main D1 queue
```

The cross-Worker request uses a fixed HTTPS URL in `scripts/research-notifications.mjs`; it is not configured as a Cloudflare service binding. On the main Worker, the five-minute branch catches synchronization errors, writes a generic “deferred” warning and continues to delivery. The alert-fetch path checks for configured APNs credentials and an existing research subscription before requesting the inbox. This does not show production configuration, whether the source returns data, or whether APNs delivers any message.

## Parallel collection and state

Both Workers import `scripts/issuer-intelligence.mjs` and call `collectIntelligence` with their own `env.DB`. The main Worker does this on its daily `10 16 * * *` branch; Central Intelligence does so within its edition refresh path. Their D1 bindings are separately named in the root and Central Wrangler files. The source therefore shows two independent collection executions and stores, plus the narrower alert transfer above. It does not show one shared source-of-truth record, a cross-store version/reconciliation contract, or a single quota/cache owner.

Central edition collection also fans out across publisher sources with `Promise.all`; per-source failures are caught and can retain prior data with retained/unavailable status. That yields partial editions rather than a single all-or-nothing transaction. Exact source coverage and publication freshness require their separate data records; successful Worker invocation alone does not establish a fresh edition.

## Failure and concurrency properties visible in source

- Central Intelligence uses a D1 lease in its own database before collection; it is not a lock shared with the main Worker's independent database or scheduled collection.
- The main Worker's five-minute alert job catches inbox errors and continues. That path does not propagate a failed Central request as a Worker schedule failure.
- The main Worker runs order-monitor evaluation and delivery on separate trigger paths; D1 tables are shared within the main Worker, while push delivery uses separate outbound APNs requests.
- Central's public answer route reads its current edition. Its deterministic answer can be returned from public evidence; optional model enhancement is controlled in dirty `central-intelligence/team.mjs` at admission, not by a route-level authentication check. No inference was invoked.
- Cron triggers, code-level leases, catch blocks and source URLs do not establish actual overlaps, request volume, provider limits, retries, delivery guarantees, or observed staleness in deployment.

## Evidence anchors

- [Main Worker cron configuration](../../../../wrangler.toml#L23) · [main scheduled handler](../../../../worker.mjs#L769)
- [Central Worker cron configuration](../../../../central-intelligence/wrangler.toml#L17) · [Central scheduled handler](../../../../central-intelligence/worker.mjs#L210) · [lease acquisition](../../../../central-intelligence/worker.mjs#L190)
- [Main issuer-intelligence collection](../../../../worker.mjs#L769) · [Central edition refresh](../../../../central-intelligence/worker.mjs#L130)
- [Alert sync URL and gates](../../../../scripts/research-notifications.mjs#L3) · [scheduled alert invocation](../../../../worker.mjs#L775)
- [APNs sender](../../../../scripts/order-push.mjs#L1)
- **Dirty worktree only:** publisher fan-out and AI team modules (`central-intelligence/feed.mjs`, `central-intelligence/team.mjs`). Treat behavior in those files as worktree observations, not the recorded `HEAD` baseline, until a separately reviewed commit is recorded.

## Architecture implications still open

1. Decide whether market/issuer collection should have one canonical writer, or whether separate stores serve distinct defined products. Compare source-rights requirements, freshness, latency, outage isolation and cost before selecting.
2. Define what the main Worker should do if Central is stale, unavailable, partial or returns duplicate/conflicting alerts; preserve public evidence without claiming successful delivery.
3. Measure duplicate upstream collection and the source-specific request budget before creating parallel multi-provider fetches. Concurrent providers should be partitioned by a stated data role and rights, not simply called in parallel.
4. Define per-deployment budgets, schedule ownership, lock scope, idempotency, deadlines, retry/backoff, and operator-visible health signals. Current source/config do not establish account-level quotas or service-level objectives.

No deployment, schedule execution, provider call, APNs request, account lookup or cost measurement was performed for this reconstruction.
