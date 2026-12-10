# Scheduled Operations and Health Audit

## Configured jobs in source

The checked configuration defines two separate Workers and two D1 bindings. These cron declarations show intended schedules, not proof that the Worker deployments currently run them.

| Worker | Cron | Handler behavior | Observable failure/degradation state |
|---|---|---|---|
| Main dashboard | `15 14 * * MON-FRI` (the config comment labels this 17:15 Nairobi time) | If the market provider is configured, captures a shared quote snapshot, archives market history, then evaluates monitor rules. Provider unavailability skips this branch; a capture error can fail the scheduled invocation before monitor evaluation. | User API health reports whether a provider key is configured; it does not report the last successful scheduled quote run. No persisted main-worker schedule heartbeat was found in the reviewed handler. |
| Main dashboard | `*/5 * * * *` | Runs bounded cleanup of up to 500 expired email/client-address quota hashes using migration `0007_email_send_limits_expiry.sql`; cleanup errors log a generic warning and do not stop research-alert sync or monitor delivery. It then attempts research-alert sync and calls monitor delivery, which also prunes up to 500 expired queue rows via migration `0009_monitor_delivery_expiry.sql` before checking APNs configuration. | No persisted per-run status or alert-sync/cleanup failure detail found in this path. The cron recurrence is the only evident retry opportunity. Monitor-delivery cleanup also runs on event-driven delivery calls after order imports. Deployment and migration state remain unverified. |
| Main dashboard | `10 16 * * *` | Calls `collectIntelligence` with the archived quote history. | The checked handler has no explicit catch/report state around this branch; runtime logs/alarms are not part of this repository review. |
| Central Intelligence | `15 * * * *` | Requests a full edition collection. | Edition stores collection mode, source statuses, last issues and last complete full-check timestamp. `/v1/status` derives overdue/delayed/partial state. |
| Central Intelligence | `0,30,45 * * * *` | Requests a news pass; collection planning can promote a pass to full catch-up if the previous full check is due and retry timing permits. | Status exposes stale publisher/source states and catch-up metadata. |

## Central collection resilience

`central-intelligence/worker.mjs` acquires a D1 lease with a 180-second expiry before collecting and releases it in `finally`. The conditional edition write keeps the newer `checkedAt`, and the history row is saved in the same D1 batch. `refreshEdition` retains prior quote/issuer material and marks source status when selected collection steps fail; a completed partial edition records `lastFullIssues` and does not advance `lastCompleteFullAt`. `collectionPlan` provides later news ticks an opportunity to retry a full collection. This is stronger source-level recovery behavior than the main Worker jobs expose.

Checked-in `central-collector.test.mjs` covers a missed hourly full check and catch-up, partial collection retaining dated quote/filing data while publishing new RSS, and failed edition publication preserving the last good edition while releasing the lease. Those tests are source-level synthetic evidence; they do not prove D1 production consistency, cron delivery, or Worker runtime behavior.

## Health and operational visibility

- Both Workers' `/healthz` handlers return an `ok` response without checking their D1 binding or collection freshness. They are shallow process/route probes, not readiness checks for data freshness.
- Main app `/api/health` is behind the account session and reports AI gate/provider-key readiness. It does not expose a last successful scheduled quote or alert-processing timestamp.
- Central Intelligence `/v1/status` reads the last saved edition and reports edition freshness, indexed/retained/unavailable source counts, quote date, AI brief status, collection cadence, overdue jobs and issue labels. This can surface stale or partial content if an operator/client checks it.
- Central request errors log only a stable event name and error class; main Worker errors log the request error message, while research-alert sync logs a generic warning. No centralized exception service, operational alert destination, SLO dashboard, runbook, backup/restore test or live cron alarm configuration was found in the inspected repository.

## Operational interpretation

The central collector has explicit leases, stale-data retention, catch-up logic and a health document. Main quote and alert schedules are much less observable from the app API: configuration and code define their work, but the inspected source has no durable job heartbeat or user-facing last-run status. The dashboard can report a configured provider while a scheduled capture is failing or overdue. Whether Cloudflare dashboard alarms, external monitors, retries or production runbooks compensate is unknown.

No live Worker, D1, cron invocation, provider, alert delivery, billing record or Cloudflare account was accessed. Deployment state and actual schedule execution remain unverified.
