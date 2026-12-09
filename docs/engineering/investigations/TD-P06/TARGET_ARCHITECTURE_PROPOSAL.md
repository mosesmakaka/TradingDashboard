# P06 — FIOS Target Architecture Proposal

**Status:** working proposal for P06 review; not approved, implemented, deployed or a final ADR.
**Evidence baseline:** committed source at `e0d2cee973fc933027eeb465134682b20607cb6f`, predecessor P02/P05 plans, and the scoped P06 maps. Changes in dirty worktree paths remain separately labeled.

## Decision statement

Evaluate a **single account-state owner plus concurrent, workload-specific public research and model/compute providers**. Keep the product clients on one stable FIOS contract. Keep deterministic financial calculations and account writes inside the selected account trust boundary. Run independent public-data collection, offline model evaluation and bounded batch computation concurrently only when source rights, quota, latency/cost, provenance and incremental value have been demonstrated.

The P02 Azure plan proposed Cloudflare as the app-facing gateway and account-state source of truth. This proposal keeps that as the leading starting hypothesis because the main Worker already has account routes and D1, while Central Intelligence has public-research routes and a separate store. P06 has not yet verified deployment ownership, account-specific quotas, contract parity, recovery, or a requirement to keep Node as a supported host. The owner and eventual platform remain decision items.

## Proposed context and trust boundaries

```mermaid
flowchart LR
  subgraph Clients[FIOS clients]
    Web[Web/PWA]
    Apple[iPhone app]
  end

  subgraph Account[Single account trust boundary]
    Gateway[Stable FIOS API and auth]
    AccountCore[Account data adapters and deterministic calculations]
    AccountStore[(One canonical private account store)]
    JobRegistry[(Bounded job status and result metadata)]
    Gateway --> AccountCore
    AccountCore <--> AccountStore
    Gateway --> JobRegistry
  end

  subgraph Public[Public research trust boundary]
    ResearchAPI[Public research API and evidence validator]
    ResearchStore[(Canonical public research records)]
    ResearchAPI <--> ResearchStore
  end

  subgraph Providers[Eligible specialist providers]
    CF[Cloudflare scheduled/source workers]
    Azure[Azure Student prototype compute]
    Free[Other verified eligible providers]
  end

  Web --> Gateway
  Apple --> Gateway
  Gateway -->|public evidence request| ResearchAPI
  CF -->|rights-cleared public observations| ResearchAPI
  ResearchAPI -->|bounded public-only evaluation job| Azure
  ResearchAPI -->|independent public source/model tasks| Free
  Azure -->|versioned result + provenance| ResearchAPI
  Free -->|versioned result + provenance| ResearchAPI
  ResearchAPI -->|evidence, timestamps, disagreements, partial state| Gateway
```

The Azure and “other provider” edges are proposals conditional on exact subscription, region, license, request budget and terms checks. No external provider has default access to portfolio data. The diagram does not describe the current runtime: the checked source has two Workers with separate D1 bindings, Node file-backed account state, and a narrow scheduled Central-to-main HTTPS inbox pull.

## Service and data ownership

| Domain | Proposed owner | Data and mutation rule | Current/source difference |
| --- | --- | --- | --- |
| Identity and account API | One selected app-facing account service | Own auth policy, sessions, account reads and authorized writes. Node/Worker switch must not imply session replication. | Node identity state and process-local sessions differ from Worker D1 identity/session state; mobile auth is Worker-only in checked source. |
| Private portfolio and ledger | One canonical private store | Only the account core can mutate. Financial calculation inputs include as-of time, currency, fees and source provenance. | Node stores tenant JSON; main Worker stores D1 rows. No cross-host write synchronization was found. |
| Private documents | Account service coordinates D1 metadata and a namespaced encrypted-object store | Treat upload/delete as recoverable multi-step operations with idempotency, explicit lifecycle state and reconciliation; do not imply a cross-store transaction. | The checked handler writes/removes object bytes and D1 metadata in separate steps, so a partial failure can orphan ciphertext or leave metadata for a missing object. See [tenant state boundaries](TENANT_STATE_BOUNDARIES.md). |
| Public source observations | Named source/issuer owner; candidate Central Intelligence store | Store only records eligible for the stated collection, cache, model and display purposes; preserve source and event/observation time. | Main and Central Workers independently collect issuer intelligence into separate D1 stores; current reconciliation/duplicate policy is incomplete. |
| User-facing research result | Account API composes with public evidence; public corpus remains owned by research API | Attach evidence IDs, as-of, source, model/method version, coverage and partial/unavailable state. Write into account state only through explicit user action and schema contract. | Today’s research inbox is a narrow transfer, not a generic provider-result or provenance contract. |
| Model/algorithm candidate artifacts | Isolated evaluation store, separate from account state and production feature flags | Use frozen public/rights-cleared datasets. Do not copy private account records or secrets. Human approval and rollback required before user-visible promotion. | No current autonomous candidate discovery/evaluation registry or self-promotion path was verified. |
| Jobs, budgets and provider health | One coordinating policy owner, with provider-specific quotas plus a global budget | One job ID, idempotency, task scope, data class, deadline, retry limit, cancellation, provider state and result digest. | Current cron schedules and separate leases do not establish a global cross-provider lock or quota. |

## Concurrency and evidence flow

