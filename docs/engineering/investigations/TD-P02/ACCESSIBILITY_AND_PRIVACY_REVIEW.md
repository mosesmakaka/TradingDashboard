# Accessibility and Financial Privacy Review

This review covers the dashboard, account controls, and selected financial detail screens at the TD-P02 revision. The source observations below are distinct from the browser launch result.

## Native product-state and recovery review

The following user journeys were traced across `DashboardHome`, `AccountConnection`, and the destination screens. This is a source-level assessment of the primary path, not device usability acceptance.

| State or journey | Source behavior | Product assessment and remaining evidence |
|---|---|---|
| First launch and returning local user | Startup attempts Keychain session restoration. If no valid account session is found, the app opens an existing on-device personal ledger when present; otherwise the welcome edition offers a private local portfolio, market edition, or synthetic sample. | Clear paths distinguish private local data from sample data. Confirm first-launch order and copy with VoiceOver and Dynamic Type on device. |
| Restored connected account | A valid unexpired cookie is restored and portfolio plus prices are fetched before the dashboard tabs render. An expired server session resets account state and posts a sign-in notice. | State transitions and expiry recovery are explicit in source. No saved dashboard snapshot is loaded offline, so a failed restoration does not preserve the last connected dashboard. |
| Keychain unavailable while device is locked | Restoration sets an unlock notice and returns without marking the account connected or loading a dashboard. The welcome choices then remain available. | The user can continue into local or sample paths. The source does not expose a dedicated retry after unlocking; relaunch behavior and the timing of the notice need device confirmation. |
| Network failure during account restoration | The account remains marked connected, the dashboard stays absent, and the app posts “Could not reach your account. Try refreshing.” The welcome screen offers “Refresh my portfolio,” which calls `refreshDashboard`. That method stores a refresh status, but the welcome view does not display `refreshStatus`. The Account sheet has a separate reload control, but its toolbar opener is only present with the loaded dashboard. | The dashboard-free welcome state has no visible refresh result and no route to the Account sheet. This is a source-confirmed recovery-flow weakness, not a runtime observation. |
| Quote refresh with a loaded dashboard | Today, Portfolio, Market and Records expose pull-to-refresh; Today also has “Refresh Today,” and Account has saved-portfolio and latest-quote actions. The account model reports the saved session date or “Quote refresh unavailable. Showing saved data.” | The loaded dashboard has repeatable refresh controls and dated status. The quote-refresh status does not distinguish an old saved quote from a current one in its text; actual provider freshness remains outside this UI review. |
| Empty and filtered collections | Market offers “Browse instruments” when the watchlist is empty. Records, performance journal, replay, and research views provide specific empty or no-match messages. | Most inspected empty states explain the condition or a next action. Labels, focus order and spoken announcements still need device inspection. |
| Sign out | The account screen requests logout and clears the local session/dashboard; on request failure it still clears local account state before surfacing the error. | The source provides a clear local exit path. Server-side revocation outcome under failure is covered separately in the authentication audit; UI confirmation and re-entry need device acceptance. |

The source review is sufficient to assess the primary product flow and its recovery affordances. It does not establish visual polish, discoverability, animation quality, accessibility conformance, network behavior, or user comprehension on a running build. The dashboard-free restoration-failure state has no user-visible refresh outcome or Account route, a concrete recovery gap to carry into product follow-up.

## Accessibility assessment scope and disposition

The source assessment covers the principal browser dashboard landmarks, keyboard navigation and focus handling, privacy dialog, data tables and chart labels, plus the main iPhone tabs, forms, research and market views, chart controls, motion preferences, privacy masking, upload progress, and widget labels. The web uses native links, buttons, headings, tables, labeled status regions and focusable SVG points in the inspected paths. The iPhone predominantly uses SwiftUI controls and provides custom accessibility text for selected chart, research, upload and widget elements. `Reduce Motion` is consulted in selected chart transitions.

The assessment found F-13, where several reachable iPhone financial detail screens bypass the privacy preference. It also found that the source has explicit descriptive labels and keyboard affordances in major paths, while their actual spoken order, focus return, Dynamic Type layout, contrast behavior and chart exploration have not been accepted on a running platform. The five existing browser scenarios stopped before assertions at launch. This completes the source-level accessibility assessment requested for P02; it does not mean that accessibility conformance or assistive-technology behavior has passed.

| Area | Source observations | Verification still needed |
|---|---|---|
| Web navigation and focus | The dashboard has a skip link, named regions, keyboard shortcuts, and focus styles. The command dialog focuses its search field on open and moves focus to the selected control for explicit actions. The event handler updates the More button’s expanded state on close. | Keyboard traversal, dialog dismissal and focus return from each opener, mobile layout and screen-reader announcements. |
| Web charts and feedback | SVG builders label charts and make individual points focusable. Several chart sections supply accompanying tables. Loading, refresh, quote coverage and statement feedback use live regions or status roles. Desktop keyboard burden can grow with the number of focusable marks. | Tab order through a long history, access to the data tables, announcement timing, forced colors and reduced motion. |
| Web privacy shield | “Hide values” opens a labeled modal with an explicit “Show values” action. Its body class hides other dashboard content and has a print rule. | Confirm background content, focus, and shortcuts while the dialog is open, including in the accessibility tree and print preview. |
| iOS motion and controls | Main views use native tabs, buttons, forms and pickers. Saved session history offers labeled date pickers alongside chart selection and checks Reduce Motion for the comparison transition. | Verify Dynamic Type, VoiceOver traversal and chart values on a supported iPhone, including switch between chart and picker. |
| iOS financial masking | The root publishes an environment preference. Views that apply the common mask redact content and replace its accessibility label with “Hidden in privacy mode.” Selected charts omit values when the preference is active. The app also overlays its content when the scene is inactive. | Validate that masked values are absent from spoken output and app-switcher snapshots. Confirm the scope of any exclusions and the independent WidgetKit sharing behavior. |

## F-13. Financial detail screens bypass the iOS masking preference

With the root toggle set to “Hide values,” connected users can still navigate from Records to Portfolio performance and Historical journal. Both destinations format financial values directly without applying the shared mask or branching on the privacy preference. The journal includes cash, amounts and share counts. The performance screen includes earnings, return, flows, dated valuations and cash. The Portfolio tab also opens saved session history, whose chart and amount rows have no privacy branch. This is a source-confirmed UI coverage gap. Actual VoiceOver output and device behavior were not observed.

Source references are in the [findings register](TECHNICAL_FINDINGS.json). Proposed acceptance for a scoped follow-up is to keep navigation and dates usable while masking amounts and numeric chart evidence when the preference is on, then verify both visible and spoken output with a synthetic portfolio.

## Browser verification attempt

Ran the existing dashboard scenarios under bundled Node 24.22.3:

```sh
node node_modules/@playwright/test/cli.js test e2e/overview.spec.cjs --workers=1 --output=/private/tmp/td-p02-a11y-browser --reporter=line
```

All five reported failures occurred at browser launch. Chromium reported macOS Mach service permission denied in its launch log for four cases. Mobile WebKit closed during launch for the fifth case. No dashboard assertion ran. The existing suite includes responsive and selected contrast assertions and sends Escape in the command dialog flow. Full keyboard traversal, privacy-shield behavior and screen-reader checks require separate runtime evidence.
