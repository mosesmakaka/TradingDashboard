# Accessibility and Financial Privacy Review

This review covers the dashboard, account controls, and selected financial detail screens at the TD-P02 revision. The source observations below are distinct from the browser launch result.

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
