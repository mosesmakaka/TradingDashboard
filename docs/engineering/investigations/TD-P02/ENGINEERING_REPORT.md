# TD-P02 Engineering Report

**Status: PARTIALLY COMPLETE.** This report consolidates the available P02 evidence and remains a draft for closeout. The investigated product revision is `dc58a8582c053c630cd1f79a3b29b7f8d640e71c`.

## 1. Executive assessment

TradingDashboard has an integrated web portfolio dashboard, a SwiftUI iPhone target and widget, passkey-backed account services, and a separate public research Worker. Shared calculations, dated data provenance and explicit missing-data states give the product useful foundations. The highest-priority reproduced issue is F-15, where an obsolete receipt classification silently changes historical performance after deletion and reimport. Current browser, device and deployment evidence remains incomplete. [Findings register](TECHNICAL_FINDINGS.json) · [Acceptance checklist](ACCEPTANCE_CHECKLIST.md)

## 2. Repository and environment

The source baseline is `mosesmakaka/TradingDashboard` on `main` at the revision above. The initial checkout contained P01 edits, which were incorporated into the documented baseline. P02 continued on a separate task branch after the documentation checkpoint. Bundled Node 24.22.3 could execute calculations and the main suite. The observed shell restricted local socket binding and browser launch. Xcode failed during asset catalogue compilation after CoreSimulator errors. [Environment baseline](ENVIRONMENT_BASELINE.md) · [Evidence reconciliation](EVIDENCE_RECONCILIATION.md)

## 3. Coverage

The manifest accounts for 314 tracked paths, including generated artifacts. The investigation traced principal account, research, market, document and presentation paths and used automated searches, test inspection and synthetic checks at varying depths. Repository-wide review percentages would hide those differences. Exact API contracts, remaining cross-platform cases and exhaustive Swift and browser review remain open. [Coverage manifest](COVERAGE_MANIFEST.json) · [Progress ledger](INVESTIGATION_PROGRESS.md)

## 4. Architecture

The browser uses shared JavaScript calculations and a React overview bundle. The iPhone app uses SwiftUI and evaluates shared JavaScript through an adapter. The dashboard Worker uses D1 and serves authenticated account APIs. The Node path uses local tenant files and in-memory session state. Central Intelligence has a distinct Worker and edition store. The architecture diagrams trace checked code and configuration. [System architecture and diagrams](SYSTEM_ARCHITECTURE.md)

## 5. Feature reality

Core portfolio calculations have bounded runtime evidence. Connected iOS, trade entry, market refresh, account persistence and research have source-level integration with varying runtime coverage. Private uploads and native alert service prototypes are disconnected from their expected app entry points or Xcode targets. Broad cross-domain FIOS capabilities remain conceptual. Current production status is unverified. [Feature reality matrix](FEATURE_REALITY_MATRIX.md)

## 6. Financial integrity

Synthetic checks matched average cost, realized gain and a Modified Dietz example with a weighted withdrawal. An old end quote correctly blocked a period return. Additional whole-share split and dividend-ledger spot checks matched hand arithmetic. The web and native JavaScript paths diverged on percentage-only market moves (F-12). Reimporting a previously classified receipt produced a simulated 40% return where the corrected external-deposit classification gave 0% (F-15). These checks cover selected inputs. Issuer eligibility, fractional entitlements, quote adjustment and broader cross-platform differences need additional cases. [Financial audit](FINANCIAL_AND_MARKET_AUDIT.md) · [Quantitative validation](QUANTITATIVE_VALIDATION.md) · [Account lifecycle](ACCOUNT_DATA_LIFECYCLE.md)

The [cross-platform contract review](CROSS_PLATFORM_CONSISTENCY.md) compares the scopes and documents F-19, where a stale quote appears in the main web value history while the other report paths leave a gap.

## 7. Infrastructure and market data

The checked configs define two Workers, separate D1 bindings and 385–386 scheduled invocations per day. Mansa and RapidAPI adapters preserve quote provenance and use shared cache within their own scope. The modelled usage tiers are hypothetical. Live data freshness, provider rights, billing and applied migrations remain unverified. [Market audit](FINANCIAL_AND_MARKET_AUDIT.md) · [Scheduled operations](SCHEDULED_OPERATIONS_AUDIT.md) · [Resource and cost baseline](RESOURCE_AND_COST_BASELINE.md)

