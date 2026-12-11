# TD-P02 Engineering Report

**Status: PARTIALLY COMPLETE.** This report synthesizes the evidence gathered so far; further investigation of detailed API schemas/response branches, callers encoded outside the searched patterns/configuration, and broader Swift/browser source coverage remains. The investigated product revision is `dc58a8582c053c630cd1f79a3b29b7f8d640e71c`. Product release, operational and quantitative validation are also incomplete and are not certified by this report.

**Later verification update, 2026-12-11:** Subsequent local verification passes the full Node/Worker suite **297/297**, including the paired unknown-route initialization regression. The current static Swift parse covers 54 files but does not establish app-target typechecking, build or runtime. Cloudflare inventory refreshes are read-only; provider rights U-14 remains open because no written terms were available. No simulator was run and P03 remains on hold.

**Continuation update, 2026-12-11:** On the isolated P02 branch, the full Node/Worker suite passed **281/281 at this continuation checkpoint**. Paired Node and Worker regressions confirm anonymous cross-origin credential-revocation, invitation and email-claim requests return 403 before session lookup. Controlled-body tests prove both runtimes reject registration options after another registration consumes an invite; setup-race tests verify matching error precedence at one and two credentials. Node rereads grant/account state after parsing. Deterministic HTTP tests verify Node signup and email-invitation writes preserve each other under overlapping body parsing; these are same-process fixes, not cross-process locking. Earlier changes include paired inactive-account recovery-link checks and nine browser auth/account-management VM cases. Four standalone macOS Swift harnesses compile and pass; 54 Swift files parse. A generic iOS app build stops at asset compilation because Xcode lacks an available iPhone Simulator runtime; no simulator or iPhone run occurred. P02 stays partially complete.

## 1. Executive assessment

TradingDashboard has an integrated web portfolio dashboard, a SwiftUI iPhone target and widget, passkey-backed account services, and a separate public research Worker. Shared calculations, dated data provenance and explicit missing-data states give the product useful foundations. F-15 was the highest-priority reproduced financial-integrity issue; the isolated source now scopes classifications to import generations and has synthetic Node/Worker regression coverage, while deployment and older-client verification remain open. This continuation also reproduced source-level financial metric defects in an unreferenced backtest service (F-28), found no account-wide erasure workflow in checked source (F-26), and documented an NSE client-distribution rights gate pending product-specific approval (F-25). All 46 detailed acceptance items now have recorded outcomes at bounded evidence scopes; that is an investigation status, not proof of product readiness or quantitative performance. The 267/267 full-suite result is an earlier checkpoint; the later 2026-12-11 suite passed 297/297. Earlier 244/244 and other suite totals remain chronological evidence in the verification ledger. The browser retry passed four Chromium viewport cases; Mobile WebKit aborted during context setup before page assertions. The 47-file Swift syntax sweep is historical; a later 54-file syntax sweep passes, but syntax parsing does not establish app-target typechecking, build or runtime. Isolated typechecking still rejects BacktestService, and current app build/device acceptance remains incomplete. [Findings register](TECHNICAL_FINDINGS.json) · [Acceptance checklist](ACCEPTANCE_CHECKLIST.md)

## 2. Repository and environment

The source baseline is `mosesmakaka/TradingDashboard` on `main` at the revision above. The initial checkout contained P01 edits, which were incorporated into the documented baseline. P02 continued on a separate task branch after the documentation checkpoint. Bundled Node 24.22.3 could execute calculations and the main suite. The first current-worktree run was blocked at local socket binding; after local loopback permission was granted, the complete Node suite passed. Browser setup still has a documented WebKit page-creation blocker. The latest unsigned Xcode retry timed out during CoreSimulator initialization without verifying compilation; an earlier attempt stopped during asset-catalog compilation. [Environment baseline](ENVIRONMENT_BASELINE.md) · [Evidence reconciliation](EVIDENCE_RECONCILIATION.md)

## 3. Coverage

