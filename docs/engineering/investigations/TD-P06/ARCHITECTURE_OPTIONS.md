# P06 — Architecture Options for One Product

**Classification:** provisional option comparison, not an accepted target architecture.
**Evidence baseline:** `e0d2cee973fc933027eeb465134682b20607cb6f` plus separately labeled worktree findings in the [P06 source maps](README.md).

## Decision question

How should TradingDashboard present one coherent FIOS to users while assigning account state, public research, model inference and scheduled ingestion to the services best suited to each workload?

The current source has a Node server, a main Cloudflare Worker and a distinct Central Intelligence Worker. The two Workers use separate D1 bindings; the account experience can use Node file state or Worker D1 state. Central research reaches the main Worker through one fixed HTTPS alert-inbox pull. These are source facts; production topology and user traffic are unknown. See [route/state ownership](ROUTE_AND_STATE_OWNERSHIP.md) and [scheduled integration](SCHEDULED_WORK_AND_INTEGRATION.md).

## Mandatory constraints for any option

- One stable app-facing API and authentication contract per supported deployment; backend choice must not silently change financial meaning or expose a different workflow.
- One declared owner for each state domain. Replicas need explicit write authority, conflict handling, migration, deletion and recovery behavior.
- Public research and private account analysis remain separate trust domains. Every provider call needs data-class authorization, data-use rights, bounded inputs, deadline, budget, provenance and an abstention/fallback path.
- Concurrent specialists must own distinct tasks or provide independent evidence. Duplicate model votes and duplicate data collection are not automatically additional intelligence.
- Record partial results and per-provider freshness/failure states. A service being “up” is not proof that its data is current or its output is correct.
- Total product cost and quota use must be bounded across all providers, not only within one provider's per-account free allowance. A free-tier assumption must be verified for the actual account and workload before activation.
- No architecture option authorizes provider configuration, Azure credit use, deployment, paid spend, account-data transfer, model promotion or trading.

## Credible alternatives

| Option | Shape | Advantages | Main costs and risks | Evidence still needed |
| --- | --- | --- | --- | --- |
| **A. Canonical account backend plus research service** | Choose one account API/store as canonical; keep the other Worker focused on public research/collection. Treat Node as local development or an explicitly supported alternative, not a hidden failover. Add model/data providers behind workload-specific adapters in the canonical service. | Clear single-writer boundary for private portfolio state; clear privacy boundary; incremental fit to existing main Worker and Central research API; concurrent research/AI providers can be added without making every cloud an account database. | Cloud-provider concentration for account workflows; Node behavior can drift if kept as local host; main and Central research still need freshness/rights and outage policy. | Hosting ownership; source-level route/schema parity; account-store backup/recovery; measured D1 and Worker budgets; Central stale/partial behavior; user experience when either service fails. |
| **B. Two supported account backends with explicit conformance** | Maintain Node and Cloudflare as intentional deployment targets with a common contract, backend adapters, migration rules and automated conformance evidence. Neither backend silently replicates state to the other. | Preserves deployment flexibility; useful if local self-hosting or constrained environments have real user value. | Adds ongoing operational, security and verification work; existing host-dependent AI/private-document behavior shows semantic drift; data migration and recovery become product obligations. The effort difference has not been measured. | A real supported-user need, complete API schema matrix, auth/session parity, financial parity, host-specific SLOs, backup/restore and migration procedures. |
| **C1. Single-writer active/passive account failover** | One account store remains authoritative. A second provider may host stateless application capacity or a warm standby; failover is read-only or requires a controlled write freeze, compatible data access, and explicit recovery-point/recovery-time objectives. | Adds a credible resilience option without active-active account writes; can use a provider for its measured strength while keeping ownership clear. | Standby may be stale or unable to serve writes; data export/restore, identity, secrets, DNS and failback still need tested procedures; standby capacity and student-credit terms are not assumed free. | A measured availability need; declared RPO/RTO; tested backup/restore and failover/failback; compatible auth/API behavior; provider data location, rights, quota and total-cost evidence. |
| **C2. Active-active multi-writer account mesh** | Multiple clouds can write or replicate private account state behind cross-cloud orchestration. | May reduce regional latency or tolerate selected provider failures where the product can reconcile writes safely. | Highest consistency, privacy, observability, quota, deployment, incident and cost complexity; free-tier quotas are not a shared budget; cross-cloud writes can conflict; Student credits and API policies can change. | Demonstrated workload that requires active-active writes; formal conflict/consistency semantics; shared identity and deletion; recovery and partition tests; provider contracts/quotas; an authorized spending/operations owner. |
| **D. One account plane with concurrent specialist providers** | Keep one canonical account API/store. Dispatch public research collection, text analysis and approved model evaluations to providers selected by task; normalize outputs into versioned evidence records, then synthesize them behind the account API. | Gives the user one coherent product while using model/data providers concurrently where they add measured value; avoids treating every cloud as a competing account database. | Requires task routing, eligibility/rights checks, source provenance, deadline/cost budget, independent error handling, duplication control and model-role ablations. The broker itself can become a failure point without deterministic fallback. | Workload partition, output contracts, source rights, account-data boundaries, per-provider limits, global request budget, latency/cost baselines, model dependence, ablation and failure simulations. |

