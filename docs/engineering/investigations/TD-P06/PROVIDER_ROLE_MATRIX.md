# P06 — Provider Roles and Data-Class Boundaries

**Classification:** proposed evaluation contract; no provider is enabled by this record.
**Evidence baseline:** `e0d2cee973fc933027eeb465134682b20607cb6f` plus separately labeled worktree observations in the [P06 source maps](README.md).

## Purpose

The product should appear as one FIOS while infrastructure services can run concurrently where each contributes a distinct, bounded capability. Concurrency means parallel work behind stable contracts; it does not mean every service owns customer state, every provider receives the same payload, or model votes are interchangeable evidence.

The current source shows a Node server, a main Cloudflare Worker and a Central Intelligence Worker, with distinct account/research state boundaries and a narrow research-alert transfer. It does **not** show Azure integration or a generic provider router. Azure Student subscription access, free-tier eligibility, account limits and any other provider entitlements have not been inspected or activated.

## Candidate placement hypothesis

This maps the founder's “one product, concurrent specialists” requirement to candidate workloads. It does not claim that a host is deployed, connected, free for the workload, or selected as the final architecture.

| Candidate service | Source-visible role or proposed role | Candidate workload if eligibility is proven | Keep outside its default boundary |
| --- | --- | --- | --- |
| Main Cloudflare Worker | Source contains account/API routes and a main D1 binding. The proposed P02 multi-provider plan named Cloudflare the app gateway and source of truth. | Starting candidate for canonical account/API plane and latency-sensitive request orchestration, subject to P06 ownership, parity and account-quota evaluation. | The P02 plan is a proposal, not implementation evidence or a production commitment. Do not assume the account host choice is final or that Cloudflare should own Central research/every provider call. |
| Central Intelligence Worker | Source contains public research routes, its own D1 and scheduled public-edition collection. | Public-source research collection and edition serving, subject to source rights, coverage, freshness and duplicate-request budgets. | No account portfolio authority; no claim that its optional team/AI behavior is production-enabled. |
| Azure Student subscription | Founder reports access; no Azure integration is present in the checked repository scope. | Candidate for bounded offline evaluation or batch analysis on public/rights-cleared Kenyan-market snapshots, if region, compute, model, quota and credit terms fit. Isolate evaluation outputs from user-facing production until reviewed. | No private account data, production account database, always-on promise, paid overage, or assumption that student credits are perpetual. |
| Other free/eligible model or data services | No additional provider was verified or configured by this source review. | Add only for an independent task such as distinct source coverage, a separately evaluated model role, or public-data cross-check. | Do not fan out identical requests by default, describe a service as unlimited/free without account evidence, or route private data based on provider availability. |
| Node server | Source implements another account/API adapter with file-backed account state. | Local development or an explicitly supported alternative, pending evidence that users need it and an operational conformance plan. | Not a transparent failover target for Worker sessions/data; no cross-host replication is present in the checked source. |

The target could let these services run concurrently while the user sees one API and product: foreground account requests use the single chosen account plane; public collection uses its eligible source workers; Azure or other eligible compute handles bounded asynchronous public-data experiments; results return as versioned evidence, not account writes. Use a queue/outbox or scheduled pull only after the owner, idempotency, freshness, privacy and cross-provider budget contracts are selected. This is a staged hypothesis, not a deployment plan.

## Proposed role matrix

