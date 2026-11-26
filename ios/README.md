# Ziidi Assist for iPhone

Open ZiidiAssist.xcodeproj and select the ZiidiAssist scheme. The minimum deployment target is iOS 26. Device builds require a signing team in Xcode. The standard scheme signs the app and widget with their shared App Group. To develop the on-device app using a profile without App Groups, set `ZIIDI_ENTITLEMENTS` and `ZIIDI_WIDGET_ENTITLEMENTS` to empty for that local build.

## Data sources

Choose **Explore sample portfolio** to see the app with fictional trades and prices. **Account and data** lets you switch between the sample and your personal portfolio. The personal ledger is kept when switching. Account and data also accepts the dashboard's portfolio.json and prices.json together through Files. These contain private data. The app keeps imported file previews in memory. The personal portfolio is stored separately on this iPhone. Kill the app or select Close local portfolio to discard a local session.

The app bundles the repository's pure calculation and market-history scripts by reference. Those two JavaScript resources execute in JavaScriptCore. The app reads only its own synthetic fixtures at build time. Dashboard browsing, charts, records, and controls are implemented in SwiftUI.

## Personal portfolio

Choose **Open my portfolio** on the welcome screen and choose **Record activity** to record a deposit, withdrawal, buy, sell or manual quote. Dates use Nairobi time. Historical entries must leave later cash balances and share quantities valid. The ledger reopens on launch and uses the dashboard’s shared valuation engine. Its last recorded prices come from trades and manually entered quotes.

Records shows the full activity history and supports removing the latest dated entry after confirmation. In **Account and data**, save a JSON backup to Files or restore one into an empty personal portfolio. This on-device ledger is separate from the connected Worker account and session-only file previews.

## Connected account setup

The Worker uses its hostname as its passkey relying-party identifier. A live build needs a signing profile with the Associated Domains capability and the user-defined build setting ZIIDI_ENTITLEMENTS set to ZiidiAssist/Live.entitlements. Configure these on the app target for your Apple Developer team. The default configuration deliberately permits local-file and sample use without that entitlement.

The deployed relying-party host must serve /.well-known/apple-app-site-association publicly over HTTPS, as application/json, without a redirect or login. Its webcredentials.apps array must include the signed app's application identifier (Apple app ID prefix and bundle identifier). Preserve any existing associated apps. Provisioning and hostname association are external release dependencies. Changing the relying-party hostname breaks existing credential matching.

Live login uses Apple's passkey assertion flow and the existing Worker options and verify endpoints. The native app keeps the account cookie in an ephemeral URLSession and reauthenticates after process termination. Use Account-specific passkey for an older credential. Session expiry clears private state. Registered users can reload saved data, request a provider refresh, ask AI Assistance, and preview, import and reconcile M-Pesa CSV records. Sign-up and recovery use the existing dashboard website.

## Data interpretation

Replay shows share value across saved market sessions and includes changes in quantity held. The open-position waterfall explains unrealized gain or loss since acquisition. Quote estimates and missing comparison values are labeled separately. The stress test shocks the largest holding and the remaining positions while keeping cash fixed. Dividend amounts are projections.

M-Pesa input uses the existing server format: transaction_id,date,description,amount,currency. Preview sends the selected CSV to the signed-in account's Worker. Import requires a second confirmation. Mapping to cash, a recorded trade or ignored status requires confirmation and uses the server's validation and duplicate checks.

The Connected build configuration enables the live entitlements. Select it in the scheme's Run configuration after registering the associated domain and the group.com.ziidiassist.portfolio App Group for the app and widget targets. Standard Debug and Release request only the shared App Group. Apple provisioning profiles for both `com.ziidiassist.portfolio` and `com.ziidiassist.portfolio.quote` must authorize the same group. The Home Screen widget uses the App Group to read the explicitly shared watchlist. Open Market → Watchlist and turn on Show watchlist on Home Screen. Turn it off to clear the shared snapshot.

Portfolio Replay is also available as an App Shortcut. It opens the native history view once a portfolio is loaded. Market research sends questions and an optional company symbol to the public research service. The service returns source-linked evidence and labels any AI-assisted response. Private portfolio calculations remain available in the portfolio and records screens.

## First-run verification

- On a fresh install, try the sample portfolio and check that Portfolio Replay compares two dated observations. Select the earliest date and confirm it explains why there is no earlier session.
- Open Account and data, switch to the on-device portfolio, and use Record activity to enter a deposit. Check the cash balance after switching to the sample and back, then relaunch the app and check that the ledger reopens.
- With a small screen or a large Dynamic Type size, confirm you can scroll to all welcome actions.

## Public iPhone release