The manifest accounts for 314 tracked paths, including generated artifacts. The investigation traced principal account, research, market, document and presentation paths and used automated searches, test inspection and synthetic checks at varying depths. Repository-wide review percentages would hide those differences. Detailed payload/error schemas, response branches, callers encoded outside the searched patterns/configuration, remaining cross-platform cases and broader Swift/browser review remain open source coverage. [Coverage manifest](COVERAGE_MANIFEST.json) · [Progress ledger](INVESTIGATION_PROGRESS.md)

## 4. Architecture

The browser uses shared JavaScript calculations and a React overview bundle. The iPhone app uses SwiftUI and evaluates shared JavaScript through an adapter. The dashboard Worker uses D1 and serves authenticated account APIs. The Node path uses local tenant files and in-memory session state. Central Intelligence has a distinct Worker and edition store. The architecture diagrams trace checked code and configuration. [System architecture and diagrams](SYSTEM_ARCHITECTURE.md)

## 5. Feature reality

Core portfolio calculations have bounded runtime evidence. Connected iOS, trade entry, market refresh, account persistence and research have source-level integration with varying runtime coverage. Private uploads and native alert/backtest service prototypes are disconnected from their expected app entry points or Xcode targets; F-27/F-28 record syntax, type-check and quantitative defects found in those services. Broad cross-domain FIOS capabilities remain conceptual. Current production status is unverified. [Feature reality matrix](FEATURE_REALITY_MATRIX.md)

## 6. Financial integrity

Synthetic checks matched average cost, realized gain and a Modified Dietz example with a weighted withdrawal. An old end quote correctly blocked a period return. Additional whole-share split and dividend-ledger spot checks matched hand arithmetic. The web and native JavaScript paths diverged on percentage-only market moves (F-12). Reimporting a previously classified receipt produced a simulated 40% return where the corrected external-deposit classification gave 0% (F-15); the isolated-source correction now requires a generation-matched classification and returns explicit unclassified flow until that action occurs. F-22 adds explicit status for nonrepresentable returns/correlation; F-24 adds per-row status when a Radar score is unavailable. F-28's incorrect drawdown and win-rate calculations were reproduced in an isolated Swift harness with compile-only shims; the checked out-of-target source still fails direct typechecking and has no current app caller. These checks cover selected inputs. Issuer eligibility, fractional entitlements, quote adjustment and broader cross-platform differences need additional cases. [Financial audit](FINANCIAL_AND_MARKET_AUDIT.md) · [Quantitative validation](QUANTITATIVE_VALIDATION.md) · [Account lifecycle](ACCOUNT_DATA_LIFECYCLE.md)

The [cross-platform contract review](CROSS_PLATFORM_CONSISTENCY.md) compares the scopes and documents F-19, where a stale quote appears in the main web value history while the other report paths leave a gap.

## 7. Infrastructure and market data

The checked configs define two Workers, separate D1 bindings and 385–386 scheduled invocations per day. Mansa and RapidAPI adapters preserve quote provenance and use shared cache within their own scope. NSE's published terms require a distribution licence for client-facing exchange data through apps/websites; F-25 and U-14 record that TradingDashboard's specific rights chain and provider entitlements are unverified. The modelled usage tiers are hypothetical. Live data freshness, billing and applied migrations remain unverified. [Market audit](FINANCIAL_AND_MARKET_AUDIT.md) · [Scheduled operations](SCHEDULED_OPERATIONS_AUDIT.md) · [Resource and cost baseline](RESOURCE_AND_COST_BASELINE.md)

## 8. Authentication, security and privacy

Source shows account-scoped session and credential checks, hashed tokens and bounded lifetimes. The Worker has no application-level per-client challenge quota in the inspected route. F-02 concerns a latent database constraint gap in private document facts. F-13 identified local display of financial details with Hide values enabled; the current worktree adds source-level masking, with Xcode/device/VoiceOver verification open. F-26 records no whole-account deletion workflow in checked source and incomplete cascade coverage; deployment, backups, logs, provider copies and any administrative process remain unknown. No unauthorized account access was demonstrated. The [high-risk source review](HIGH_RISK_SOURCE_REVIEW.md) consolidates the checked boundaries and links their findings.

## 9. Native and web applications