| Workload role | Account/state authority | Eligible provider role | Data allowed by default | Concurrency rule | Required output and failure behavior |
| --- | --- | --- | --- | --- | --- |
| Account authentication and private portfolio APIs | Exactly one selected canonical account backend per supported deployment; selection remains open | A separately approved stateless standby may serve app capacity only under a defined failover protocol | Auth/session data and the user's private account data stay within the selected trust boundary | Do not dual-write customer state. A standby must not become a second writer by accident. | Same versioned app contract; explicit unavailable/ read-only state during failover; preserve auditable account ownership. |
| Public Kenyan-market source collection | A declared canonical record owner for each source/universe is required before integration | Source-specific adapters may run concurrently when they cover distinct issuers, exchanges, periods or independently authorized sources | Public records and minimum metadata needed to fetch/attribute them | Partition by source or scope. Duplicate fetches require a stated validation purpose and shared request budget. | Typed records with exchange, symbol, observation/publication time, units, currency, source URL, rights status, freshness and partial/unavailable state. |
| Public research normalization and indexing | One named research-store owner per dataset; do not infer one from the two existing D1 stores | CPU/queue/storage services selected by measured suitability and account-verified quotas | Only public, rights-cleared content and derived metadata permitted by source terms | Independent ingestion tasks may fan out; writes must be idempotent and versioned. | Preserve source identity, content hash, parser/version, timestamps and explicit extraction failures. |
| Model/algorithm evaluation | Evaluation ledger owner must be selected; it is not the account database | Multiple eligible model APIs and local/open models may evaluate the same frozen, rights-cleared benchmark concurrently | Public/licensed benchmark data; synthetic fixtures. Private user data is excluded unless separately authorized and reviewed. | Run preregistered independent model roles, matched inputs and bounded parallelism. Avoid duplicate prompt calls without an ablation question. | Structured predictions plus model/version, prompt/config hash, data cutoff, latency, cost/quota, abstention and error state; no provider writes directly to production. |
| Research synthesis for a user | Canonical app API assembles evidence; exact host remains undecided | Specialist results may be combined when their scopes are independently useful | Public evidence and only the account context necessary for the authorized request | Partial results are acceptable and must identify missing specialists. Model agreement is not a confidence guarantee. | Evidence-linked explanation, as-of time, source coverage, disagreement, missingness and abstention. |
| Cache, queue and orchestration | Explicit cache/queue owner per workload, separate from account authority | A provider may host cache/queue/orchestration if limits and privacy boundary fit | Only data approved for that cache's classification and retention | Use idempotency keys, bounded retries, deadlines, global concurrency and provider-specific rate budgets. | Backpressure and per-provider health; no silent drop or unbounded retry; deterministic fallback where possible. |

## Data classes and routing defaults

1. **Public source material:** route only where source terms permit retrieval, storage, transformation, display and model processing. “Publicly reachable” is not equivalent to unrestricted use.
2. **Derived public evidence:** retain lineage to source, transformations and dataset version. Do not mix it into a private-account cache.
3. **Synthetic fixtures:** may be shared across providers for contract and algorithm comparison if they contain no copied personal data or secrets.
4. **Private account data:** default to the canonical account boundary. External inference is denied unless the user-facing purpose, consent, minimization, provider retention/training terms, deletion behavior and security review are all satisfied.
5. **Secrets, credentials and session material:** never send to model, research, analytics, or general orchestration providers.

Provider eligibility must be checked for the specific account and workload: supported region, commercial/student terms, rate limits, request/compute/storage quotas, retention/training policy, data residency, uptime behavior and total aggregate cost. A nominally free service is not presumed to be unlimited, durable or suitable for a production promise.

## Proposed research specialist squad

These are bounded roles for research/evaluation. A “team” may use deterministic code, one or more AI models, or both; each role earns a place through measurable contribution rather than headcount or model consensus.

These are **FIOS customer-product research roles**. They are distinct from **TDCollective**, the repository-based engineering coordination system. A FIOS specialist must not modify the source repository, deploy code, change provider configuration or place trades.

| Specialist | Independent responsibility | Must not do |
| --- | --- | --- |
| **Market-data steward** | Check source identity, rights status, ticker mapping, exchange session, observation time, missing values and freshness. | Infer a price, fill missing observations silently, or decide whether a trade is attractive. |
| **Market-structure analyst** | Check issuer events, corporate actions, calendar/session context and whether records are comparable. | Treat a narrative/news event as a verified price impact without matched data. |
| **Quantitative validator** | Recompute typed calculations with deterministic, versioned code; test units, currencies, denominators, costs, dates and sample sizes. | Delegate arithmetic correctness to an LLM or infer causality from correlation. |
| **Hypothesis researcher** | Produce a falsifiable thesis and cite the eligible evidence and cutoff used. | Present a forecast as fact, guarantee returns, or claim private/account knowledge it was not given. |
| **Adversarial reviewer** | Search for alternative explanations, counterexamples, leakage, survivorship, data snooping, regime breaks and evidence that should make the thesis abstain. | Be rewarded for always finding a bullish/bearish answer or silently suppress disagreements. |
| **Synthesis and uncertainty editor** | Combine validated evidence, preserve disagreements and partial failures, state what changed and what would disconfirm the view. | Average incompatible values, convert model vote count into confidence, or hide stale/missing sources. |

