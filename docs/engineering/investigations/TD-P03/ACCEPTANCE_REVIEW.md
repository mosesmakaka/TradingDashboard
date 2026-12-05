# TD-P03 Architectural Acceptance Review

**PARTIALLY COMPLETE.** The opening review carries forward the P02 evidence with its stated limits. P01 is 15/15 reviewed with baseline verification incomplete. P02 is 44/44 reviewed in its overview and 33/46 recorded in its detailed acceptance checklist, with 13 partial or open. [P01 scorecard](../../../agent/TD-P01_PROGRESS.md) · [P02 acceptance](../TD-P02/ACCEPTANCE_CHECKLIST.md) · [P03 handover](../TD-P02/P03_HANDOVER.md)

The founder's architecture diagram proposes a modular financial core behind API and identity boundaries, with service extraction when justified. The stream-efficiency diagram proposes shared public market ingestion and caching. Both are candidate designs. Their labels do not establish deployed modules, service boundaries or measured savings.

## Opening evidence and hypotheses

Copilot fetched the repository before the opening checkpoint. The clean baseline was d398b82 on codex/td-p02-lifecycle, synced with its upstream and 40 commits ahead of origin/main with zero behind.

- **Account transport.** The P02 checkpoint d398b82 removes the iPhone's retry to a second account origin. The underlying architectural problem was a mismatch between hostname-bound identity and a client-side availability promise. Treat device regression verification as open and keep identity and availability coupled in future design reviews.
- **Public market ingestion.** Both Workers call the shared market module. Its cache and refresh lease use the caller's D1 binding. The two checked-in Wrangler configurations name separate databases, so code reuse alone cannot establish one shared acquisition across deployments. Verify binding topology, then compare upstream request counts, quote age and failure rates under cold cache, warm cache and concurrent refresh. Stratify by provider and Worker. [Market module](../../../../scripts/market-data.js) · [Main Worker](../../../../worker.mjs) · [Central Intelligence Worker](../../../../central-intelligence/worker.mjs)
- **Decision for this checkpoint.** Start by testing the public-data boundary and existing cache before scoring service extraction. Evidence needed includes shared refresh behavior, source freshness and a realistic cost envelope. Account writes remain outside the public-research pilot. The opening checkpoint made no production changes.

## Market acquisition and failure boundaries

The main Worker calls market capture from its market schedule and from authenticated quote refresh. Scheduled capture precedes the monitor tick, so a thrown capture error stops that invocation before the tick. Central Intelligence attempts capture during full collection, records a quote-capture issue on failure, and still attempts to read its own saved archive. Both workers derive market history from their own configured D1 binding.

A valid provider cache entry is reusable for 30 minutes from fetch time. That window measures cache age rather than the age of the provider's observation. A process-local in-flight map coalesces work by provider and cache scope. D1 adds a 20-second lease within each database. A competing request polls up to 40 times at 250 ms intervals and can return `MARKET_REFRESH_IN_PROGRESS` if no valid entry appears. The provider request has a 10-second abort timeout. Separate databases have separate leases. Simultaneous cold misses with the same provider configured in both deployments can therefore issue independent upstream calls. This is a source-derived possibility, not a measured production rate.

Local verification on 2026-12-05: `node --test test/market-data.test.js` passed 8/8. The fixtures cover cache reuse, normalized prices, D1 archive merges with tenant data, and preservation of saved snapshots after missing credentials or quota failures. They do not establish deduplication between two deployed Workers. A controlled next experiment should count upstream calls and compare archive freshness for one versus two independent D1 bindings under the same burst and provider delay.

## Acceptance ledger

| Criteria | Status |
| --- | --- |
| 1. P01 and P02 evidence reviewed | Reviewed for opening baseline. |
| 2. Repository changes reconciled | Partial. F-05 reconciled; full revision delta remains open. |
| 3. Root causes established | Partial. F-05 traced; wider root-cause analysis remains open. |
| 4–5. Dependency topology, coupling and cohesion | Pending |
| 6–10. Domain boundaries, data ownership, financial computation placement, complexity, bottlenecks | Pending |
| 11–12. Capacity and breakpoints | Pending |
| 13. Concurrency risks | Partial. Market cache and lease scopes traced; cross-deployment measurements open. |
| 14. Consistency requirements | Pending |
| 15. Failure propagation | Partial. Market capture behavior traced in both Workers. |
| 16–21. Security and privacy, storage, API, native, web, cloud | Pending |
| 22–26. AI, behavioural readiness, sustainability and cost, debt, socio-technical requirements | Pending |
| 27–33. Alternatives, constraints, decision matrix, sensitivity, quality scenarios, fitness functions, target architecture | Pending |
| 34–41. Migration plan and work packages, risks, experiments and limits, independent decisions, engineering records, preservation, P04/P05 handovers | Pending |
