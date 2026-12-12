# TD-P02 Repository Investigation

**Status:** PARTIALLY COMPLETE — synthesis and handover are recorded; detailed API schemas, broader Swift/browser review and operational verification remain
**Initial assessment baseline:** `dc58a8582c053c630cd1f79a3b29b7f8d640e71c` (`main`); this is not the latest P02 continuation revision
**Baseline date:** 2026-12-02
**Last updated:** 2026-12-12

This is the evidence-led technical baseline for TD-P02. It separates source observations from executed checks, prior documentation, user-confirmed choices, and deployment facts that remain inaccessible. P01 is recorded as **implemented, verification incomplete**; P02 proceeds without treating it as verified.

**2026-12-12 continuation:** P02 remains partially complete. F-37 records the Document Desk fact-period comparison gap and its local structural mitigation: invalid/overlapping or materially different fact intervals and duplicate metrics now suppress comparison output, while valid rows expose the fact ranges. The rule does not establish accounting-basis comparability. The full local Node/Worker suite passed 321/321 at that checkpoint with the shared dependency cache and temporary ESM resolver; this is not CI or a clean dependency install. The latest Playwright run passes seven Chromium scenarios and cannot launch the one cached Mobile WebKit scenario (Bus error before page creation). A new auth regression also covers failed signup cleanup and successful recovery through resend; this remains synthetic local filesystem/SQLite evidence. The standalone Swift policy harness passes; no iOS simulator, live filings or deployment was used. See the [acceptance checklist](ACCEPTANCE_CHECKLIST.md), [route contract coverage](ROUTE_CONTRACT_COVERAGE.md), and [progress ledger](INVESTIGATION_PROGRESS.md).

**Latest P02 follow-up (2026-12-12):** The latest full local Node/Worker suite passes 323/323; focused integration smoke passes 10/10; the paired research dispatcher passes 2/2. The iPhone Research Lab explains all ten market-analysis statuses (success hidden) and all seven portfolio-planning statuses, checked by static contracts. Paired route coverage now exercises all seven portfolio planner outcomes. Swift syntax parsing passes. This does not establish Swift typechecking, rendered behavior, CI, or a clean install; no simulator was run.

## Deliverables

- [Environment and repository baseline](ENVIRONMENT_BASELINE.md)
- [Engineering maturity assessment](ENGINEERING_MATURITY.md)
- [Founder engineering report](ENGINEERING_REPORT.md)
- [Acceptance checklist](ACCEPTANCE_CHECKLIST.md)
- [Coverage manifest](COVERAGE_MANIFEST.json)
- [System architecture and execution paths](SYSTEM_ARCHITECTURE.md)
- [Feature reality matrix](FEATURE_REALITY_MATRIX.md)
- [AI and behavioural capability audit](AI_AND_BEHAVIOURAL_AUDIT.md)
- [FIOS capability map](FIOS_CAPABILITY_MAP.md)
- [API and data boundaries](API_AND_DATA_BOUNDARIES.md)
- [Route contracts and test coverage](ROUTE_CONTRACT_COVERAGE.md)
- [Accessibility and financial privacy review](ACCESSIBILITY_AND_PRIVACY_REVIEW.md)
- [Web application audit](WEB_APPLICATION_AUDIT.md)
- [Native Apple application audit](NATIVE_APPLICATION_AUDIT.md)
- [Native source membership](NATIVE_SOURCE_MEMBERSHIP_AND_WIRING.md)
- [Native async lifecycle](NATIVE_ASYNC_LIFECYCLE_AUDIT.md)
- [Authentication and passkey audit](AUTHENTICATION_AUDIT.md)
- [High-risk source review](HIGH_RISK_SOURCE_REVIEW.md)
- [Account data lifecycle](ACCOUNT_DATA_LIFECYCLE.md)
- [M-Pesa statement-to-report flow trace](MPESA_USER_FLOW_TRACE.md)
- [Quote-refresh flow trace](QUOTE_REFRESH_FLOW_TRACE.md)
- [Database and tenant audit](DATABASE_AND_TENANT_AUDIT.md)
- [Supply chain, licensing and release audit](SUPPLY_CHAIN_AND_RELEASE_AUDIT.md)
- [Cross-platform consistency](CROSS_PLATFORM_CONSISTENCY.md)
- [Financial and market audit](FINANCIAL_AND_MARKET_AUDIT.md)
- [Quantitative methodology audit](QUANTITATIVE_VALIDATION.md)
- [Security, privacy, supply chain and operations](QUALITY_AND_OPERATIONS_AUDIT.md)
- [Local performance baseline](PERFORMANCE_BASELINE.md)
- [Resource and cost baseline](RESOURCE_AND_COST_BASELINE.md)
- [Outbound integrations](OUTBOUND_INTEGRATIONS.md)
- [Scheduled operations](SCHEDULED_OPERATIONS_AUDIT.md)
- [Test suite quality](TEST_QUALITY_AUDIT.md)
- [Findings register](TECHNICAL_FINDINGS.json)
- [Investigation progress and exclusions](INVESTIGATION_PROGRESS.md)
- [Evidence reconciliation](EVIDENCE_RECONCILIATION.md)
- [Unresolved questions](UNRESOLVED_QUESTIONS.md)
- [P03 handover](P03_HANDOVER.md)