The iPhone target compiles its app icon from a universal 1024 × 1024 asset catalog entry. Its bundled privacy manifest declares UserDefaults access for the local watchlist. Use Xcode Organizer to check the archive’s compiled icon, privacy report and embedded widget.

For a connected beta, verify passkey sign-in with a dedicated reviewer account and check that the signed archive has the expected App Group and APNs environment. The shared scheme currently archives Release. Connected is a development configuration with a development APNs entitlement. Distribution needs the team’s matching profiles and production push configuration.

In a connected account, open **Records → Portfolio performance** and choose two Nairobi dates. The app uses the existing historical performance endpoint to show earnings, return, cash flows and dated valuations. Maintain the historical journal in Records → Historical journal. It uses the [journal API](../docs/performance-ledger.md). Before distribution, exercise reports with a valid opening statement and observed endpoint quotes, then repeat with missing quotes and an out-of-date opening statement.

Before submission, publish the privacy policy and make it accessible inside the app, verify the App Store Connect privacy disclosures against the production data flow, and provide an in-app account deletion path if registration is offered. The [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) cover these requirements. Verify the signed archive on a physical device before submitting.

## Portfolio and market workspace

The portfolio opens with account value, cost-relative unrealized return, cash, and quote coverage. The overview shows three positions and the latest recorded share values. The history preview preserves gaps, and Allocation values expands to show the percentage of account equity held in each position and in cash.

Open **All holdings** to search by ticker or company, sort by market value or unrealized gain or loss, and filter to estimated prices. A holding shows its quote date or estimate, weight, return on cost and purchase preview. On **Market**, swipe a row or use its accessibility action to add or remove it from the watchlist. Quote dates and watchlist membership are visible on the market list.

## Today workspace

Today opens on the latest recorded account value and market breadth. It tallies advances and declines only for instruments with valid observations in the same two saved sessions. Pinned quotes share their ranking and date handling with the Home Screen widget. Featured coverage links to the publisher, while the brief offers the full feed and source list. The bundled portfolio artwork is loaded from the asset catalog and works offline.

## Watchlist widget and Market Brief

Add **Ziidi Watchlist** in the system widget gallery. Small highlights the largest absolute recorded move. Medium shows up to three instruments. Large shows up to six, with dates, percentage moves and recent price traces. Traces leave gaps where observations are missing. The widget opens Market → Watchlist, and it updates from saved quotes when Ziidi Assist refreshes or pins change. Quote dates remain visible because the widget is a saved snapshot. Test the App Group in a signed Debug or Connected build and verify all three sizes after pinning, unpinning, and disabling sharing.

**Market brief** merges [Business Daily Africa](https://www.businessdailyafrica.com/bd/markets) and [The Standard Business RSS feed](https://www.standardmedia.co.ke/rssfeeds). Filter by publisher or by mentions of pinned companies. Stories use publisher-supplied HTTPS thumbnails when available. The brief also links to The EastAfrican, Citizen Digital, Central Bank of Kenya releases, and NSE company announcements and corporate actions. The remotely loaded banner is [The modern skyline of Nairobi by Nbi101](https://commons.wikimedia.org/wiki/File:The_modern_skyline_of_Nairobi.jpg), licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The app crops it in the card and uses the bundled portfolio image when it cannot load.

## Connected feature map

| Backend capability | iPhone entry point |
| --- | --- |
| Passkey sign-in, sign-out, portfolio data and provider refresh | Account and data |
| Historical performance, journal entries and corrections | Records → Portfolio performance or Historical journal |
| M-Pesa preview, import, reconciliation and deletion | Records |
| Account AI and on-device assistance | Records → AI Assistance |
| All published v1 research tools and their inputs | Market → Research lab |
| Rules, alert history, broker import and report revisions, ledger reconciliation, APNs and Live Activities | Market → Alerts and broker orders |
| Registration, email recovery and account-access management | Existing web dashboard |
| Health, scheduled market capture and notification delivery | Service operations |

For end-to-end verification, use a connected test account. Run Breadth, Movers and a trade-planning calculation, then add an opening statement, run a performance report and inspect a broker order’s report history.

Today, Portfolio and Market Brief share an adaptive palette, card surfaces and photo framing. Today uses serif section titles and story headlines alongside monospaced quote figures.

Today’s portfolio hero uses original AI-generated Nairobi blue-hour artwork bundled in the asset catalog. Market Brief uses the credited Wikimedia photograph. Watchlist tiles use the widget’s gap-aware price traces.

Today uses a Ziidi masthead, a blue-hour portfolio hero and a dark market breadth panel with counts in mint, white and coral. Counts and quote dates remain visible in light and dark mode.
