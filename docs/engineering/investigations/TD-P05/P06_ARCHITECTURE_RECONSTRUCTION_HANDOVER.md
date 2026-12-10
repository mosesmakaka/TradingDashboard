# P05 → P06 Architecture Reconstruction Handover

**Purpose:** admit the next investigation with bounded scope and inherited evidence. This is not authorization for implementation, production access, deployment or infrastructure changes.

## Successor mission

P06 is **Software Architecture Reconstruction** in the [master roadmap](../../../MASTER_ROADMAP.md). Reconstruct the architecture that source, configuration and authorized runtime evidence actually support; distinguish observed components and dependencies from diagrams, plans, inactive code and unverified deployment assumptions. Resolve high-impact boundaries before P07 code-quality transformations or broad feature implementation.

## Inherited mission state

| Mission | Current recorded state | P06 implication |
| --- | --- | --- |
| P01 | 15/15 directive criteria reviewed; historical Node and native baseline checkpoints passed, while current-source and release verification remain incomplete. | Inherit authority, data-boundary and evidence rules; keep each verification result tied to its recorded source checkpoint and do not treat review completion as production assurance. |
| P02 | 44/44 overview items reviewed and 46/46 detailed outcomes recorded at bounded evidence scopes; mission remains partially complete. Detailed API schemas/branches, broader Swift/browser coverage and release/deployed evidence remain open. | Reuse the [feature reality matrix](../TD-P02/FEATURE_REALITY_MATRIX.md), [engineering report](../TD-P02/ENGINEERING_REPORT.md), [unresolved questions](../TD-P02/UNRESOLVED_QUESTIONS.md) and [P03 handover](../TD-P02/P03_HANDOVER.md); prioritize unresolved boundary evidence that affects architecture choices. |
| P03 | 1/41 reviewed, 28 partial and 12 pending in its latest recorded review; target architecture and system-wide migration remain provisional. | Treat existing architecture hypotheses as candidates. Reconcile evidence and close or carry forward partial/pending criteria; do not inherit proposed topology as fact. |
| P04 | 2/49 reviewed, 25 partial and 22 pending in the P05 predecessor snapshot. The decision-graph pilot has synthetic fixtures and a fixture-only dry run; participant research is open. | Use competitive and workflow findings only at their stated evidence level. Do not encode the graph hypothesis or market advantage as a proven domain boundary. |
| P05 | Blueprint and research protocols are proposed. FIOS release assessment is 0/12 verified, 10 partial and 2 pending; no gate passes release. | The target FIOS/TDCollective architecture guides questions, not implementation status or a release authorization. |

See the linked acceptance ledgers for later changes to these counts before fixing a P06 baseline.

## P06 investigation work packages

1. **Baseline and scope.** Record the exact repository identity, commit, branch, working-tree changes and development environment through Agent 3's Git workflow. Preserve shared work. Identify P01–P05 artifacts and which evidence is current, historical, partial or disputed.
2. **Runtime and deployment topology.** Map Node, web/browser, iOS, Cloudflare Workers, scheduled jobs, D1, storage, external providers and CI configuration from source. Label configured, built, deployed and live-observed states separately. Request read-only external evidence only through an authorized scope; unknowns remain unknown.
3. **Dependency and call graph.** Trace entry points, imports, service bindings, API routes, callers, generated clients, duplicated adapters, dead/dormant code and data stores. Record graph coverage and search limits. Distinguish shared code from shared runtime state.
4. **Trust, identity and data ownership.** Map public research, tenant/account data, credentials, consent and external inference boundaries. Identify each system of record, write authority, cache, retention/deletion path and cross-platform ownership contract.
5. **Financial domain and calculation placement.** Map canonical units, currencies, time semantics, quote/source freshness, portfolio/position/performance calculations and duplicated implementations across web, native and backend. Link every contested calculation to the P02 audit; do not normalize behavior until intended semantics are independently specified.
6. **Refresh, concurrency and failure propagation.** Reconstruct schedules and request triggers across clients and services, cache/lease/database scope, deduplication, retries, quotas, partial results and recovery paths. Separate source observation time from cache/publication time and identify concurrency evidence gaps.
7. **Quality attributes and alternatives.** Establish evidence-backed scenarios for correctness, privacy, security, availability, latency, accessibility, scalability, cost and changeability. Compare a modular monolith/shared packages, bounded services and other credible alternatives against measured constraints; do not select microservices or graph infrastructure by fashion.
8. **Architecture decision and verification package.** Publish a current-state context/container/component view, dependency map, ownership/contract catalog, provisional target, ADRs with alternatives, assumptions/confidence, risks, migration dependencies and observable fitness functions. Each diagram must link to the source or runtime evidence it depicts.

## Admission and exit criteria

P06 is ready to start when the owner records a baseline revision and working-tree preservation plan, selects the evidence scope, assigns distinct review roles, and identifies permissions for any external observation. P06 may proceed with unresolved P02/P03 evidence only when each item is labeled as a blocker, explicit assumption or excluded scope and its architectural consequence is recorded.

P06 exits when every architecture claim in scope has traceable evidence or a clear provisional label; critical ownership, trust and financial boundaries have named owners; alternatives and tradeoffs are reviewable; unresolved decisions have owners and follow-up missions; and proposed fitness functions have measurable inputs and pass/fail rules. Exit does not mean release readiness or implementation completion.

## Preserved constraints and explicit exclusions

- Do not infer deployed behavior from local configuration, workflow files, schedules or feature flags. Record verification method and observation time for every live claim.
- Preserve existing financial semantics and user data. P06 is investigation and decision design; implementation requires its own approved work package and migration/rollback plan.
- Do not activate Central Intelligence, connect new model providers, consume Azure student credits, inspect or transmit secrets, use private account data in research, change spend controls, or deploy infrastructure as part of this handover.
- Keep FIOS customer intelligence separate from TDCollective engineering agents and the TD Innovation Laboratory. Model consensus, research diagrams and proposed autonomy levels do not grant authority.
- Do not mark the 12 FIOS release gates, P02/P03 acceptance criteria, or P06–P60 dependency matrix complete by producing this handover.

## P05 → P06 records

- [P05 Master Blueprint](MASTER_BLUEPRINT.md)
- [FIOS model and algorithm evaluation protocol](FIOS_MODEL_EVALUATION_PROTOCOL.md)
- [Kenyan-market pilot preregistration template](KENYAN_PILOT_PREREGISTRATION_TEMPLATE.md)
- [Free-provider routing research](FIOS_FREE_PROVIDER_ROUTING_RESEARCH.md)
- [P03 architectural acceptance and evidence](../TD-P03/ACCEPTANCE_REVIEW.md)
- [P02 → P03 handover and unresolved questions](../TD-P02/P03_HANDOVER.md)
