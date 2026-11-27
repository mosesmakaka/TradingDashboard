# Implementation status

## Resume here

Read AGENTS.md and docs/{ARCHITECTURE,PRODUCT_VISION,DESIGN_SYSTEM,IMPLEMENTATION_STATUS,API_CONTRACTS,FINANCIAL_METHODOLOGY,TEST_REPORT,DEVICE_DEPLOYMENT,DECISIONS}.md. Inspect git status, staged changes and unstaged changes before editing. Match each claim to a source entry point and acceptance result.

| Area | Latest evidence | Next verification or implementation |
| --- | --- | --- |
| Native home and art | Commits 80b1484 and 3c6e05d add the skyline, masthead and breadth panel. App installed and running on iPhone 15 Pro. | Review populated, empty and large-text layouts. |
| Document Desk | `DocumentDesk.swift` adds list search, sort/status/type/source filters, source screen, dated fact table, CSV export, comparison view, Today headlines and Records/Today entry points; migrations/0004 and tests are in the tree. Node v24.22.3: 114 tests passed, 0 failed. Xcode 26.5 Debug iOS build passed. | Rerun on device, verify dates/citations/privacy masking and compare the sample-versus-connected sample. |
| Living portfolio card and privacy | Working-tree TodayWorkspace calls LivingPortfolioCard. Root exposes privacy control. | Verify missing observations, accessible values, account switching and scrubbing. Review staged and unstaged diffs before checkpointing this separate work. |
| Market and news | MarketRecords, MarketNews and ResearchLab provide native entry points. | Verify publisher fetches, attribution and offline behavior. |
| Watchlist | QuoteWidget builds and embeds. Source declares small, medium and large Home Screen families. | Reproduce reported widget failure on Home Screen and verify saved pins and sharing on/off. |
| Connected records and research | Swift request paths exist for historical journal, performance, M-Pesa, insights, research and monitoring. | Exercise success, expired session and error paths against a dedicated account. |
| Native services and security | Untracked Services and Security directories present at audit. | Verify target membership, callers, privacy and tests before assigning feature credit. |
| Distribution | Signed Debug startup verified. | Verify distribution entitlements, archive, account management, privacy disclosures and release review. |

## Pending mission scope

Track selectable native themes, saved dashboard workspaces, custom visual asset library, weighted heatmaps, company profiles, Portfolio Galaxy, health rings, Dividend Garden, global observatory, calendar, journal, Investor Wrapped and sourced contextual AI as separate milestones. Each needs verified data availability, navigation, accessibility and a reproducible test. Lock Screen widgets, native UI test coverage and Instruments measurements also remain open. No production infrastructure changes were made for this checkpoint.

The Document Desk slice is dynamic from a seed-backed D1 desk but still uses the sample fixture by default. No R2, Vectorize, hosted document AI or paid NSE production licensing is enabled.

Next session should inspect the installed watchlist workflow first. Capture its failing state and compare the signed app and extension entitlements with the shared suite before changing widget layout or timeline code.

## On-device evidence milestone

Records → AI Assistance now has local lookup for holdings, trades, instruments, price and holdings history, saved pins, attribution, FX, projected dividends, statement reconciliation status, open items, personal activity and cached news. The adapter also exposes available historical dividend records, market index and 52-week references, saved order-book depth, pending orders, unreconciled transactions, account snapshots and portfolio assumptions. Connected accounts also expose journal entries, broker orders, alert rules/events and dated performance reports. Test results are in TEST_REPORT.md. Pending acceptance includes generated answer quality on the iPhone, connected-account tool calls with reviewer credentials and large-account latency.

## Renaissance milestone

Nairobi Atlas now covers the welcome hierarchy, Today edition, company profile, account allocation, Records research entry and AI Assistance. Today, Company and Portfolio prefill editable questions for the same assistant. The company preview exposes dated observations and handles missing prices. The home breadth panel limits observations to its valuation date.

Review the [concepts and selection rationale](renaissance/DESIGN_REVIEW.md). Continue with authenticated, offline and expired-session journeys, the trading journal, notifications, full appearance and accessibility matrices, and physical Instruments measurements before claiming the brief’s 90-point gate.

The signed Renaissance milestone was installed and launched on an iPhone 15 Pro. Use the sample portfolio for screenshot review so the work can be shared without disclosing account values. The first targets are Today in light and dark appearance, a company’s price observation list and the assistant’s prefilled question.