All 46 detailed acceptance items have recorded outcomes at the evidence scopes stated in the checklist, and the separate 44-item progress view is reconciled. The engineering report synthesizes the evidence gathered so far and the [P03 handover](P03_HANDOVER.md) transfers architectural questions and evidence limits. A source sweep resolved the known browser/native wrapper-generated request paths and identified orphan/unconnected clients, but detailed payload/error schemas, response branches, callers encoded outside the searched patterns/configuration, and broader Swift/browser source coverage are not exhaustive. Licensing, security/privacy, quantitative, device, operational and release matters also remain open. This is not a release, security or financial-performance certification.

The findings register contains 37 findings. F-31–F-36 cover saved-book and research numeric ranges, unsafe position-size counts, unsupported quote values and movement metadata, and same-day performance-ledger cash accumulation. F-37 covers Document Desk fact-period structural checks; accounting-basis comparability remains unverified. The KES 100,000,000 quote ceiling is an existing application limit, not an NSE-issued rule. F-25 remains a release gate, not a finding that a rights violation occurred; F-26 is not a legal conclusion and does not establish the state of off-product processes; F-27/F-28 do not establish current app-target behavior. Native rendering, deployment and live provider behavior remain unverified. The checklist records bounded review outcomes; residual risks and evidence limits are captured in the findings, unresolved questions and P03 handover.

## Scope decisions

The initial investigation and external infrastructure review were read-only. During the 2026-12-07 continuation, bounded local corrections were made for F-22 in `scripts/research/market.js` and `public/js/market-history.js`, with synthetic regression coverage. F-23 records the native status-display source correction; F-24 adds per-row Opportunity Radar anomaly availability states across JavaScript and the iPhone renderer. F-25 records public NSE distribution requirements alongside the unresolved provider and account-specific rights chain. F-26 records the missing account-erasure orchestration in checked source and incomplete cascade coverage; deployment and off-product handling remain unknown. F-27 corrects syntax/scope defects in three out-of-target Swift files; all 47 app-tree Swift files then syntax-parsed. The BacktestService typecheck still fails on visibility and nested-type errors; no app-target build/device execution covers these services. F-28 records risk/win calculation defects in a dormant backtest service, reproduced with a temporary isolated harness and compile-only shims, with no checked app caller. Scenario calculation now handles a zero-month horizon without non-finite output and rejects invalid horizons; the checked product still uses six months. Current-worktree F-13 edits mask portfolio-history, Waterfall, Risk, performance, journal and Records-screen values while Hide values is active; public instrument price history remains visible. F-20 edits expose welcome-screen refresh status and Account recovery controls, with a truthful message when no portfolio has loaded. The earlier five-file F-13/F-20 syntax parse predates the latest Records-screen masking edit; that edit has not been compiled or run. Xcode build, device/VoiceOver acceptance remain open. The focused alpha/research/market-data set passed 35/35 at its recorded checkpoint, and the Research Lab parses, but F-23/F-24 native behavior remains unbuilt and unverified on device. The 232/232 full current-worktree Node suite was a 2026-12-07 checkpoint; later full Node/Worker verification passed 297/297 on 2026-12-11. The earlier 229- and 231-test runs remain in the evidence timeline. The 39-file checkpoint was committed and pushed by Copilot Agent 3 as `bc2df4787a2ea79e3544bc38e7621a3f49704130` to `codex/td-p02-lifecycle`; six documentation follow-ups and subsequent route/privacy/research/P05 refinements were still uncommitted at the historical handoff recorded here. They are reconciled in the current documentation checkpoint. Production was not changed. No production calls, deployments, migrations, paid inference calls, or transactions were made, and no credentials or account data were opened. Existing contributor changes were preserved.