## Provisional direction for evaluation

Use **A as the single-writer account-ownership baseline** and evaluate **D as an additive provider-routing capability**. This is a hypothesis for one coherent app with workload-specific concurrent providers, not a decision that Cloudflare must own accounts or that providers are already integrated. Keep the account host, Central research contract, provider pool and any C1 standby undecided until P06 completes the source/ownership map and P05 evidence verifies rights, account quotas, costs and measurable benefit.

Option B remains credible only if dual hosting is a product requirement. C1 is a credible future resilience experiment if an availability objective and recovery evidence justify it. C2 is not justified by the current source evidence: no measured scale, resilience or latency breakpoint currently requires multi-cloud replication of private account state. This is an evidence gap, not a claim that multi-cloud is never appropriate.

The proposed direction is intentionally staged: first reconcile Node/Worker route contracts and private-data ownership; then define a provider-neutral work contract; then run authorized offline/provider trials on rights-cleared public research; only after those results consider production inference routing. Do not route user account context to external providers by default.

## Sensitivity and decision triggers

| New evidence | How it could change the option preference |
| --- | --- |
| No contractual need for Node deployment and one canonical Cloudflare account store meets measured reliability/cost needs | Strengthens A + D; move Node toward development/compatibility tooling after a separate migration decision. |
| Material users require self-hosted Node, and the same API/financial/privacy contracts can be enforced at acceptable cost | Strengthens B; require a maintained conformance and migration programme. |
| Verified Cloudflare outage/latency/compute limit breaches a predeclared product objective and a secondary provider has compatible rights, quota and recovery behavior | Makes a constrained C experiment or failover path worth measuring; does not automatically justify replicated writes. |
| A second model or source adds no reproducible lift over one model/deterministic baseline, or fails rights/cost/latency checks | Remove that provider from the route; concurrent invocation has not earned its complexity. |
| The public research source has insufficient NSE issuer/session coverage or rights for a stated use | Narrow the supported claims/universe or find a qualified provider; do not broaden inference beyond eligible evidence. |

## Decision method and thresholds

The current evidence does not support a weighted score or numeric service threshold. Before ranking options, define quality-attribute scenarios with an owner, workload, measurement window, baseline, target, hard stop and evidence source. At minimum include account correctness/privacy, availability and recovery, request latency, global cost and provider quotas, Kenyan-market coverage/freshness, partial-provider behavior, model lift against a deterministic baseline, accessibility, and operational effort. Treat legal/data-use eligibility, private-data scope, no unauthorized expenditure, and one declared account-state authority as mandatory pass/fail constraints rather than weights. If any threshold remains unknown, report it as unknown and keep the affected choice provisional.

The [provider-role and data-class matrix](PROVIDER_ROLE_MATRIX.md) is a proposed evaluation artifact for making concurrency concrete without implying any provider is enabled. The [quality-attribute scenario register](QUALITY_ATTRIBUTE_SCENARIOS.md) records the measurements required before selection.

## Conclusion boundary

This document ranks options only as a hypothesis for further architecture evaluation. It does not establish a final target, account-specific free limits, production topology, customer benefit, model superiority, legal clearance, an Azure deployment or implementation authorization. P06 must still define measurable quality-attribute scenarios, validate alternatives against actual constraints and have the owner approve any implementation work package.
