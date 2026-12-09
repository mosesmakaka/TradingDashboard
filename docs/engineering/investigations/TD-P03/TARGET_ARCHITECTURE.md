# TD-P03 Target Architecture

**Status: Candidate architecture, source-informed and not implemented.** This record proposes boundaries for evaluation; it does not authorize deployment, provider spend, production data movement or a new programme phase. Checked-in configuration and P02 control-plane evidence do not establish that this target is deployed.

## Evidence basis

The current-state inputs are the [P02 system architecture](../TD-P02/SYSTEM_ARCHITECTURE.md), [API and data boundaries](../TD-P02/API_AND_DATA_BOUNDARIES.md), [resource and cost baseline](../TD-P02/RESOURCE_AND_COST_BASELINE.md), and this mission's [acceptance findings](ACCEPTANCE_REVIEW.md). These records document source/configuration and bounded control-plane evidence. The asynchronous coordinator, versioned job acceptance contract, and proposed workload separation below are design choices for evaluation; they are not found implementation or deployed topology.

## Design drivers

- Present one coherent FIOS product while assigning workloads to providers only when measured capability, eligibility and terms support the choice.
- Keep authenticated account state and mutations under one canonical authority.
- Treat public market observations and public issuer research as separately versioned inputs with provenance and explicit age.
- Permit independent read-only research or compute to run concurrently, while keeping state-changing decisions serialized and auditable.
- Preserve useful last-known public data on failure, labelled with observation age; never present estimates or incomplete evidence as current fact.
- Keep model evaluation reproducible and isolated from live account writes. Model promotion requires explicit human review.
- Keep TDCollective, the repository-based engineering agent system, outside the FIOS production request path.

## Candidate logical boundaries

```mermaid
flowchart LR
  C[Web and iPhone] --> G[Stable TradingDashboard API]
  G --> I[Identity and account gateway]
  I --> A[(Canonical account store)]
  G --> M[Public market snapshot contract]
  P[Eligible market providers] --> N[Normalize and provenance-check]
  N --> M
  M --> R[Public research and edition service]
  G --> R
  G --> J[Cloudflare-owned async job coordinator]
  J --> Q[(Isolated public-job metadata/results store)]
  J --> X[Eligible optional compute providers]
  X --> J
  J --> E[Validated versioned result and evaluation record]
  E --> G
  L[TD Innovation Laboratory] --> E
  T[TDCollective engineering agents] -. repository research and review .-> D[Versioned engineering records]
```

### Account and identity plane

The main Cloudflare Worker remains the candidate app-facing identity, authorization and canonical account boundary. Portfolio, ledger, monitor and private-document mutations use one per-account write path with compare-and-swap or equivalent conflict handling. A secondary provider may perform a bounded job but cannot independently mutate account or ledger state. The Node file-backed runtime remains a compatibility/development path unless a shared-state and single-writer design is established; it is not assumed to be active-active with D1.

### Public data plane

Market providers feed a normalized, versioned observation contract. Each value carries provider/feed identity, symbol, currency/unit, exchange context, source observation time, acquisition/cache time, normalization version and coverage status. Public archives and research editions remain distinct from account revisions. Consumers can accept a newer complete snapshot, retain the previous accepted one on failure, reject regressions and display its true age.

The current two Cloudflare Workers have independent D1 caches and leases. Keep that as the measured baseline. A public-only publisher with independent consumer stores is a candidate when provider rights and freshness requirements are clear; do not attach the research Worker directly to private account D1 merely to share cache state. Distribution and licensing must be included in the decision, not treated as an implementation detail.

### Research and compute plane

Central Intelligence remains limited to public evidence and its own public edition. Cloudflare owns the asynchronous job coordinator, job status, retries within a fixed budget, deduplication, cancellation, and final result acceptance. Job metadata/results use an isolated public-job store with least-privilege bindings, separate from private account data; the concrete storage product and deployment remain undecided pending a bounded pilot. Optional Azure or other providers receive only bounded, explicitly classified jobs, starting with synthetic or eligible public inputs, and return results to that coordinator. A versioned contract carries schema/method version, idempotency key, deadline, provider identity, status, source provenance, observation time, freshness/expiry, and result content identity. The coordinator rejects stale, malformed, out-of-scope, or conflicting results and records why they were rejected. A provider outage must not block sign-in, canonical portfolio reads or unrelated research; disablement and last-known valid results have explicit degraded states.

### Intelligence and evaluation plane

The existing Workers AI and Central Intelligence model paths remain separate, gated capabilities. Candidate models are evaluated offline or in shadow mode using point-in-time Kenyan-market inputs, fixed datasets, deterministic baselines, recorded model/version IDs and outcomes that include misses. Report accuracy, calibration, source coverage, latency and fully loaded cost by task. Promote a model only after human review of reproducible evidence. No model may rewrite its own production configuration, portfolio data or ledger entries.

### Engineering intelligence plane

Codex, Antigravity and Copilot are development collaborators, not FIOS runtime agents. Repository instructions, bounded assignments, independent review, attribution and durable records are the initial TDCollective mechanism. More orchestration is justified only by demonstrated engineering value; provider outages or agent unavailability leave the human-approved repository workflow usable.

## Important contracts and fitness functions

