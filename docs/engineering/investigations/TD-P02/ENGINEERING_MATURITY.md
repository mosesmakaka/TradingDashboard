# Engineering Maturity Assessment

Applies to product revision `dc58a8582c053c630cd1f79a3b29b7f8d640e71c`. Ratings describe the evidence for each dimension. Confidence measures how clearly the evidence supports the rating. It does not measure reliability in production.

| Rating | Evidence required |
|---|---|
| Undefined | No attributable implementation or operating method was found in the checked scope. |
| Experimental | Prototype, source fragment, or isolated proof supports exploration. |
| Emerging | Integrated implementation or repeatable local controls exist, with material unresolved gaps. |
| Operational | A current normal workflow runs with clear ownership and failure handling. |
| Systematically verified | Repeatable verification covers normal and degraded workflows at the reviewed revision. |
| Operationally mature | Current operational evidence supports reliability, recovery and ongoing improvement. |

| Dimension | Rating and confidence | Evidence and principal gap |
|---|---|---|
| Architecture | Emerging · high | Shared domain logic and a separate research service are mapped. Runtime ownership and route parity need work. [System architecture](SYSTEM_ARCHITECTURE.md) |
| Code quality | Emerging · medium | Shared modules and bounded tests support incremental change. Dormant code and separate dispatchers increase maintenance. [Test quality](TEST_QUALITY_AUDIT.md) |
| Financial correctness | Emerging · high | Bounded hand checks matched cost basis and Modified Dietz arithmetic. F-15 reproduced a wrong return after receipt reimport. [Financial audit](FINANCIAL_AND_MARKET_AUDIT.md) · [Account lifecycle](ACCOUNT_DATA_LIFECYCLE.md) |
| Market data integrity | Emerging · high | Quote source, date and missing coverage travel through key paths. Provider rights, live freshness and cross-client normalisation remain open. [Market audit](FINANCIAL_AND_MARKET_AUDIT.md) |
| Backend reliability | Emerging · medium | Central editions retain prior evidence and support catch-up. F-17 interrupts a notification batch and live recovery remains unverified. [Scheduled operations](SCHEDULED_OPERATIONS_AUDIT.md) · [Outbound integrations](OUTBOUND_INTEGRATIONS.md) |
| Security | Emerging · medium | Account-scoped passkey and session controls are visible. Current end-to-end ceremonies, edge limits and full ownership checks remain open. [Authentication audit](AUTHENTICATION_AUDIT.md) |
| Privacy | Emerging · high | Data boundaries and scoped cleanup exist. Whole-account erasure, deployed processing and complete masking need review. [Account lifecycle](ACCOUNT_DATA_LIFECYCLE.md) · [Accessibility review](ACCESSIBILITY_AND_PRIVACY_REVIEW.md) |
| Database integrity | Emerging · high | D1 uses user ownership and scoped queries. F-02 shows a missing relationship constraint and live migration state remains open. [Database and tenant audit](DATABASE_AND_TENANT_AUDIT.md) |
| API consistency | Emerging · high | Shared domain contracts and focused tests exist. F-11’s checked-source mismatch is remediated; deployment parity remains unverified. F-16 has a source-level briefing-scope and redundant-request mitigation in the current worktree, with iPhone runtime still unverified. [Route contract audit](ROUTE_CONTRACT_COVERAGE.md) |
| Native engineering | Emerging · high | SwiftUI and WidgetKit targets have mapped navigation and data sources. Current target build and device checks remain unverified. [Native source map](NATIVE_SOURCE_MEMBERSHIP_AND_WIRING.md) |
| Web engineering | Emerging · high | Dashboard, manifest, offline shell and shared calculations are integrated. Current Playwright launch and offline acceptance remain open. [Web audit](WEB_APPLICATION_AUDIT.md) |
| AI functionality | Emerging · high | Local rules and gated inference have mock coverage. Inference activation, attribution and accuracy remain open. [AI audit](AI_AND_BEHAVIOURAL_AUDIT.md) |
| Behavioural intelligence | Undefined · medium | Trade history and account metrics exist. Integrated behavioural scoring or validated interpretation was not found. [Behavioural audit](AI_AND_BEHAVIOURAL_AUDIT.md) |
| Performance | Emerging · high | Local calculation and bundle baselines are reproducible. Browser, device and deployed latency are unmeasured. [Performance baseline](PERFORMANCE_BASELINE.md) |
| Accessibility | Emerging · high | Semantic controls and some privacy and motion support are visible. Browser launch, VoiceOver and masking coverage require current acceptance. [Accessibility review](ACCESSIBILITY_AND_PRIVACY_REVIEW.md) |
| Testing | Emerging · high | Deterministic and in-process Worker suites run locally. Browser and five Node HTTP cases stopped before assertions. [Verification ledger](INVESTIGATION_PROGRESS.md) |
| Observability | Emerging · medium | Central publishes source health and freshness. Main scheduled jobs lack a durable heartbeat in the reviewed source. Live monitoring remains unverified. [Scheduled operations](SCHEDULED_OPERATIONS_AUDIT.md) |
| Deployment | Emerging · medium | CI and release configuration exist. The current published source revision, signed app build and rollback exercise remain open. [Release audit](SUPPLY_CHAIN_AND_RELEASE_AUDIT.md) |
| Documentation | Emerging · high | A versioned engineering baseline, checklist and finding register exist. Final P02 reconciliation remains open. [Engineering report](ENGINEERING_REPORT.md) |
| Sustainability | Emerging · high | Cache and scheduling controls are mapped and cost scenarios are modelled. Actual resource use and billing remain unmeasured. [Resource baseline](RESOURCE_AND_COST_BASELINE.md) |
| Commercial readiness | Experimental · medium | Core product flows and release planning exist. The verified financial discrepancy, permissions, data rights, account erasure and device acceptance remain release questions. [Engineering report](ENGINEERING_REPORT.md) |

The cross-cutting priorities are F-15 financial integrity, native masking and repeatable browser, device and release verification. The assessment assigns no aggregate readiness percentage. [Findings register](TECHNICAL_FINDINGS.json)
