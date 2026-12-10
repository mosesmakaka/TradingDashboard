# TD-P06 — Software Architecture Reconstruction

**Status:** source reconstruction in progress. Admission is read-only and limited to local committed source/configuration plus explicitly labeled worktree observations. No production, deployed-service, provider, or runtime access was performed.

## Progress by work package

| Work package | State | Evidence |
| --- | --- | --- |
| Repository baseline and preservation | Recorded at `e0d2cee973fc933027eeb465134682b20607cb6f`; 51 existing unstaged paths were named and excluded from P06 scope. | [Admission and baseline](ADMISSION_AND_BASELINE.md) |
| Runtime/deployment topology | Initial three-server source map completed; configured files are not treated as deployed evidence. | [Source boundaries](SOURCE_BOUNDARIES.md) |
| Dependency topology | Direct entrypoint dependencies and shared calculation seams mapped; transitive/runtime verification remains open. | [Dependency topology](DEPENDENCY_TOPOLOGY.md) |
| Financial computation placement | Shared deterministic routines, AI narrative boundary, precision seams and static complexity hypotheses mapped; numeric and runtime verification remain open. | [Financial computation placement](FINANCIAL_COMPUTATION_PLACEMENT.md) |
| Route and state ownership | Principal Node/Worker/Central route families and stores compared; method/schema parity remains open. | [Route and state ownership](ROUTE_AND_STATE_OWNERSHIP.md) |
| Node/Worker contract gaps | Source-level comparison identifies host-specific health/AI, refresh, private-document and document-desk behavior; not a complete API specification. | [Entrypoint contract gaps](ENTRYPOINT_CONTRACT_GAPS.md) |
| Request dispatch and state side effects | Worker account bootstrap occurs before several later route matches and the unknown-route fallback; Node initializes tenant files through route-specific paths. This can make a Worker 404 write-capable for a new account. | [Request dispatch and state side effects](REQUEST_DISPATCH_SIDE_EFFECTS.md) |
| Tenant state boundaries | Separates account-private from shared research/market state; records monitor token ownership and a private-document split-write recovery gap. | [Tenant state boundaries](TENANT_STATE_BOUNDARIES.md) |
| Authentication and passkeys | Route surface, process-local Node session/challenge state, D1-backed Worker state and host-specific mobile routes compared. | [Authentication contract gaps](AUTHENTICATION_CONTRACT_GAPS.md) |
| Scheduled work and cross-service flow | Cron branches, separate D1 ownership and one source-level research-alert integration reconstructed. | [Scheduled work and integration](SCHEDULED_WORK_AND_INTEGRATION.md) |
| Capacity and failure envelope | P02 hypothetical tiers and defined failure-containment scenarios carried forward with their worktree/baseline limitations. | [Capacity and failure envelope](CAPACITY_AND_FAILURE_ENVELOPE.md) |
| Architecture alternatives | Provisional single-writer + specialist-provider hypothesis; active/passive standby is now separated from active-active multi-writer. | [Architecture options](ARCHITECTURE_OPTIONS.md) |
| Provider roles and data classes | Proposed evaluation matrix distinguishes public-market work, private account data, inference, and orchestration; no providers enabled. | [Provider role matrix](PROVIDER_ROLE_MATRIX.md) |
| Quality attributes and thresholds | Scenario register defines how to set and measure targets; numeric service targets remain intentionally unset. | [Quality-attribute scenarios](QUALITY_ATTRIBUTE_SCENARIOS.md) |
| Target architecture and migration | Provisional single-account-owner plus specialist-provider target and staged work packages drafted; no final ADR or implementation authorized. | [Target architecture proposal](TARGET_ARCHITECTURE_PROPOSAL.md) |
| Dependency/call graph | Partial: direct imports for Node, main Worker and Central Worker plus key shared calculations mapped. Full transitive import/caller/dead-code coverage remains open. | [Dependency topology](DEPENDENCY_TOPOLOGY.md) |
| Trust, identity and financial boundaries | Partial: storage split, AI route split, private/public research boundaries, source-level Node/Worker auth-state differences and primary computation locations identified. Full endpoint branch schemas, cookie/session contracts, independent numerical reproduction and data lifecycle are open. | [Financial computation placement](FINANCIAL_COMPUTATION_PLACEMENT.md) |
| Concurrency, capacity and failure propagation | Partial: schedules, separate leases and one alert fallback observed; P02 scenario model and explicit failure targets reconciled. Actual workload, lock overlap, quotas, SLOs and live resilience remain unmeasured. | [Capacity and failure envelope](CAPACITY_AND_FAILURE_ENVELOPE.md) |
| Alternatives, target and fitness functions | Provisional options, target architecture proposal and measurement scenarios drafted; no final architecture/ADR selected and thresholds remain TBD. | [Target architecture proposal](TARGET_ARCHITECTURE_PROPOSAL.md) · [Quality-attribute scenarios](QUALITY_ATTRIBUTE_SCENARIOS.md) |

