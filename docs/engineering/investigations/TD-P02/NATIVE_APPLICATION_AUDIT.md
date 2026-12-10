# Native Apple Application Audit — Source Pass

## Target and startup architecture

The explicit Xcode project defines the `ZiidiAssist` iOS app and `QuoteWidget` extension, using SwiftUI/WidgetKit and an iOS 26 deployment target. `ZiidiAssistApp` launches `DashboardHome`. The root view first restores an account session from Keychain; when none is restored, it attempts to open a saved on-device personal ledger. Users can also open a clearly labeled sample portfolio, create a local personal portfolio, or use the authenticated connected-account flow.

Connected and local ledgers are separate states. `AccountConnection` maintains the connected `Dashboard`; `PersonalLedger` stores locally entered events under Application Support and converts them into the shared dashboard model. Personal ledger saves use atomic writes with `.completeFileProtection`. The connected quote/session data comes from the authenticated Worker API and is held in the app model/session rather than copied into the personal ledger.

## Shared financial calculations

`Dashboard.load()` evaluates `calc.js`, `market-history.js` and `DashboardAdapter.js` in JavaScriptCore, then decodes the JSON model into Swift `Dashboard` types. The browser and native connected dashboard therefore share the same position/summary/history calculation sources. SwiftUI owns presentation, platform interactions, on-device ledger validation, and separate native research/storage services. `scripts/performance-ledger.js` remains a separate event-based performance calculation and has not been shown to be mathematically identical to the native personal ledger.

## Authentication and local protection

- Native sign-in uses an `ASWebAuthenticationSession` handoff with random state and PKCE verifier/challenge, then exchanges the one-time authorization code for the account session. The restore path reconstructs a host-only secure cookie from a Keychain record, checks its expiry and reloads the account.
- The saved session item is configured `kSecAttrAccessibleWhenUnlockedThisDeviceOnly`; network sessions use ephemeral configuration with URL cache disabled. Sign-out/reset cancels work, clears the Keychain session item, ends live activities and clears in-memory account state.
- `PersonalLedger` is saved with complete file protection. Export services create user-requested files in Documents; their sharing/deletion lifecycle was not audited in this pass.
- `BiometricAuth` and generic `KeychainStore` classes exist, but repository search found no use of `BiometricAuth.shared` or `KeychainStore.shared`. No app-level Face ID/Touch ID gate is established by the current call graph. This does not imply the device lacks its normal passcode/biometric lock.

## Quote refresh and fallback

The connected dashboard uses `AccountConnection.refreshDashboard()` and `/api/refresh` on user refresh actions. Foreground return reloads stored account data but does not request new quotes. The compiled `Connection.swift` polling helper has no caller, so automatic quote polling is not active in the checked target (F-10). The separate `QuoteService` / `PriceAlertEngine` source is outside the target and disconnected as recorded in F-09. `requestWithFallback()` retries authenticated portfolio, prices and quote-refresh paths against a second host; because the session is `__Host-` scoped to the primary host, the fallback cannot receive that cookie under the checked API contract. For the active data-read fallback, if the fallback is reachable and returns a same-host `/login` redirect (or `401`) while connected, `request()` calls `reset()`, deleting the saved Keychain session and local connection state without revoking the server-side primary session. The refresh-fallback path exists in source but its polling caller is unconnected (F-10).

## Widget data boundary

The widget reads an App Group JSON snapshot containing up to six pinned quote summaries, a total count, and a sample indicator. Widget sharing is opt-in via a stored preference; `WidgetWatchlist.sync()` does not write unless enabled, and disabling sharing publishes an empty snapshot. The widget does not serialize the portfolio ledger or account cash. This is a useful privacy boundary in source; App Group entitlement/signing and actual widget refresh cadence were not verified in P02.

## Native service maturity and integration

The app source tree contains 47 Swift files, while the app target source phase includes 31; 16 files are absent from the Xcode project, including every file under `Services/`, both generic `Security/` helpers, and the private upload/consent views. The compiled account connection performs its own Keychain session handling. The quote/alert services reference each other only; they are not app-target capabilities. The Document Desk and Central Intelligence views have concrete navigation/network call sites. See `NATIVE_SOURCE_MEMBERSHIP_AND_WIRING.md` for the file-level comparison; upload views also refer to unresolved helpers (F-08).

## Accessibility and platform behavior

Sampled native views use SwiftUI controls, semantic labels, Dynamic Type adaptations, reduced-motion handling, privacy masking, scene-phase behavior and accessibility hints. The project includes `PrivacyInfo.xcprivacy`, entitlements, Keychain/session code, app-group widget snapshots, live-activity/order-monitor code and local export services. These source signals do not establish device behavior. The current unsigned generic iOS build was attempted but failed during asset-catalog thinning because Xcode had no available iPhone Simulator runtime; no simulator was launched. Physical installation, VoiceOver/Dynamic Type/Reduce Motion acceptance, notification permission handling and app-group widget verification remain unperformed.

The [accessibility review](ACCESSIBILITY_AND_PRIVACY_REVIEW.md) records F-13 at the investigated source revision. Current-worktree edits now mask the reviewed native account financial values while “Hide values” is active; a complete current Xcode build, device display and spoken behavior remain unverified.

## Assessment

The connected dashboard and on-device ledger are distinct user paths, and they reuse the same dashboard calculation engine. Session storage and local-ledger file protection are explicit in compiled source. The tracked Swift tree overstates app-target capability because 16 source files are not in the project; current device acceptance is not established. See the [Feature Reality Matrix](FEATURE_REALITY_MATRIX.md), [Native Source Membership and Reachability Map](NATIVE_SOURCE_MEMBERSHIP_AND_WIRING.md), [Native Async and Lifecycle Audit](NATIVE_ASYNC_LIFECYCLE_AUDIT.md), and findings F-05, F-07, F-08, F-09 and F-10 for scoped issues.
