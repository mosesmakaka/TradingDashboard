# TD-P03 Handover — Architectural Forensic Analysis
**P02 status at this handover:** Partially complete. The 44-item overview is 44/44 reviewed and all 46 detailed criteria have outcomes recorded at bounded scopes. The synthesis and this checkpoint handover exist. Known wrapper-generated browser/native requests have been enumerated, while detailed response contracts/branches, callers outside the searched patterns/configuration and broader Swift/browser source coverage remain under investigation. Product release and operational verification are also incomplete. The latest local Node/Worker suite passes 321/321 on 2026-12-12 using the existing dependency cache and temporary ESM resolver, not CI or a clean install. F-37 adds structural fact-period and duplicate-metric guards to Document Desk comparisons; accounting-basis comparability, licensed source behavior and runtime remain unverified. F-29 signup cleanup-failure injection now confirms generic responses and recovery through a later resend in local Node/Worker fixtures; no automatic cleanup without retry or deployed email/D1 behavior is established. P03 remains on hold until P02 acceptance supports the transition. This document prepares an eventual handover and does not authorize or start P03.

## Acceptance and evidence boundary

The [44-item P02 review](INVESTIGATION_PROGRESS.md) is fully reviewed and the [46-item detailed checklist](ACCEPTANCE_CHECKLIST.md) is structurally complete with 46 recorded outcomes. Those outcomes include source-only inventories, selected synthetic checks and environment-limited attempts. They do not establish current deployment behavior, live data rights, billing/configuration, market-prediction performance, physical-device behavior or release readiness. P03 should use the bounded evidence in the handover and preserve these uncertainties as explicit dependencies.

## Founder direction for multi-provider work

The founder wants the project to present as one product while multiple cloud providers operate concurrently, each on workloads suited to its strengths and verified free/eligible capacity. Use the [unified multi-provider platform plan](AZURE_SECONDARY_CLOUD_PLAN.md) as a proposal input for TD-P03-A. Cloudflare remains the app-facing identity, authorization and canonical-state boundary. Begin with a bounded public-research pilot; treat Azure Student as a non-production research option until account terms and actual cost eligibility are checked. Do not equate provider fan-out with sending every request to every service: parallelize independent reads or jobs, and serialize/canonicalize account mutations.

## Current architecture references

See [System Architecture](SYSTEM_ARCHITECTURE.md), [Feature Reality Matrix](FEATURE_REALITY_MATRIX.md), [Findings Register](TECHNICAL_FINDINGS.json), and [Unresolved Questions](UNRESOLVED_QUESTIONS.md). The diagram is a static reconstruction, not deployment telemetry.

## Architectural hotspots for P03

1. **Two overlapping app backends:** `server.js` and `worker.mjs` share domain code but implement runtime-specific auth, storage, route dispatch, and environment behavior. Map exact parity and ownership before proposing consolidation.
2. **Financial computation boundaries:** browser and native dashboard share `public/js/calc.js`, while the performance ledger uses separate integer-minor-unit event calculations. Trace conversions among KES floats, minor units, quote prices, and formatted values. Document Desk now checks fact interval ordering, overlap and duration structurally, rejects duplicate metric ambiguity and exposes the exact fact ranges; source-specific accounting basis, restatements and semantics remain unresolved (F-37).
3. **Account ownership schema:** tenant identity is represented in D1 rows and query filters; migration 0006's private-fact relation lacks a composite owner constraint. Confirm whether private facts are writable or deployed before rating architectural impact.
4. **Research/data plane split:** Central Intelligence has a separate Worker/D1 and public research contract, while the main app owns private portfolio state and a research shell. Confirm API versioning, source provenance and operational separation.
5. **AI boundary:** portfolio Q&A assembles selected private portfolio evidence for a gated Workers AI call; Central Intelligence team inference has a separate disabled flag. Establish approval, retention, cost and failure boundaries without invoking inference.
6. **Optional storage/vector adapters:** memory/KV/S3 and local hash/pgvector/Qdrant paths appear as abstractions. Identify what is actually connected and remove no code until use/deployment is proven.
7. **Native account availability (F-05):** The account client now uses the primary origin exclusively. Verify on device that a transient request failure preserves the saved session and that expired sessions still prompt sign-in. Any future redundant account origin requires a deliberate session design.
8. **Native private-document encryption:** inspect the unsafe Swift allocation/free lifecycle in `DocumentEncryption.swift`; uploads are documented disabled, so resolve this before re-enabling the feature and verify on device.
9. **Private upload integration boundary:** the iOS upload/consent source files are not in the app target and refer to undefined helper types. Keep the capability marked disabled/prototype unless the founder reopens it; map target membership and storage/key lifecycle before any future integration.