## Predecessor progress carried into P06

- **P01:** 15/15 directive criteria reviewed. Historical Node and native baseline checkpoints passed; current-source and release verification remain incomplete.
- **P02:** 44/44 overview items reviewed and 46/46 detailed outcome records at bounded evidence scopes; mission remains partially complete.
- **P03:** predecessor record shows 1/41 reviewed, 28 partial, 12 pending.
- **P04:** predecessor record shows 2/49 reviewed, 25 partial, 22 pending; participant research for the decision-graph hypothesis remains open.
- **P05:** FIOS release assessment remains 0/12 verified, 10 partial and 2 pending; the blueprint and evaluation protocol are proposals. No release gate passes. See the [gate-by-gate evidence assessment](../TD-P05/FIOS_RELEASE_ASSESSMENT.md).

Counts are inherited snapshots. Check the linked acceptance ledgers before using them as a later P06 baseline.

## Review and publication

Copilot Agent 3 recorded the P06 admission baseline after fetching upstream: `e0d2cee` on `codex/td-p02-lifecycle`, 0 ahead / 0 behind. Copilot independently found and prompted corrections to the `/v1/answer` guard description and the baseline/worktree distinction for P02 docs. Agent 1 reconciled both and checked the source paths locally. Copilot's final post-correction review could not complete because its CLI reported monthly quota exhaustion. Agy did not return a review. Following the founder's takeover instruction, Agent 1 published the scoped P06 checkpoints `3c707d8`, `b663135`, `ea2064e`, `d2423b9`, and `a1f9a41`, fetching before each push and staging only P06 records. The branch was 0 ahead / 0 behind after publication; the 51 pre-existing shared modifications remain outside these commits.

No tests, builds, model calls, external API calls, production access, deployment checks or schedule executions were performed in this P06 slice.

## Next executable slice

Continue the committed-source contract map for remaining route/auth branches and callers. Define the private-document object/D1 recovery state machine as a target contract, then add a synthetic fault-injection verification plan before that feature is treated as durable. Reconcile dirty P02/P05 leads only as separately labeled worktree evidence. Keep thresholds, deployment ownership, data entitlements and final architecture decisions open until their required evidence exists.

The independent Codex fallback reviewer `p06_options_review` challenged the multi-cloud alternatives and decision thresholds. Agent 1 added a separate single-writer active/passive option, provider-role/data-class, measurable quality-scenario and capacity/failure artifacts. In its focused review of the resulting P06 documents, the reviewer found that iOS API arrows in the dependency diagram visually overstated dirty worktree evidence; Agent 1 changed them to dashed worktree-only arrows and re-audited the local file/line links, all of which resolve. The reviewer checked the conditional Azure/other-provider placements and model-autonomy lifecycle against the single-writer boundary and P05 promotion gates, finding no material issue. It also recomputed the P02-derived request, D1-write, storage and F-30 edge scenarios; arithmetic and evidence-scope labels were consistent, with no misleading capacity or availability guarantee. On financial computation, it corrected the browser's hosted-model failure path description and the `valueSeries` complexity bound; Agent 1 integrated both corrections. The reviewer found no material issue in the target-architecture proposal and confirmed it preserved P02/P05 boundaries while leaving unresolved choices open. Agent 1 performed the final source and documentation review; all P06 Markdown targets and checked line anchors resolve. Agent 2 (Agy) could not start because this environment denied its CLI log-file and localhost listener access; no Agy review is claimed. Agent 3 (Copilot) owns Git by default; Agent 1 temporarily took over after Copilot's monthly quota exhaustion and preserved all 51 pre-existing modified paths.

For the later tenant-state slice, the independent Codex reviewer `p06_tenant_query_review` confirmed that monitor and private-document reads are user-scoped, explained token-keyed delivery ownership, and identified the separate object-store/D1 write window in private-document create/delete. Agent 1 added [tenant-state boundaries](TENANT_STATE_BOUNDARIES.md), updated the target ownership and recovery scenarios, and published the records in `d2423b9` and `a1f9a41`. This finding is a source-implied recovery risk, not an observed production incident.