Source collection and validation can run concurrently when work scopes are distinct. Hypothesis and adversarial passes can run in parallel on the same frozen public-evidence snapshot, then the deterministic validator checks any numeric claims. Synthesis runs only after those outputs arrive or deadlines expire and marks each absent/late role explicitly. An AI agent can propose candidate models, features or algorithms for an offline benchmark; promotion to a user-facing path remains a reviewed, versioned human decision with rollback and a preregistered evidence threshold. Repeated autonomous self-evaluation on its own generated data is not independent validation.

Any Kenyan-market model trial should follow the P02 [Azure and data-rights plan](../TD-P02/AZURE_SECONDARY_CLOUD_PLAN.md) and use the P05 [free-provider routing research](../TD-P05/FIOS_FREE_PROVIDER_ROUTING_RESEARCH.md), [model-evaluation protocol](../TD-P05/FIOS_MODEL_EVALUATION_PROTOCOL.md) and [pilot preregistration template](../TD-P05/KENYAN_PILOT_PREREGISTRATION_TEMPLATE.md). The P02 plan records an unresolved NSE data-rights chain and says the Mansa Free tier is not cleared for FIOS use; these are dated research findings, not fresh legal/provider verification. The P05 routing record is research, not confirmation of current pricing or account eligibility. Linking them does not claim that a trial has been registered or run.

## Bounded autonomy and model lifecycle

FIOS can be dynamic without allowing an unverified model to rewrite its own production behavior:

1. **Refresh evidence:** scheduled or user-requested collection may update market/research records within rights, quotas and freshness policy. Retain the last known valid record with its timestamp when a source fails; expose partial, stale and unavailable states.
2. **Discover candidates:** specialist agents may propose candidate models, features, source roles or deterministic algorithms and explain the hypothesis and disconfirming evidence.
3. **Evaluate offline:** freeze the eligible dataset and cutoff; compare candidates with deterministic and strongest-single-provider baselines under the registered out-of-sample, cost, calibration, coverage and failure protocol.
4. **Review and promote:** only a versioned candidate that meets predeclared gates, passes independent review and receives explicit human approval may enter a staged user-facing trial. Record provenance and retain a tested rollback version.
5. **Monitor and withdraw:** monitor drift, freshness, abstentions, quota/cost, error and user-impact signals. A hard rights/privacy/correctness failure disables the candidate; other threshold breaches trigger rollback or review. Never continue silently on a stale or invalid result.

No step authorizes autonomous self-promotion, unbounded model-to-model calling, external transfer of private account data, source scraping outside rights, modification of financial calculation rules without review, or transaction execution. This is a target governance flow, not current implemented FIOS behavior.

## Proposed request lifecycle

```mermaid
flowchart LR
  A[Authorized app request] --> B[Classify data and purpose]
  B --> C{Eligible and within global budget?}
  C -->|no| D[Deterministic response or explicit unavailable state]
  C -->|yes| E[Dispatch scoped specialist tasks concurrently]
  E --> F[Validate schema, source, timestamp and task identity]
  F --> G[Deduplicate and preserve disagreements]
  G --> H[Evidence-linked synthesis with partial/stale state]
  E --> I[Provider error, timeout or quota state]
  I --> H
```

This is a target workflow proposal, not current runtime behavior. A model or provider cannot promote itself, rewrite routing rules, alter financial algorithms, or silently change user-visible behavior. Candidate improvements require offline evaluation, human-reviewed promotion, a versioned rollback point and an independently reviewable evidence record.

## Evidence needed before integration

- Named owner and canonical dataset for each workload, including account, market source, research edition and evaluation ledger.
- Source rights and provider data-use terms for collection, caching, transformation, cross-border transfer, model inference, display and deletion.
- Account-specific quota and cost evidence, global request/concurrency budgets, and a safe stop condition.
- Versioned contracts and deterministic fallback for malformed, stale, unavailable, conflicting or quota-limited outputs.
- Kenyan exchange coverage, identifiers, session/calendar handling, corporate actions, source latency and rights-cleared historical depth.
- Preregistered model/algorithm benchmark with frozen cutoff, baselines, transaction-cost assumptions, out-of-sample and walk-forward splits, multiple-testing controls and adverse/abstention results.
- User research showing that parallel evidence improves comprehension or decisions without increasing overconfidence, urgency, or misleading consensus.

Until these are supplied, multi-provider concurrency remains a design objective to validate, not evidence that the product has an advantage or is “ahead of the curve.”
