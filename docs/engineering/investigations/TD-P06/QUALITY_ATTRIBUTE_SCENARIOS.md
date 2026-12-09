# P06 — Quality-Attribute Scenarios and Decision Thresholds

**Classification:** measurement plan; targets remain unset pending owner decisions and representative baselines.
**Evidence baseline:** `e0d2cee973fc933027eeb465134682b20607cb6f` and P06 source maps.

## Why thresholds are not filled with guesses

The repository reveals configured behavior but not current deployment, user traffic, account-specific quota, service latency, rights, operational staffing or recovery performance. Numeric targets inserted without these inputs would look authoritative without being validated. This register defines what must be measured and what evidence closes each decision instead.

## Scenario register

| ID | Quality attribute | Stimulus and workload | Measure | Threshold / decision owner | Evidence required before architecture ranking |
| --- | --- | --- | --- | --- | --- |
| QA-01 | Account correctness and isolation | Concurrent reads and writes for multiple accounts, including retry and duplicate delivery | Cross-account leakage count; lost/duplicate updates; transaction conflict behavior; invariant violations | **TBD; zero unauthorized cross-account reads/writes is a mandatory constraint.** Founder/product owner sets supported write and recovery objective. | Contract fixtures, migration and restore scenario, concurrency/failure tests, approved privacy boundary. |
| QA-02 | Availability and recovery | Canonical account backend unavailable; separate research or model provider unavailable; failure between private-document object storage and D1 metadata writes | User-visible degraded functions; RPO/RTO; recovery/failback correctness; orphaned-object and dangling-metadata rate | **TBD.** Set an availability goal and explicit RPO/RTO before considering standby/failover. No private-document atomicity is assumed. | Measured baseline, recovery procedure, tested backups, rehearsed failover/failback, injected failure at each object/metadata boundary, reconciliation evidence and operator ownership. |
| QA-03 | Interactive latency | Representative browser and native workflows at measured concurrent load | p50/p95/p99 end-to-end latency by route, region, account size and cache state | **TBD.** Product owner defines user-facing target after baseline. | Route-level trace with external-provider time separated from app/storage time. |
| QA-04 | Cost and quota resilience | Normal workload, peak workload, retries, cron overlap and provider throttling | Requests/compute/storage by provider; monthly and daily cost; headroom; quota-exhaustion impact | **Hard stop:** no expenditure or account activation without authorization. Numeric budgets **TBD per account and aggregate**. | Account-specific terms/quotas, observed usage, load model, spend cap and fail-closed behavior. |
| QA-05 | Kenyan-market evidence coverage and freshness | NSE instruments, calendar boundaries, holidays, stale or partial source responses | Eligible issuer/instrument coverage; observation age; missingness; corporate-action completeness; source-rights status | **TBD by supported universe and product claim.** Ineligible rights/unknown provenance are mandatory exclusions. | Rights-cleared source inventory, representative market calendar, historical coverage and measured refresh latency. |
| QA-06 | Parallel provider usefulness | Freeze a rights-cleared dataset and run independent specialist tasks concurrently | Incremental accuracy/coverage/calibration over best single provider and deterministic baseline; disagreement and abstention; latency and total cost | **TBD before evaluation.** Require preregistered minimum lift and maximum cost/latency; no post-hoc threshold. | Preregistration, frozen inputs, out-of-sample evaluation, multiple-testing correction, ablation and reproducible model versions. |
| QA-07 | Failure transparency | One source/model returns stale, invalid, contradictory or missing output | Detection rate; partial-result labeling; evidence lineage; time to deterministic fallback | **Mandatory:** invalid output cannot silently appear as current evidence or execute a financial action. Other numeric limits TBD. | Schema validation, stale/failure fixtures, user copy review and logs without private payload leakage. |
| QA-08 | Privacy and data-use eligibility | Request could route public evidence, private portfolio data or secrets to an external provider | Unauthorized private-field transfer; retention/deletion coverage; policy eligibility | **Mandatory:** zero secret/session routing and no private-account transfer without reviewed authorization. | Data-flow review, provider terms, minimized payload test vectors and retention/deletion evidence. |
| QA-09 | Human understanding and calibrated trust | Traders compare single-source and multi-source research experiences | Comprehension, source checking, uncertainty calibration, overconfidence/urgency, task completion | **TBD before product experiment.** Predefine acceptable comprehension and harm indicators with participant plan. | Consented formative usability study; segment, language and accessibility coverage; preregistered analysis. |
| QA-10 | Operability and maintainability | Add/disable a provider, rotate its credentials, change its quota, or roll back a model | Change lead time; configuration errors; alert quality; rollback success; operator burden | **TBD** based on available owner/on-call capacity. No unowned production provider is eligible. | Runbook, secret lifecycle, health signals, rollback drill and accountable service owner. |

## Ranking procedure

1. Resolve mandatory constraints first: rights, privacy, account-state ownership, authorized spending and financial integrity. Any option that fails one is excluded regardless of score.
2. Define target values, workload distribution and measurement window with the product owner before collecting comparative measurements.
3. Measure the simplest deterministic/single-provider baseline on the same fixtures, cutoffs and environment as each alternative.
4. Compare alternatives on correctness, reliability, latency, coverage/freshness, total cost/quota, privacy, operability and accessibility. Publish missing data and uncertainty beside any score.
5. Run sensitivity checks: vary the most uncertain demand, cost, provider availability, freshness and user-impact assumptions; report when rankings reverse.
6. Require independent review and a rollback path before a provider or model can affect customer-facing behavior.

No score, threshold, model superiority or production readiness is established by this register.