The iPhone and widget targets are explicit. The app builds from 31 of 47 Swift files under its app directory. The earlier 47-file syntax sweep passed after F-27 corrections in three excluded service files; this does not prove type-checking or a current app build, and the latest Records-screen F-13 masking edit postdates that sweep and is not compiled. F-28 identifies incorrect metrics in another excluded service with no app caller. The web supplies navigation landmarks, keyboard controls and a privacy dialog. The source-level accessibility assessment found a native financial masking gap (F-13) and a welcome-screen recovery gap after account restoration fails (F-20); the current worktree adds source-level mitigations for both, but runtime acceptance remains open. Current Xcode installation, device and end-to-end VoiceOver evidence remain unavailable. Four Chromium viewport checks passed previously, but the latest five-case Playwright retry failed before browser assertions because Chromium launch permission was denied and WebKit aborted; no current browser behavior was verified. [Native source map](NATIVE_SOURCE_MEMBERSHIP_AND_WIRING.md) · [Web audit](WEB_APPLICATION_AUDIT.md) · [Accessibility review](ACCESSIBILITY_AND_PRIVACY_REVIEW.md)

## 10. AI and behavioural intelligence

The browser can answer locally through deterministic rules. The gated portfolio Worker can send selected account-derived evidence to Workers AI. Central Intelligence contains an optional three-model public-research team and two-role Q&A path, with deterministic fallback; checked config sets `CENTRAL_AI_ENABLED=0`. A mock reproduced a missing counterpoint citation. No live inference, deployed flag, provider allowance or model accuracy was verified. The reviewed source did not establish integrated behavioural scoring or psychological analysis. [AI and behavioural audit](AI_AND_BEHAVIOURAL_AUDIT.md)

## 11. Verification

At this report checkpoint, the full current-worktree Node/Worker run passed 267/267 after local loopback permission was granted; the later 2026-12-11 suite passed 297/297. An earlier run discovered 229 tests, with six HTTP cases blocked before assertions by `EPERM`; that older environment result remains documented. The historical 210/210 run remains tied to `9ded47f`. Earlier focused alpha/research/market-data tests passed 35/35. The earlier 47-file Swift syntax sweep passed after F-27 corrections; a later 54-file syntax sweep is recorded in the verification ledger. Syntax parsing does not establish type-checking, linking or runtime. The latest unsigned Xcode retry timed out during CoreSimulator initialization because no iOS simulator runtime was available. A current five-case Playwright retry failed before assertions at Chromium/WebKit launch; earlier Chromium viewport passes remain historical. Historical checks remain separated by revision and environment. [Verification ledger](INVESTIGATION_PROGRESS.md) · [Evidence reconciliation](EVIDENCE_RECONCILIATION.md) · [Performance baseline](PERFORMANCE_BASELINE.md)

## 12. Prioritised findings and evidence challenge

The register separates severity from confidence. This synthesis checks scope, plausible alternate explanations and when each item needs attention. An independent Codex subagent reviewed the F-26 account-erasure scope, independently reproduced the three F-27 syntax errors and reviewed their correction, hand-checked the F-28 examples, and later reviewed the F-28 isolated-harness/typecheck evidence and acceptance wording. The agent did not edit files or run Git. These reviews are specific to those findings and do not constitute a complete independent audit of P02.