1. The FIOS API identifies the user's purpose and classifies data before routing. User account context stays private by default.
2. The research coordinator creates one bounded job with a frozen evidence cutoff and total/provider budget. Tasks are partitioned by distinct source or specialist role rather than sent redundantly to every available vendor.
3. Eligible providers return typed outputs that include schema version, source/model/version, input cutoff/hash, result time, rights metadata, status, units/currency where applicable, abstention and error code.
4. The validator rejects malformed, ineligible, stale, duplicated or unauthorized results. It retains conflicts and labels each late/missing specialist. It does not average incompatible measures or equate vote count with confidence.
5. Deterministic calculations produce portfolio values and quantitative metrics. Specialist models may research hypotheses and counterarguments; they cannot change the math engine or write a ledger.
6. Synthesis returns an evidence-linked result with its coverage, disagreement, freshness and limitations. If no eligible specialist succeeds, serve the deterministic/public evidence-only path or a clear unavailable response.
7. Autonomous model discovery and offline evaluation can run apart from customer requests. A human owner approves an exact version/scope before any canary; automatic rollback restores the last known-good version.

## Availability and capacity behavior

- Account-service failure never redirects a mutation to Azure, Central research or an unverified second account store. Fail closed for writes; cached/read-only display is allowed only with an explicit date and policy.
- Public research and optional models can fail independently without blocking sign-in, portfolio display or other unaffected requests.
- Retry is bounded by an idempotency key, deadline and global budget; circuit breakers and queue backpressure shed optional work before primary account traffic.
- Every UI result exposes partial, stale, sample, estimated, missing or unavailable states where applicable. A background refresh does not imply fresh market coverage.
- Quotas are reserved for core account flows. The aggregate budget includes Cloudflare Workers/D1, schedules, source requests, Azure compute, model inference, logs, network, storage and retries. “Free” remains provider- and account-specific.
- Failure behavior in this section is target behavior, not an observed guarantee; see [capacity/failure scenarios](CAPACITY_AND_FAILURE_ENVELOPE.md).

## Alternatives and unresolved decisions

This proposal is evaluated against [architecture options](ARCHITECTURE_OPTIONS.md), which retains two supported account backends, single-writer active/passive standby and active-active multi-writer as distinct alternatives. The provisional A+D direction should be retained only if it passes the quality scenarios; do not score or approve it while numeric thresholds are TBD.

Still unresolved: canonical host; whether Node is supported beyond development; exact account API/auth schema; whether Central remains separate or is moved behind a named public-research contract; queue/outbox mechanism and ownership; research-source rights; provider list and quotas; model roles and abstention policy; private inference consent; SLO/RPO/RTO; account deletion/backup; and operator ownership.

## Evolutionary migration work packages

| Order | Work package | Exit evidence | Not authorized by this proposal |
| --- | --- | --- | --- |
| 0 | Finish source evidence: committed route/auth/schema/caller maps; reconcile dirty P02/P05 leads; inspect deployment ownership through approved sources. | Clean evidence matrix, all worktree claims labeled, explicit unknowns and reviewer sign-off. | Live production authentication exercise, provider calls, resource changes or spending. |
| 1 | Agree app-facing contracts and canonical state decision. Map existing Node/Worker schemas, errors, cookies, migration and restoration. | Versioned schema, compatibility fixtures, privacy boundary, owner approval, rollback plan. | Dual writes or automatic account failover. |
| 2 | Define provider capability registry and one provider-neutral job/result contract using synthetic fixtures. | Data class, identity, deadline, idempotency, budget, cancellation, provenance, partial-result and failure contracts. | Generic cloud orchestration platform or external account-data transfer. |
| 3 | Verify source and provider entitlements; execute the preregistered public-research pilot only with rights-cleared public inputs. | At least two eligible sources/providers if available; recorded cost/latency/coverage/freshness/disagreement and failure results. | Treating NSE redistribution or Mansa Free use as cleared without written evidence. |
| 4 | Evaluate bounded Azure Student batch compute on synthetic or rights-cleared public data. | Exact subscription/region/terms/quotas checked; cost ceiling and automatic stop; reproducible numerical output against local deterministic baseline. | Production-critical runtime, private portfolios, always-on services, or overage spend. |
| 5 | Run specialist model/algorithm evaluations offline under P05 preregistration. | Chronological holdout, deterministic/strongest-single baselines, role ablations, uncertainty, source rights and independent challenge. | Online self-training from customer activity or autonomous promotion. |
| 6 | Consider limited user-visible research experiment only after gates, consent, accessibility, operational owner, monitoring and rollback are approved. | Release gates pass for the exact capability and scope; user impact and stale/failure states verified. | Trading or guaranteed-prediction claims. |

## Acceptance criteria for a target decision

Approve a final architecture only when:

- one owner and deletion/recovery contract exist for each state domain;
- browser and native clients see a stable versioned API without provider credentials or inconsistent financial meaning;
- public/private boundaries, data rights, retention and model-use permission are documented and enforceable;
- provider concurrency shows preregistered incremental value or coverage versus deterministic/single-provider baselines under aggregate limits;
- outage, quota exhaustion, staleness and malformed results preserve account safety and clearly display partial/unavailable status;
- latency, correctness, capacity, total cost, privacy, accessibility and operator effort meet predeclared scenarios;
- migration, rollback, restore and provider-disable procedures have evidence;
- the release owner approves the exact scope. Numeric thresholds remain [unset in the P06 scenario register](QUALITY_ATTRIBUTE_SCENARIOS.md).

## Review boundary

This draft reflects source evidence and the founder's P02/P05 product direction. It does not select a vendor, authorize infrastructure, claim any AI trading advantage, or establish that a multiple-model team exists in the shipped app. The target must change if rights, quotas, measured model lift, recovery or user research disprove the current hypothesis.
