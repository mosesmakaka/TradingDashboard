# TD-P02 Repository Investigation

**Status:** PARTIALLY COMPLETE — investigation in progress
**Investigated revision:** `dc58a8582c053c630cd1f79a3b29b7f8d640e71c` (`main`)
**Date:** 2026-12-02

This is the evidence-led technical baseline for TD-P02. It separates source observations from executed checks, prior documentation, user-confirmed choices, and deployment facts that remain inaccessible. P01 is recorded as **implemented, verification incomplete**; P02 proceeds without treating it as verified.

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

These consolidated records cover the initial P02 pass. They do not imply that every tracked file or acceptance criterion has been investigated. Path groups and explicit gaps are recorded in the manifest and progress log. Do not treat this partial baseline as a release or security certification.

The findings register contains 28 findings, including F-22 for market-statistic range handling, F-23 for the source-corrected iPhone status-label wiring, F-24 for the source-corrected Radar anomaly-score state, F-25 for the unverified NSE/provider rights chain, F-26 for the absence of an account-wide erasure workflow in checked source, F-27 for three corrected syntax defects in Swift service files outside the Xcode target, and F-28 for invalid risk/win metrics in an unreferenced backtest service. F-23/F-24 native behavior remains unbuilt and unverified on device; F-25 is a release gate, not a finding that a rights violation occurred; F-26 is not a legal conclusion and does not establish the state of off-product processes; F-27/F-28 do not establish current app-target behavior. The acceptance checklist links current evidence and identifies open criteria for the final report.

## Scope decisions

The initial investigation and external infrastructure review were read-only. During the 2026-12-07 continuation, bounded local corrections were made for F-22 in `scripts/research/market.js` and `public/js/market-history.js`, with synthetic regression coverage. F-23 records the native status-display source correction; F-24 adds per-row Opportunity Radar anomaly availability states across JavaScript and the iPhone renderer. F-25 records public NSE distribution requirements alongside the unresolved provider and account-specific rights chain. F-26 records the missing account-erasure orchestration in checked source and incomplete cascade coverage; deployment and off-product handling remain unknown. F-27 corrects syntax/scope defects in three out-of-target Swift files; all 47 app-tree Swift files now syntax-parse. The BacktestService typecheck still fails on visibility and nested-type errors; no app-target build/device execution covers these services. F-28 records risk/win calculation defects in a dormant backtest service, reproduced with a temporary isolated harness and compile-only shims, with no checked app caller. Scenario calculation now handles a zero-month horizon without non-finite output and rejects invalid horizons; the checked product still uses six months. The focused alpha/research/market-data set passes 35/35, and the Research Lab parses, but F-23/F-24 native behavior remains unbuilt and unverified on device. The latest full current-worktree Node suite passed 232/232 after local loopback permission was granted. The earlier 229- and 231-test runs remain in the evidence timeline. These changes are not committed or deployed. Investigation documents and focused tests were also updated. No production calls, deployments, migrations, paid inference calls, or transactions were made, and no credentials or account data were opened. Existing contributor changes were preserved.