| ID | Severity | Evidence challenge and disposition |
|---|---|---|
| F-15 | S1 | The import/report modules and authenticated Node/Worker routes historically reproduced the return error after same-ID deletion/reimport. The isolated source now scopes classification by import generation; stale labels cannot attach to a new import and legacy labels require explicit confirmation. Synthetic paired tests verify this mitigation. Deployment, real-account migration and older installed clients remain unverified. |
| F-01 | S2 | Missing dependencies and local permission errors explain the incomplete verification. Historical successes concern separately recorded environments. Retain the release verification gap without attributing failures to product code. |
| F-03 | S2 | The data transfer is an intentional gated source path. Check enablement, privacy and allowed use before activation. |
| F-06 | S2 | Node and Worker cap login and registration separately at 100 outstanding challenges per user and discoverable login at 100 globally per runtime store. Paired synthetic routes verify matching 429 responses, account/operation isolation and concurrent final-slot admission for login and discoverable challenges. The row caps do not limit request or WebAuthn option-generation volume; account-specific aggregate rows scale with account count, and any caller can exhaust the discoverable pool. External edge limits, deployed D1 behavior and abuse resistance remain unverified; no exploit is claimed. |
| F-19 | S2 | The web value chart accepts a stale dated mark while daily comparisons, iPhone replay and period reporting show a gap under the same synthetic input. |
| F-20 | S3 | Original source gap; current-worktree welcome UI shows refresh status and makes Account reload/recovery controls reachable. Device behavior and spoken status remain unverified. |
| F-22 | S3 | Synthetic extreme inputs reproduced unrepresentable returns/correlation and overflow; local changes now expose numeric coverage states. Live-provider plausibility was not established. |
| F-23 | S3 | The iPhone research renderer bypassed its status label map; the source correction syntax-parses but has no current app build/device acceptance. |
| F-24 | S3 | A finite price move produced an unrepresentable anomaly score while the result implied `unusual: false`; row-level availability is now explicit, with no live-feed validation. |
| F-25 | S2 | Official NSE pages require a distribution licence for client-facing app/web delivery; specific TradingDashboard and vendor grants remain unknown. This is a release gate, not a breach conclusion. |
| F-26 | S2 | No account-wide erasure orchestration was found in checked source; cascading coverage is incomplete. Deployed schemas and off-product retention processes are unknown. |
| F-27 | S3 | Three syntax errors reproduced in services outside the Xcode target and were locally corrected; all 47 sources parse, but none of those services is type/runtime verified. |
| F-28 | S3 | Dormant backtest service formulas overstate drawdown and misstate win rate in hand-checked examples. No app target membership or caller was found. |
| F-18 | S2 | Interrupted Worker signup verification consumed the original link and activated the account before an injected grant write failure. The separate recovery route and live D1 were not exercised. |
| F-13 | S2 | Original source gap; current-worktree mitigation masks the reviewed account values. Device and spoken behaviour remain unverified. This is a local privacy control follow-up, not a verified release closure. |
| F-02 | S3 | The missing composite relationship is visible in the schema. No active fact insert or cross-account exposure was established. |
| F-05 | S3 | Primary-host cookie scope explains the fallback limitation under the checked client contract. Mirror deployment behaviour was not observed. |
| F-07 | S3 | The original P02 source had a Swift-allocation/C-`free()` mismatch and leaked the successful nonce buffer. The current helper replaces those raw pointers with scoped `Data.withUnsafeMutableBytes` buffers and passes iOS-target typechecking. No reachable caller or runtime failure was found; upload integration and Keychain/runtime behaviour remain unverified. |
| F-08 | S3 | Target membership and unresolved references establish an integration gap. Private uploads are intentionally gated. |
| F-09 | S3 | The standalone alert files are outside both targets. The server monitor remains a distinct implementation. |
| F-10 | S3 | The compiled poller has no checked caller. Manual refresh and scheduled market capture still exist. |
| F-11 | S3 (historical; source remediated) | Baseline dispatcher precedence caused a documented route divergence; commit `54950a0` corrected the Worker and current Node/Worker integration assertions cover both named GET routes. Deployment parity remains unverified. |
| F-12 | S3 | Matching synthetic inputs reproduced a difference in market-move coverage. The test did not show a cost-basis mismatch. |
| F-14 | S3 | Two mocked citations reproduced the dropped source. Checked config disables the enhanced answer path. |
| F-16 | S3 | The previous connected refresh loaded Today while the Desk searched for Portfolio. Current isolated source requests the matching Portfolio scope and removes redundant per-document detail calls; iPhone rendering/build remains unverified. |
| F-17 | S3 | A local mock reproduced one thrown APNs transport error ending the delivery batch before the next item. Subsequent scheduler behaviour and production impact remain unverified. |
| F-04 | S4 | Reclassified as architecture context. Overlapping orchestration alone is not a defect. F-11 records the historical dispatcher divergence, remediated in the current source. |

Full source references and proposed missions are in the [findings register](TECHNICAL_FINDINGS.json).