## 8. Authentication, security and privacy

Source shows account-scoped session and credential checks, hashed tokens and bounded lifetimes. The Worker has no application-level per-client challenge quota in the inspected route. F-02 concerns a latent database constraint gap in private document facts. F-13 concerns local display of financial details with Hide values enabled. No unauthorized account access was demonstrated. Whole-account erasure, deployment controls and retention need separate verification. [Authentication audit](AUTHENTICATION_AUDIT.md) · [Tenant audit](DATABASE_AND_TENANT_AUDIT.md) · [Account lifecycle](ACCOUNT_DATA_LIFECYCLE.md)

## 9. Native and web applications

The iPhone and widget targets are explicit. The app builds from 31 of 47 Swift files under its app directory. The web supplies navigation landmarks, keyboard controls and a privacy dialog. The source-level accessibility assessment found reachable native views that bypass financial masking (F-13) and a welcome-screen recovery gap after account restoration fails (F-20). Current Xcode installation, device and end-to-end VoiceOver evidence remain unavailable, and all five browser cases stopped at launch. [Native source map](NATIVE_SOURCE_MEMBERSHIP_AND_WIRING.md) · [Web audit](WEB_APPLICATION_AUDIT.md) · [Accessibility review](ACCESSIBILITY_AND_PRIVACY_REVIEW.md)

## 10. AI and behavioural intelligence

The browser can answer locally through deterministic rules. The gated portfolio Worker can send selected account-derived evidence to Workers AI. Central Intelligence has a public-evidence fallback and separate gated synthesis. A mock reproduced a missing counterpoint citation. The reviewed source did not establish integrated behavioural scoring or psychological analysis. Model accuracy and deployed inference policy remain open. [AI and behavioural audit](AI_AND_BEHAVIOURAL_AUDIT.md)

## 11. Verification

The full Node suite loaded 210 cases. Of those, 205 passed and five stopped at loopback bind before assertions. Seven assistant tests and 32 research and document tests passed in subsequent focused runs. The unsigned iOS build failed and a separate single-file Swift typecheck passed. All five existing Playwright cases stopped at browser launch. Synthetic calculation timings and tracked bundle sizes were measured locally. Historical checks reported stronger results and are preserved with their revision and environment limits. [Verification ledger](INVESTIGATION_PROGRESS.md) · [Evidence reconciliation](EVIDENCE_RECONCILIATION.md) · [Performance baseline](PERFORMANCE_BASELINE.md)

## 12. Prioritised findings and evidence challenge

The register separates severity from confidence. The review below checks scope, plausible alternate explanations, and when each item needs attention. No second reviewer participated.

| ID | Severity | Evidence challenge and disposition |
|---|---|---|
| F-15 | S1 | The real import and report modules reproduced the return error. The condition requires reuse of a classified receipt ID after deletion. Voiding and reclassifying resolves the synthetic case. Prioritise a financial integrity correction. |
| F-01 | S2 | Missing dependencies and local permission errors explain the incomplete verification. Historical successes concern separately recorded environments. Retain the release verification gap without attributing failures to product code. |
| F-03 | S2 | The data transfer is an intentional gated source path. Check enablement, privacy and allowed use before activation. |
| F-06 | S2 | Reviewed route lacks an application quota. External edge limits were unavailable. Do not infer successful abuse. |
| F-19 | S2 | The web value chart accepts a stale dated mark while daily comparisons, iPhone replay and period reporting show a gap under the same synthetic input. |
| F-20 | S3 | Source tracing shows that when connected-account restoration fails, the dashboard-free welcome screen's retry has no visible result and the Account reload control is unreachable. Device behavior was not exercised. |
| F-18 | S2 | Interrupted Worker signup verification consumed the original link and activated the account before an injected grant write failure. The separate recovery route and live D1 were not exercised. |
| F-13 | S2 | Reachable financial detail views omit masking in source. Device and spoken behaviour remain unverified. This is a local privacy control gap. |
| F-02 | S3 | The missing composite relationship is visible in the schema. No active fact insert or cross-account exposure was established. |
| F-05 | S3 | Primary-host cookie scope explains the fallback limitation under the checked client contract. Mirror deployment behaviour was not observed. |
| F-07 | S3 | The allocation and cleanup mismatch is visible in the utility. No reachable caller or runtime memory failure was found. |
| F-08 | S3 | Target membership and unresolved references establish an integration gap. Private uploads are intentionally gated. |
| F-09 | S3 | The standalone alert files are outside both targets. The server monitor remains a distinct implementation. |
| F-10 | S3 | The compiled poller has no checked caller. Manual refresh and scheduled market capture still exist. |
| F-11 | S3 | Dispatcher precedence establishes route divergence. A user-facing caller failure was not established. |
| F-12 | S3 | Matching synthetic inputs reproduced a difference in market-move coverage. The test did not show a cost-basis mismatch. |
| F-14 | S3 | Two mocked citations reproduced the dropped source. Checked config disables the enhanced answer path. |
| F-16 | S3 | The server fixture returns Portfolio and Today separately. The reachable connected Document Desk loads only Today, then searches the resulting snapshot for Portfolio. iPhone rendering remains unverified. |
| F-17 | S3 | A local mock reproduced one thrown APNs transport error ending the delivery batch before the next item. Subsequent scheduler behaviour and production impact remain unverified. |
| F-04 | S4 | Reclassified as architecture context. Overlapping orchestration alone is not a defect. F-11 separately records a concrete divergence. |