## Current isolated-worktree continuation — 2026-12-10

Two native Document Desk defects were corrected in the isolated P02 worktree: its connected refresh now requests the matching Portfolio briefing and consumes the complete document-list payload without serial detail requests; concurrent or cancelled refreshes can no longer publish stale snapshots, notices or loading state. Paired Node/Worker coverage now checks financial-journal create/retry/conflict behavior, performance-report responses, cross-tenant passkey revocation, private-document upload/list/retrieve/delete lifecycle, private tenant JSON HEAD/POST/admission behavior, and `order-preview` rejection before tenant data reads. Worker order reconciliation covers four suggestion states and invalid/missing orders without booking executions. The PWA tests its 503 response when the offline page is missing. The iPhone-facing Worker push-device route now has SQLite-backed dispatcher checks for malformed tokens, a real other-tenant order, and successful APNs-token rebinding with prior-owner deliveries removed. Research-alert preference coverage verifies invalid and unavailable opt-in responses, tenant-scoped opt-out cleanup, preservation of another tenant's alerts, and the updated report state. Rules POST coverage exercises new-rule persistence, archived-quote evaluation, one-time event creation, idempotent repeat submission and conflicting-ID rejection. Paired refresh dispatch rejects HTTP-200 quote payloads with no usable prices and preserves stale caches, archive and account prices. The broker-order import dispatcher persists one order/revision, reports the reservation, schedules one background task, and proves cross-origin rejection and no APNs call when push is unconfigured. Central Intelligence answer routing verifies deterministic cited fallback after model exceptions and untrusted source IDs; the scheduled daily brief also falls back to evidence-only output when all specialists fail. The private-document checks exposed and fixed two source defects: Node passed a Promise instead of its storage adapter, and Worker D1 mutations were prepared but never run. The full Node/Worker suite passed 253/253 at this 2026-12-10 checkpoint; the later documented 2026-12-11 run passed 297/297. Filtered public Research Lab search now retrieves a bounded 100-candidate pool before metadata filtering, and the temporal answer route verifies archive retrieval, provenance and the 14-day bound. The native Research Lab source distinguishes search failures from successful empty results and offers retry; this change passed syntax parsing only. The browser retry passed four Chromium viewport cases at the recorded checkpoint; Mobile WebKit aborted during context setup before page assertions. No iOS simulator was launched and native runtime remains unverified. Deployed D1/KV and cross-store atomicity remain unverified. These changes remain bounded investigation mitigations, not a P02 completion or P03 start.

The native Research Lab search task now keys on the account generation, query, status, type, source and both date filters, so changes trigger a fresh debounced server search; strict date validation gives inline guidance and suppresses requests while entries are incomplete, invalid or reversed. These source-level changes parse but have not had device or simulator acceptance.