## Project Alpha

See [Project Alpha](PROJECT_ALPHA.md) for the 20-capability audit, dependencies and next implementation slices. Opportunity Radar and the constrained screener are integrated in Market. The existing ledger and pre-trade calculator use precise decimal rounding for the affected calculations. Company detail passes the ticker into existing connected research. Continuous monitoring, validated fundamentals and full lifecycle coverage remain open.

## Client growth

Five native acquisition features are in the working tree: editorial first-run design, on-device goal-based personalization, sample-first company discovery, authenticated email account invitations, and privacy-safe sharing of dated market coverage. See [Client growth](CLIENT_GROWTH.md) for evidence, boundaries and measurement gates. Build and device checks are pending for this milestone; no client lift is claimed.

## Issuer intelligence and feedback milestone

Today, Portfolio, Market and Records wire refresh at their scrollable screens. Today has a manual refresh action and three saved layouts. The welcome uses the Nairobi photo, Today shows more available publisher images, and the portfolio hero has press depth. Four issuers have bundled logos. Mobile auth adds Keychain restoration and a longer server-side mobile session. The issuer and regulator index and market study are implemented in the Worker.

Production activation requires Cloudflare access and a successful scheduled run. Safaricom returned HTTP 403 during an issuer probe and Equity returned a challenge page. Both sources may display unavailable until an accessible official endpoint is confirmed. The first release indexes disclosures and computes market indicators. Verified PDF financial extraction, company metric comparisons, broader issuer logo coverage and phone acceptance remain open.

The feedback build was installed and launched on the iPhone 15 Pro from committed source at 7b1f336. See DEVICE_DEPLOYMENT.md for the signing path and TEST_REPORT.md for verification. The next phone acceptance pass covers refresh, remembered sign-in and the company research panels.

## Metal research and issuer intelligence

Today and Market open Central Intelligence. Company profiles open the disclosure view scoped to their symbol. Three interactive Metal scenes accompany the market study, disclosure activity and source coverage. The native app can show a cached edition and a local market study, including explicitly labeled samples. The on-device assistant can look up indexed disclosure links. Source activity and coverage changes are ready for Worker deployment. Live ingestion and physical gesture acceptance remain open.

## Standalone Central Intelligence

The separate Worker is live and has a scheduled collector, dedicated database, independent research origin, company dossiers, bounded search, media links and a sourced briefing. The first live index reached five of seven issuer and regulator sources and both publisher feeds. AI inference is disabled pending confirmation of the free allowance. Public market screening needs an authorized quote provider. The iPhone client compiles with the new public research origin. Physical acceptance remains open.

## NSE company artwork

The logo catalog covers 65 company counters from the CMA September 2026 table and Quick Mart's November listing announcement. Public endpoints expose the catalog and its PNG assets. iOS consumes the catalog through the existing research edition. Follow the artwork update procedure in [Central Intelligence](../central-intelligence/README.md) for future listings and rebrands.

The 65 PNGs are stored in the dedicated Cloudflare D1 database. The production Worker serving the new logo routes was deployed on 2026-11-26. All 65 live PNG responses matched the source-controlled assets.

## Company event research

The API recognizes issuer names across the full roster and derives sourced event groups for deals, corporate actions and results. Clients can ask for one issuer, one event type or a bounded list across the roster. The event endpoint is live. The 2026-11-26 production edition returned three groups, and the filtered KCB request returned a matching group.

## Native Central Intelligence connection

Today loads the public edition on entry. Central Intelligence exposes company events with source evidence, search, publisher status and the public quote screener. Company pages open ticker-scoped research. The live Swift contract check decoded events, search, publisher status and logo metadata. The public screener is wired and currently reports that comparable quotes are unavailable.

The signed native research build was installed and launched on the physical iPhone 15 Pro on 2026-11-26. The app fetched and cached the production Central Intelligence edition with all 65 available company logos.

## Scheduled research desk

The Worker and client implement the market pulse, watchlist scope, source freshness, daily archive and alert inbox. Catalyst tracking preserves original links and provides conditional scenarios with follow-up checks. The APNs bridge and client opt-in are implemented. The production account Worker has no APNs keys configured. Public quote credentials remain unconfigured. Account billing access did not establish the AI allowance, so the production model flag remains disabled.

