# TD-P03 Architectural Acceptance Review

**PARTIALLY COMPLETE.** The opening review carries forward the P02 evidence with its stated limits. P01 is 15/15 reviewed with baseline verification incomplete. P02 is 44/44 reviewed in its overview and 33/46 recorded in its detailed acceptance checklist, with 13 partial or open. [P01 scorecard](../../../agent/TD-P01_PROGRESS.md) · [P02 acceptance](../TD-P02/ACCEPTANCE_CHECKLIST.md) · [P03 handover](../TD-P02/P03_HANDOVER.md)

The founder's architecture diagram proposes a modular financial core behind API and identity boundaries, with service extraction when justified. The stream-efficiency diagram proposes shared public market ingestion and caching. Both are candidate designs. Their labels do not establish deployed modules, service boundaries or measured savings.

## Opening evidence and hypotheses

Copilot fetched the repository before the opening checkpoint. The clean baseline was d398b82 on codex/td-p02-lifecycle, synced with its upstream and 40 commits ahead of origin/main with zero behind.

- **Account transport.** The P02 checkpoint d398b82 removes the iPhone's retry to a second account origin. The underlying architectural problem was a mismatch between hostname-bound identity and a client-side availability promise. Treat device regression verification as open and keep identity and availability coupled in future design reviews.
- **Public market ingestion.** Both Workers call the shared market module. Its cache and refresh lease use the caller's D1 binding. The two checked-in Wrangler configurations name separate databases, so code reuse alone cannot establish one shared acquisition across deployments. Verify binding topology, then compare upstream request counts, quote age and failure rates under cold cache, warm cache and concurrent refresh. Stratify by provider and Worker. [Market module](../../../../scripts/market-data.js) · [Main Worker](../../../../worker.mjs) · [Central Intelligence Worker](../../../../central-intelligence/worker.mjs)
- **Decision for this checkpoint.** Start by testing the public-data boundary and existing cache before scoring service extraction. Evidence needed includes shared refresh behavior, source freshness and a realistic cost envelope. Account writes remain outside the public-research pilot. No experiments or deployments were performed in this checkpoint.

## Acceptance ledger

| Criteria | Status |
| --- | --- |
| 1. P01 and P02 evidence reviewed | Reviewed for opening baseline. |
| 2. Repository changes reconciled | Partial. F-05 reconciled; full revision delta remains open. |
| 3. Root causes established | Partial. F-05 traced; wider root-cause analysis remains open. |
| 4–5. Dependency topology, coupling and cohesion | Pending |
| 6–10. Domain boundaries, data ownership, financial computation placement, complexity, bottlenecks | Pending |
| 11–15. Capacity, breakpoints, concurrency, consistency, failure propagation | Pending |
| 16–21. Security and privacy, storage, API, native, web, cloud | Pending |
| 22–26. AI, behavioural readiness, sustainability and cost, debt, socio-technical requirements | Pending |
| 27–33. Alternatives, constraints, decision matrix, sensitivity, quality scenarios, fitness functions, target architecture | Pending |
| 34–41. Migration plan and work packages, risks, experiments and limits, independent decisions, engineering records, preservation, P04/P05 handovers | Pending |
