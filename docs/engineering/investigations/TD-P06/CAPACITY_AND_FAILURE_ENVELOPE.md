# P06 — Capacity and Failure Envelope

**Classification:** architecture planning based on the P02 worktree resource/cost model and checked source configuration. Numbers are hypothetical, not observed account usage, a capacity commitment, an SLO or a billing forecast.
**Baseline caution:** P02's resource record uses the product snapshot `dc58a8582c053c630cd1f79a3b29b7f8d640e71c`; later foreground-refresh estimates are labeled current-worktree source in that record. Agent 3 must reconcile the committed revision before P06 cites the detailed model as baseline evidence.

## Demand envelope already modeled by P02

P02 models three main-Worker and two Central-Worker cron schedules: **386 configured invocations on weekdays and 385 on weekends**. The account-level plan, deployed schedule activity, route counts, billing, provider subscriptions and actual user activity remain unknown.

| P02 hypothetical case | Modeled requests/day | D1 rows written/day | Stored account data | Interpretation |
| --- | ---: | ---: | ---: | --- |
| Five daily users, eight Worker-handled requests each plus schedule count | 426 | 10 | 0.49 MiB | Development reference only. |
| 1,000 daily users under the same eight-request assumption | 8,386 | 2,000 | 97.66 MiB | Illustrative volume, not measured capacity. |
| 100,000 daily users, baseline account traffic plus configured schedules | 800,386 | 200,000 | 9.54 GiB | Exceeds the Free reference limits recorded in P02 for daily Worker requests, D1 writes and D1 storage. |
| 100,000 daily users with P02's additive one-hour Today refresh scenario | 2,400,386 | Not modeled for this row | Not modeled for this row | Adds 16 public-research requests per active user-hour; does not establish D1 growth or production bill. |

The P02 record compared these scenarios with Cloudflare's published Free reference limits at the time checked. It also explicitly says the authenticated account's plan, billing totals and service activity were not verified. These figures are useful to reject “free is automatically enough at 100k users”; they do not prove current limits, account status or actual overage.

The 4,150-user/one-hour scenario in P02 is an arithmetic edge near 100,000 daily Worker requests when the assumed baseline and 15-minute refresh are combined. P02 warns it has essentially no margin for retries, other routes or other traffic. It is not a launch cap. A safe pilot limit must reserve headroom for authentication, browser refresh, native reloads, schedules, failures and non-pilot traffic, then be measured in the actual deployment.

See the detailed assumptions, route count and dated pricing sources in the P02 [resource and cost baseline](../TD-P02/RESOURCE_AND_COST_BASELINE.md). No request or billing telemetry was queried in this P06 slice.

## Workload placement and shared budgets

1. Keep interactive account reads/writes on one selected canonical account plane. A secondary compute provider must not receive direct write authority to the ledger/account database.
2. Keep public source ingestion, transformation and offline evaluation separate from account traffic. If Azure or another provider executes a job, pass the minimum public/rights-cleared input and return an idempotent, versioned result to the declared canonical research owner.
3. Enforce both per-provider limits and a **product-wide** concurrency/request budget. A separate free allowance at each provider does not add up to a shared free guarantee; retries and fan-out count against the aggregate budget.
4. Reserve capacity for sign-in, portfolio display and explicit user refresh. Background research/model evaluation should be delayed or shed before those paths are starved.
5. Budget cost for ingress/egress, database, storage, logs, queue, scheduled invocations, AI/model calls and failed/retried work. A cost alert is not a hard spend cap; a disabled provider and a product-level kill switch are required for an authorized experiment.

## Failure scenarios and proposed user behavior

| Failure | Containment rule | User-visible state | Evidence before release |
| --- | --- | --- | --- |
| Canonical account service unavailable | Do not redirect writes to an unverified second account store. Permit only explicitly safe cached/read-only views; queue no mutation without idempotency and ownership. | Account data unavailable or dated/read-only; never imply a save succeeded. | RPO/RTO, backup/restore, session and write-path parity, failover/failback test. |
| Public source stale, partial or rights-ineligible | Stop ingestion for that source; keep last eligible item with its as-of time, or omit it. Do not retry unboundedly. | Source stale, partial, missing or unavailable; show affected issuer/period coverage. | Source terms, freshness threshold, source-level failure and duplicate tests. |
| One model times out, is throttled or returns invalid schema | Cancel at its deadline; quarantine invalid output; allow independent tasks to finish; synthesize without that role when policy allows. | Identify which specialist is missing and which evidence supports the remaining result. | Deadline, schema, quota/timeout, disagreement and partial-result experiments. |
| Azure Student credit expires or job quota is reached | Stop/reject new Azure work; preserve completed signed/attributed result metadata if permitted; continue unaffected canonical account/research paths. | Evaluation queued/deferred/unavailable; no implication of a live prediction. | Exact subscription/terms/region/quotas, expiry monitor, hard application quota and disabled-provider drill. |
| Shared schedule or concurrent source runs overlap | Use per-dataset idempotency and a lock at the ownership boundary; back off on contention; do not assume one provider's lease coordinates another. | Freshness timestamp and deferred/partial state. | Cross-worker overlap simulation, request counts and canonical write-owner evidence. |
| Global budget exhausted | Stop optional background/model fan-out first; preserve authentication and account read/write safety within their reserved budget. | State that enhanced research is delayed or unavailable; do not silently downgrade evidence quality. | Account-level usage view, enforced global budget, alert/kill switch and quota-failure rehearsal. |

All failure rows are target requirements. Checked schedules and catch blocks do not prove these user-visible behaviors currently exist.

## Breakpoint questions before scaling

- At what concurrent account-write rate does the selected store's latency or conflict rate breach the account objective?
- At what issuer/source count, content size and refresh cadence do collection CPU, storage, and permitted-source quotas exceed the workload budget?
- Which tasks have a measured p95/p99 latency or cost improvement when dispatched to a specialist provider versus one deterministic or single-provider baseline?
- How much request headroom remains after schedules, Today refresh, browser quote refresh, native reloads, retries and optional inference are all counted together?
- Does a secondary provider improve availability if its identity, data access, region, account limits or credit lifetime are independent failure points?

Until these are measured, capacity is **unknown beyond the modeled examples**. Do not convert a tier arithmetic boundary into a user cap or a multi-cloud design into an availability claim.

## Evidence and exclusions

- Source schedule reconstruction: [P06 scheduled work](SCHEDULED_WORK_AND_INTEGRATION.md).
- State ownership/failover boundary: [P06 route and state map](ROUTE_AND_STATE_OWNERSHIP.md) and [architecture options](ARCHITECTURE_OPTIONS.md).
- Student account and shared-provider safety constraints: [P02 Azure/multi-provider plan](../TD-P02/AZURE_SECONDARY_CLOUD_PLAN.md).
- No production load test, live provider request, Azure account inspection, resource creation, test suite, build, deployment, billing query, customer-data access or Git operation was performed.