## Findings review additions

- **F-11, research route precedence (source remediated).** Commit `54950a0` moves the Worker research-shell matcher before the broad calculation handler; current Node and Worker integration tests assert 200 for the library and read-only position-size GET alias. The original mismatch is historical baseline evidence. Deployment parity and ResearchLabShell reachability remain unverified; do not treat the dispatcher mismatch as current source behavior.
- **F-09 and F-10, native quote integration.** The alert prototype sits outside both Xcode targets. The separate quote poller is part of the app target but has no caller. Trace user refresh and server capture as separate sources of quote freshness. See the [native lifecycle audit](NATIVE_ASYNC_LIFECYCLE_AUDIT.md).
- **Scheduled jobs.** Central Intelligence exposes edition freshness and collector state. Main Worker health reports configuration without persisted scheduled job freshness in the inspected handler. Production evidence remains open for A-04. See the [scheduled operations audit](SCHEDULED_OPERATIONS_AUDIT.md).

- **F-12, quote change normalization.** Shared accounting produced matching position values in the synthetic check. The iOS adapter and web calculate market-move coverage differently for percentage-only quotes. Link this to A-02. [Financial audit](FINANCIAL_AND_MARKET_AUDIT.md)

- **F-13, iOS masking scope.** The original audited snapshot displayed portfolio history, connected performance and journal values without the shared mask. The current worktree adds source-level masking across those views; five affected Swift files parse, but Xcode build, physical-device, app-switcher and VoiceOver acceptance remain unverified. Include the mitigation and residual runtime checks in the native UI contract review. [Accessibility and privacy review](ACCESSIBILITY_AND_PRIVACY_REVIEW.md)

- **F-20, account restoration and recovery.** The current-worktree welcome screen surfaces refresh status, prevents duplicate retries while refreshing and exposes Account recovery controls when the portfolio is unavailable. Runtime/network and spoken-status acceptance remain open. [Accessibility and privacy review](ACCESSIBILITY_AND_PRIVACY_REVIEW.md)

- **F-14, research answer citations.** The enhanced answer can append a counterpoint without its cited material. Include output attribution in A-06 alongside privacy and model activation boundaries. [AI and behavioural audit](AI_AND_BEHAVIOURAL_AUDIT.md)

- **F-15, receipt lifecycle and performance.** The performance journal can reuse a classification after statement deletion and receipt reimport. Review receipt identity and historical correction semantics under A-02. [Account lifecycle review](ACCOUNT_DATA_LIFECYCLE.md)

## Question register

| ID | Question | Evidence to gather | Potential consequence | Follow-up |
|---|---|---|---|---|
| A-01 | Is Node server a supported production path or local compatibility harness? | Deployment configs, docs, route test matrix | Duplicate runtime maintenance or drift | P03, then architecture mission |
| A-02 | Which shared financial contracts are canonical across Swift, browser and ledger? | Call graph, unit/date schema, differential calculations | Inconsistent portfolio and return values | P03 + financial methodology mission |
| A-03 | What are the exact private/public data trust boundaries across both Workers? | DB schemas, route auth, data classifications, deployment metadata | Privacy or tenant integrity exposure | P03 security/privacy review |
| A-04 | Are Central Intelligence schedules, D1 and public endpoints operated as configured? | Read-only deployment metadata, scheduler history, API status | Stale or unavailable research | P03 operations review |
| A-05 | Which adapters are production paths versus prototypes or dormant implementations? | Import graph, feature flags, deployment bindings, tests | Unnecessary complexity or false capability claims | P03 and architecture follow-through |
| A-06 | Can user-facing AI be enabled without confusing source evidence, model interpretation and advice? | Prompt/context audit, output validation, consent and cost controls | Financial/user trust and privacy concerns | P03 before activation |

## Do not infer

Do not treat earlier release records as proof of the current production topology; do not assume configuration files are deployed; do not redesign or remove runtime adapters until use is verified; do not activate paid or private-data inference during architecture analysis.