Full source references and proposed missions are in the [findings register](TECHNICAL_FINDINGS.json).

## 13. Engineering strengths

The shared calculation code reduces unnecessary duplication. Tests cover deterministic accounting and several Worker contracts. Explicit quote dates and missing-data states improve interpretation. Session and account scopes are visible in source, and Central Intelligence can retain and label prior evidence while a source is degraded. [Financial audit](FINANCIAL_AND_MARKET_AUDIT.md) · [Test quality](TEST_QUALITY_AUDIT.md) · [Scheduled operations](SCHEDULED_OPERATIONS_AUDIT.md)

## 14. FIOS capability gap

The product has meaningful portfolio, records and research foundations. Execution workflows, broad institutional governance and behaviour interpretation require additional product and validation work. These are future capabilities on the roadmap. [FIOS capability map](FIOS_CAPABILITY_MAP.md)

## 15. Investigation decisions

The audit groups evidence by subsystem and uses a single finding register. It treats tracked generated assets as inventory and traces their authored inputs. Synthetic inputs isolate calculation and model behaviour without accessing account data or paid services. Benchmarks use Node because a current device run was unavailable. Temporary dependencies and browser output were local verification aids. Maturity ratings describe the strongest evidence for each capability. [Progress ledger](INVESTIGATION_PROGRESS.md) · [Coverage manifest](COVERAGE_MANIFEST.json)

## 16. Blockers and uncertainties

The current deployment, applied migrations, account billing, data entitlements, provider history and physical-device acceptance remain unverified. The local browser and Node HTTP checks did not reach assertions for the affected cases. Accessible work remains for detailed route and consumer inventory, broader finance cases and release verification. [Unresolved questions](UNRESOLVED_QUESTIONS.md) · [Acceptance checklist](ACCEPTANCE_CHECKLIST.md)

## 17. Recommended immediate priorities

Prioritise F-15 in a scoped financial correction mission. Verify the current iPhone privacy mode and release path, including the additional details in F-13. Complete the remaining API consumer, financial and deployment evidence before making release claims. Confirm privacy, attribution and cost controls before activating optional inference or private uploads. [Findings register](TECHNICAL_FINDINGS.json) · [Acceptance checklist](ACCEPTANCE_CHECKLIST.md)

The [engineering maturity assessment](ENGINEERING_MATURITY.md) rates 21 dimensions using an evidence rubric. The [44-item progress report](INVESTIGATION_PROGRESS.md) tracks founder-facing review progress.

## 18. Mission status

**PARTIALLY COMPLETE.** The current report and severity review establish a usable checkpoint. Material acceptance gaps and the final permanent engineering record updates remain open. [Acceptance checklist](ACCEPTANCE_CHECKLIST.md)

## 19. P03 handover

TD-P03 is Architectural Forensic Analysis. The draft handover identifies architecture questions and source dependencies. P03 remains pending P02 closeout. [P03 handover](P03_HANDOVER.md)