1. Account revision and public quote version are separate. A calculation records both and cannot claim one atomic cross-store snapshot.
2. A public result has source and observation timestamps, coverage, currency/units, content/version identity and rejection reason; cache age never substitutes for source age.
3. Public ingestion rejects private/owner-tagged data unless a separately reviewed private path explicitly authorizes it. Unknown ownership fails closed at the boundary.
4. Provider fan-out is bounded by an approved request/compute/storage budget; retries and overlapping schedules count against the same budget.
5. Cloudflare owns job status and final acceptance in isolated public-job storage with least-privilege bindings; provider responses must match the job identity, schema/method version, deadline and provenance contract.
6. Every provider can be disabled independently. The product reports unavailable/stale states and retains only a valid last-known result.
7. Model or algorithm changes are replayed against a dated holdout and deterministic baseline before promotion. No look-ahead data, selective success-only reporting or automatic trading is permitted.
8. Cross-runtime route fixtures assert method, authentication, response schema and status for every supported contract.

## Quality-attribute scenarios

These are proposed acceptance scenarios, not measured guarantees. Numeric thresholds remain unset until workload, data rights, user expectations and operational ownership are established.

| Attribute and stimulus | Expected response | Evidence or fitness measure |
| --- | --- | --- |
| **Availability:** a public data or optional compute provider times out or returns an invalid response. | Sign-in, canonical account reads and unrelated research remain usable; last-known valid public output is marked with its source observation time, or a clear unavailable state is shown. | Inject provider timeout/invalid-result fixtures; measure unaffected route success, stale-state accuracy and recovery behavior. |
| **Consistency:** an account write races with another write, or a quote snapshot arrives after a newer accepted version. | Account revision conflict is explicit; public data never regresses to the older version; calculations identify the account revision and quote version they used. | Replay concurrent revisions and reordered snapshot deliveries; assert conflict outcomes, monotonic accepted versions and provenance completeness. |
| **Privacy:** a job is dispatched to a secondary provider, or ownership metadata is missing at public ingestion. | Only classified public/synthetic payload is sent; job storage is isolated from private account data; unknown ownership is rejected. | Inspect serialized job payloads and binding permissions; test ownerless/owner-tagged fixtures and assert no private table access. |
| **Interoperability:** web, iPhone, Worker and Node consume the same versioned result or route contract. | Supported fields, units, auth requirements and degraded states have compatible meaning; unsupported schema versions fail safely. | Run shared contract fixtures across runtimes and clients; compare status, schema, unit conversion and freshness labels. |
| **Integrity of intelligence:** model or algorithm output changes or disagrees across providers. | Results retain model/method version, dataset window, sources and expiry; disagreement is recorded; no model changes production configuration or account state. | Reproduce held-out evaluations against deterministic baselines; report all misses, calibration, source coverage and disagreement rates. |
| **Cost control:** scheduled work, retries and concurrent provider jobs approach an approved budget. | New work is bounded, deduplicated or deferred; sign-in and account operations are not gated by research compute; operators can see budget and failure state. | Count scheduled invocations, retries, provider calls, D1 operations, storage growth and inference against measured limits with explicit headroom. |

Operational thresholds, sample sizes, recovery objectives and owners are open decisions; no production SLO or availability guarantee is inferred by these scenarios.

## Alternatives retained for comparison

| Alternative | Strength | Cost or risk | Current disposition |
| --- | --- | --- | --- |
| Keep two independent Cloudflare acquisition/cache owners | Fewest changes and independent recovery | Duplicate upstream calls and no shared lease across their D1 databases | Current source baseline; retain until overlap and rights are measured |
| One public snapshot owner with separate consumers | Can reduce duplicate acquisition while preserving account separation | Adds publication, versioning, lag and common failure handling; requires redistribution rights | Candidate for a bounded public-data experiment |
| Give Central Intelligence direct access to account D1 | Reuses one cache | Expands private-data authority and couples failure domains | Excluded by the tenant boundary |
| Add Azure/other cloud as a live multi-master account store | Provider redundancy | Conflict resolution, replication, cost and privacy complexity; no current deployment contract | Excluded until a separate eligibility and consistency case exists |
| Add optional provider adapters behind bounded jobs | Workload flexibility and independent failure controls | Requires coordinator, quotas, observability and provider-specific contracts | Candidate only after one concrete workload shows measurable benefit |
| Cloudflare-owned asynchronous coordinator with isolated provider workers | Explicit job ownership, bounded concurrency, deduplication, versioned result acceptance and provider-independent degradation | Adds queue/status lifecycle, operational metrics and a new failure surface to validate | Preferred target candidate for a first public/synthetic pilot; no coordinator is implemented or authorized here |

## Migration and open evidence

Keep existing production and development paths unchanged while recording the baseline. First verify deployed bindings, migrations, provider terms, data rights, account limits and Azure Student eligibility. Then prototype only a public/synthetic job or snapshot feed in an isolated environment, measure it against the current path, and retain an immediate disable/rollback route. No production migration is proposed by this document.

Open evidence includes deployed route and schedule behavior, per-route CPU and D1 rows, storage growth, provider entitlement and redistribution rights, actual Azure subscription eligibility/cost, browser/iPhone performance, semantic support for AI citations, and forecast skill on held-out Kenyan-market data. Until these are measured, this remains a candidate boundary map, not a production-ready blueprint.
