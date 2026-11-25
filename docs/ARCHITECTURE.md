# Architecture

ZiidiAssistApp starts DashboardHome and registers MonitorDelegate. DashboardHome owns AccountConnection and hosts Today, Portfolio, Market and Records in separate SwiftUI navigation stacks. PortfolioNavigation routes App Intents and watchlist deep links into these destinations.

AccountConnection is main-actor isolated. Personal portfolios use PersonalLedger on device. Bundled samples and imported JSON enter through Dashboard.load. Connected accounts use a browser authentication flow and an ephemeral URLSession. Reload fetches portfolio and price JSON concurrently, decodes off the main actor and checks account generation before publishing. DashboardAdapter.js maps shared JavaScript calculations into the Dashboard model consumed by SwiftUI.

QuoteWidget is a separate target. WidgetWatchlist writes a saved snapshot to the App Group. WidgetKit schedules rendering independently of the foreground app. Signing and a working shared container are required to verify data exchange.

worker.mjs provides the hosted Cloudflare entry point. server.js provides a Node entry point. Shared scripts implement historical accounting, research, mobile authentication, M-Pesa reconciliation and order monitoring. migrations/ holds database migrations. See API_CONTRACTS.md for client boundaries.

The working tree also contains in-progress Swift service and security files. Inclusion in the folder does not establish target membership or use by the running application.
