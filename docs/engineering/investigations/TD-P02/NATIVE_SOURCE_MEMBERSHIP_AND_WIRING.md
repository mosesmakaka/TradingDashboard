# Native Source Membership and Reachability Map

## Project membership

This map compares tracked Swift files with the explicit source build phases in `ios/ZiidiAssist.xcodeproj/project.pbxproj` (the project does not use a synchronized source group).

| Scope | Swift files | Evidence |
|---|---:|---|
| `ios/ZiidiAssist/` source tree, including nested `Security/` and `Services/` | 47 | File inventory |
| `ZiidiAssist` app target source phase | 31 | Explicit `PBXSourcesBuildPhase` |
| `QuoteWidget` extension source phase | 3 | `QuoteWidget.swift`, plus shared `WidgetWatchlist.swift` and `OrderActivity.swift` |
| App-tree files absent from every Xcode file reference/build phase | 16 | Name-by-name comparison with project file |

The 16 app-tree files absent from the Xcode project are:

- `DocumentUploadView.swift`, `DocumentConsentView.swift`
- `Security/BiometricAuth.swift`, `Security/KeychainStore.swift`
- `Services/BacktestService.swift`, `Services/CorporateActionsService.swift`, `Services/CorrelationService.swift`, `Services/DCAService.swift`, `Services/DividendService.swift`, `Services/ExportService.swift`, `Services/NetworkService.swift`, `Services/PositionSizeService.swift`, `Services/PriceAlertEngine.swift`, `Services/QuoteService.swift`, `Services/RebalancingService.swift`, `Services/TaxService.swift`

This corrects the earlier progress note that counted only 33 files under the app tree. The current inventory is 47 files there, 31 in the app target, and 16 absent from the project. The shared widget files are compiled by their respective target phases; this does not add them to the list of 16 unreferenced files.

## Reachable app structure

`ZiidiAssistApp` opens `DashboardHome`. With a dashboard model, the app presents four root tabs: **Today**, **Portfolio**, **Market**, and **Records**. Each tab owns a navigation stack. The account sheet provides connected-account actions, passkey sign-in, personal-ledger backup/restore, sample data and local account setup depending on state. Widget deep links route to Market and request the watchlist view. The app also responds to foregrounding by reloading a connected account.

The checked navigation source connects the Today workspace to `TradingMonitor` and `ResearchLab`; Records exposes the performance report/journal, statement import, research lab and monitor; Market/Records navigation includes issuer intelligence, research and public Document Desk destinations. These are source-level reachability results, not completed user-flow acceptance.

## Compiled and uncompiled service boundaries

- Main connected account requests are implemented in compiled `Connection.swift` and flow to the app Worker origin. The app’s session Keychain logic is in `Connection.swift`; the separate `Security/KeychainStore.swift` and `BiometricAuth.swift` files are not target members. The unused generic Keychain/biometric types therefore cannot be assumed to provide app behavior.
- All 12 files under `Services/` are absent from the Xcode project. Textual references found among them are internal: `QuoteService` uses `NetworkService`, and `PriceAlertEngine` reads `QuoteService`. No compiled app view or app entry point references those service classes. The service files may describe intended features, but they are not capabilities of the checked app target.
- `BacktestService.swift` now passes syntax parsing, but an isolated typecheck against an in-module `Dashboard.Point` stub fails because its public methods expose that internal type and two `buyAndHold` trade constructors omit the `BacktestResult.` qualification. A temporary copy with only those compile-scope shims ran the metrics and reproduced the incorrect drawdown and losing-round-trip win rate documented as F-28. This is diagnostic evidence for an out-of-target source file, not proof of an app or user-visible behavior.
- `DocumentUploadView.swift` and `DocumentConsentView.swift` are also absent from the project. Earlier source review found unresolved upload helper names in the upload flow. Private upload must remain classified as disconnected prototype material, consistent with F-08.
- `PortfolioEvidenceChecks.swift` is under `ios/Tests/`, outside the app source directory; the project does not show a corresponding XCTest target or source phase. It should not be counted as device or CI test coverage.
- `CentralResearchMediaPolicyChecks.swift` is another standalone macOS harness outside the app target and CI. It compiles with `CentralResearchAPI.swift` to exercise the production publisher-specific URL policy; it does not exercise SwiftUI `AsyncImage`, redirects, image decoding or licensing. Reproduce with `swiftc -module-cache-path /tmp/td-p02-swift-module-cache ios/ZiidiAssist/CentralResearchAPI.swift ios/Tests/CentralResearchMediaPolicyChecks.swift -o /tmp/central-research-media-policy-check && /tmp/central-research-media-policy-check`.

## Interpretation and limits

The app target compiles a bounded set of SwiftUI, account, calculation-adapter, records, research, document-desk, monitor and widget-sharing sources. Several source folders contain substantially more functionality than the app builds. Source membership and call-site search do not prove that the compiled app builds or that every navigation destination works at runtime. Current Xcode build, simulator, device, VoiceOver and widget acceptance remain unverified.