## 13. Engineering strengths

The shared calculation code reduces unnecessary duplication. Tests cover deterministic accounting and several Worker contracts. Explicit quote dates and missing-data states improve interpretation. Session and account scopes are visible in source, and Central Intelligence can retain and label prior evidence while a source is degraded. [Financial audit](FINANCIAL_AND_MARKET_AUDIT.md) · [Test quality](TEST_QUALITY_AUDIT.md) · [Scheduled operations](SCHEDULED_OPERATIONS_AUDIT.md)

## 14. FIOS capability gap

The product has meaningful portfolio, records and research foundations. Execution workflows, broad institutional governance and behaviour interpretation require additional product and validation work. These are future capabilities on the roadmap. [FIOS capability map](FIOS_CAPABILITY_MAP.md)

## 15. Investigation decisions

The audit groups evidence by subsystem and uses a single finding register. It treats tracked generated assets as inventory and traces their authored inputs. Synthetic inputs isolate calculation and model behaviour without accessing account data or paid services. Benchmarks use Node because a current device run was unavailable. Temporary dependencies and browser output were local verification aids. Maturity ratings describe the strongest evidence for each capability. [Progress ledger](INVESTIGATION_PROGRESS.md) · [Coverage manifest](COVERAGE_MANIFEST.json)

## 16. Blockers and uncertainties

The current deployment, applied migrations, account billing, data entitlements, provider history and physical-device acceptance remain unverified. An initial Node attempt had six HTTP checks stop before assertions because local listener creation was denied; after turn-scoped loopback permission, the earlier 267/267 full-suite checkpoint passed, and the later 2026-12-11 suite passed 297/297. Account erasure, NSE data-rights confirmation, type-checking of excluded services and thorough financial validation remain open. These are documented findings and follow-through tasks; they do not mean the requested P02 investigation artifacts are absent. [Unresolved questions](UNRESOLVED_QUESTIONS.md) · [Acceptance checklist](ACCEPTANCE_CHECKLIST.md)

## 17. Recommended immediate priorities

Complete deployment/client verification for the isolated F-15 correction. Verify the current iPhone privacy-mode mitigation in F-13 on device, including visible and spoken output. Complete detailed request/error schemas and response-branch coverage, identify any callers outside the scanned patterns/configuration, verify runtime parity, broaden quantitative validation beyond synthetic fixtures, and verify current deployment/resource data before making release claims. Confirm privacy, attribution and cost controls before activating optional inference or private uploads. These are follow-through items for P03/P06 and release readiness. [Findings register](TECHNICAL_FINDINGS.json) · [Acceptance checklist](ACCEPTANCE_CHECKLIST.md)

The findings register contains 28 entries. Its 123 local source references resolve to existing files and valid cited line ranges; this structural check does not independently reproduce every finding. The [engineering maturity assessment](ENGINEERING_MATURITY.md) rates 21 dimensions using an evidence rubric at revision `dc58a858`. The [44-item progress report](INVESTIGATION_PROGRESS.md) tracks founder-facing review progress; all 46 detailed criteria now have recorded outcomes at stated evidence scopes. Criteria 15, 17–24 and 29–30 record bounded API/provider investigation, calculation checks/methodology, auth/security/privacy/AI classification, and cost/accessibility assessments. Quantitative validation, live/deployed assurance and release validation are not established. Maturity ratings describe the inspected evidence, not current operational reliability.

## 18. Mission status

**PARTIALLY COMPLETE.** The 44-item review is 44/44 and all 46 detailed outcomes are recorded at bounded scopes. The report, findings register, unresolved-question list, evidence history and P03 checkpoint handover are present. Detailed response contracts/branches, callers outside the scanned patterns/configuration and broader Swift/browser coverage remain under investigation; rights, financial, accessibility, deployment and release evidence also remain open. [Acceptance checklist](ACCEPTANCE_CHECKLIST.md)

## 19. P03 handover

TD-P03 is Architectural Forensic Analysis. The current [P03 handover](P03_HANDOVER.md) is a checkpoint that transfers principal architecture questions and dependencies; final P02 closeout and P03 acceptance remain in progress.