The public Worker release and its quarter-hour publisher and hourly full schedules are active. The first operator-triggered production run populated the desk and archive. The signed iPhone build launched and cached that edition. Account Worker release and end-to-end Apple push acceptance remain pending APNs configuration. A licensed public quote feed is required for comparable-price analysis. Confirm the Cloudflare AI allowance before enabling the daily model run.

## Backend-only research feed

The app surfaces relevant research in Today, Market and issuer views. The dedicated research screen and decorative 3D scenes were removed. The service exposes a source directory and collects supported NSE, CBK and KNBS links. Coverage remains bounded to the configured sources and public quotes remain unconfigured. Three model roles are wired. Their production flag remains off pending verification of the included Workers AI allowance. The account push bridge remains undeployed pending APNs configuration.

## Server-only market assistant

The native assistant now uses the research Worker for market questions. It contains no Foundation Models integration. Today and company pages seed public research questions. Portfolio analysis continues through the existing account screens. The user specified free services only. The server uses sourced answers in production because the connector cannot confirm a hard free AI allowance.

The embedded feed and server answer routes are live. A scheduled production news collection was observed at 07:30 UTC on 2026-11-26. A full collection indexed three NSE announcement links, four CBK links and two KNBS links. The latest native build launched on the iPhone 15 Pro.

## Contextual investigations and account insights

Today, Portfolio and Records surface account insights from the active dashboard. Market and company cards offer one-off evidence investigations. The public answer service searches the current retained corpus and dated archives. It distinguishes primary, publisher and archive evidence. No paid inference was enabled.

## Team intelligence, internal sense-making and dynamic iOS analysis UI

Central Intelligence pre-computes `edition.analysis` during `refreshEdition` and delegates daily brief synthesis (`team.mjs`) across GPT-OSS 20B (transmission), Llama 4 Scout (risk/counterpoint), and Gemma 4 26B (verification + Stage 2 team thesis synthesis), with `answerWithTeam` pairing GPT-OSS 20B and Llama 4 Scout for interactive Q&A when `CENTRAL_AI_ENABLED` is enabled. With `CENTRAL_AI_ENABLED` kept at `"0"` under the free-only constraint, the deterministic team fallback populates the same structured `thesis`, `transmission`, `counterpoint`, and `nextCheck` fields and `buildFeed` surfaces `thesis` cards. On iOS, `CentralResearchAPI.swift` and `CentralResearchPanels.swift` decode `/v1/analysis` and `/v1/analysis/{ticker}` to render dynamic sector pulse filters, corroboration badges, extracted fact chips, active stock summaries, and `TraderAnalysisSheet`.

Central Intelligence now parses both RSS and Atom feeds across five Kenyan/East African publishers (Business Daily, The Standard, Nation Africa, Capital FM Business, The EastAfrican) and seven official market/regulator pages (NSE announcements and notices, CBK monetary policy and treasury securities, CMA statistical bulletins, KNBS, National Treasury). Issuer aliases and `classify()` cover broader NSE counters plus `regulatory` and `macro` categories. `analysis.mjs` and `/v1/analysis` + `/v1/analysis/{ticker}` synthesize company documents, investor briefings, macro/sector context, news trends, catalysts and price/anomaly observations into coherent trader briefs (also surfaced on `/v1/companies/{ticker}` and analytical `answerQuestion` queries). `answerQuestion` adds sector-group scoping, domain synonyms, newly indexed `activity` evidence and multi-company comparison summaries. New read-only endpoints `/v1/macro`, `/v1/compare`, `/v1/topics`, `/v1/analysis` and `/v1/analysis/{ticker}` are in the Worker alongside expanded `/v1/search` and `/v1/status` coverage. Local Node unit/API tests passed; production Worker deployment and live upstream feed reachability checks remain pending.

## Visual market research lab

Implemented the visual Research Lab, public entry points, broader evidence retrieval, verified sector mappings, CBK indicator collection and missed-run recovery.

## Mobile research delivery and layout

Shipped the compact mobile edition and source-backed follow-ups. Added fallback CBK collection, grouped market research and trade tools, repaired SwiftUI section declarations and simplified the rates renderer.

## Physical release verification on 27 November 2026

Release 67f135a is installed and running on the iPhone 15 Pro. The latest checked production edition contained 94 research records. Source availability for dated CBK readings and a configured public equity quote provider remain open.
