# Architecture

ZiidiAssistApp starts DashboardHome and registers MonitorDelegate. DashboardHome owns AccountConnection and hosts Today, Portfolio, Market and Records in separate SwiftUI navigation stacks. PortfolioNavigation routes App Intents and watchlist deep links into these destinations.

AccountConnection is main-actor isolated. Personal portfolios use PersonalLedger on device. Bundled samples and imported JSON enter through Dashboard.load. Connected accounts use a browser authentication flow and an ephemeral URLSession. Reload fetches portfolio and price JSON concurrently, decodes off the main actor and checks account generation before publishing. DashboardAdapter.js maps shared JavaScript calculations into the Dashboard model consumed by SwiftUI.

QuoteWidget is a separate target. WidgetWatchlist writes a saved snapshot to the App Group. WidgetKit schedules rendering independently of the foreground app. Signing and a working shared container are required to verify data exchange.

worker.mjs provides the hosted Cloudflare entry point. server.js provides a Node entry point. Shared scripts implement historical accounting, research, mobile authentication, M-Pesa reconciliation and order monitoring. migrations/ holds database migrations. See API_CONTRACTS.md for client boundaries.

The working tree also contains in-progress Swift service and security files. Inclusion in the folder does not establish target membership or use by the running application.

## On-device portfolio assistance

Dashboard.load retains the adapter’s normalized JSON in memory. Each submitted question creates a new PortfolioEvidence actor and Foundation Models session. The actor takes a snapshot of the selected portfolio, pinned tickers, local ledger and cached publisher headlines. It filters and pages named sections. Tool output uses an allowlist of fields. M-Pesa descriptions, receipt identifiers and device tokens are excluded. No transcript or evidence index is written to disk.

Connected sessions can read historical journal and monitor records and request an exact-period performance report. The account-generation check prevents a previous assistant session from fetching records for a newly selected account. Cached connected responses expire with the question. The separate Dashboard AI option still uses the existing hosted assistant.

AtlasDesign provides the native editorial tokens and research artwork. CompanyDossier consumes the existing normalized instrument model and opens the shared AssistantScreen with an editable question. Portfolio and Today use the same assistant route. This presentation milestone adds no network interfaces.

Project Alpha shares one saved-quote validator, screener and anomaly engine through market-history.js. DashboardAdapter produces the local native report, while the existing authorized Worker/Node research route runs the same engine. A source capability registry accompanies the report. Ledger and order previews reuse scripts/money.js for bounded minor-unit rounding.

The native entry screen stores its first-run goal in device-local `@AppStorage`; choosing the sample constructs the existing bundled model and optionally routes to Market. Email invitations reuse the authenticated account API. Market Pulse is a user-initiated `ShareLink` assembled from saved market coverage and provenance only; it does not read holdings, use analytics or send data in the background.

The Document Desk uses `DocumentDeskStore` with a bundled, explicitly labelled sample fixture. For connected accounts it uses `AccountConnection.request` for allowlisted `GET` paths only. Backend data is sorted into lists and facts, compared with the same matching-period, unit, currency and denominator rules as the Node module, and shown with source and status. The native screen adds search, status/type/source filters, a source registry screen, sorted document rows, a dated fact table, read-only CSV export of facts, compare views and Today headline summaries. Records links to the full Document Desk, and the store never sends private portfolio data to hosted AI in this milestone.

## Issuer intelligence and native account restoration

A daily Worker cron fetches six fixed investor relations pages and the Capital Markets Authority soundness report index. A streaming HTML parser records bounded, same-site disclosure links, groups them by type, preserves first-index timestamps, and counts new links. Source failures retain the last successful observations. The Worker saves a separate edition in D1 and computes aggregate market breadth from the shared quote archive. Today, Market and Company read this edition without sending account information. The synthetic Document Desk remains independently labeled.

The native app restores the server-issued session cookie from device-only Keychain storage into its ephemeral URL session. Logout and server rejection clear the stored credential. A fresh mobile exchange receives a 30-day session. Browser sessions retain their existing lifetime. Returning visitors can reuse a valid browser session or explicitly choose a different account.

Foundation Models tool arguments use explicit Foundation Models schemas. The tool names, section arguments, pagination and account checks remain in the same evidence tools.

Central Intelligence has Market, Disclosures and Sources views backed by a single public edition. The iPhone caches the last valid public edition and falls back to its dated portfolio quotes for market breadth. MetalKit draws three mesh scenes on demand with a shared pipeline and buffers. The research controls and evidence remain native SwiftUI views. On-device questions receive a bounded copy of indexed issuer metadata through the evidence lookup.

Central Intelligence is now a standalone Worker and D1 deployment under central-intelligence. It collects issuer disclosures, company imagery and publisher RSS independently of the authenticated dashboard. The iPhone uses the research hostname for editions, logo metadata and news. Private account access and local accounting remain separate. The public AI job accepts scheduled evidence only and can reserve one model attempt per UTC day.

## Company logo directory

A roster and an attributed artwork manifest are versioned with Central Intelligence. The standalone Worker serves normalized PNG bytes from its dedicated D1 database. The public catalog is independent of research indexing. The Worker attaches it to editions at read time, so the existing iPhone cache can carry logo metadata without rebuilding an edition.

## Company event research

Ticker recognition uses the company roster, issuer aliases and explicit cashtags. News ingestion, search, company dossiers and the event index reuse this matching. The event endpoint derives recent groups from the stored edition, including original feed articles for attribution and issuer index signals for disclosures. It introduces no external provider or additional database table.

## Native research connection

Today primes the shared public research edition alongside news. Market and company pages reuse that edition for logos, breadth and disclosures. Central Intelligence uses the public API directly for scoped events, evidence search, service status and the market screener. The request client uses an ephemeral session with cookies disabled. Concurrent edition refreshes share an in-flight request and the last valid edition remains cached on the device.

## Scheduled research desk

The public Worker runs hourly issuer and quote collection with publisher-only editions at the other quarter hours. A D1 lease coordinates operator and scheduled runs. A single batch writes the latest edition and its daily historical summary. Catalyst memory stays with the edition as bounded source-linked records. Public inbox entries carry stable event identifiers. The private account Worker uses its existing alert schedule and APNs transport to fan out public events to opted-in devices. The private database tracks subscriptions and dispatch history.

The research service is backend-only. The app requests a versioned feed from normal Today, Market and company views. The public request contains a market context and optional NSE symbols. Portfolio-based ordering is performed locally. Market source adapters retain their last successful index. Model synthesis is separate from the deterministic collector.

The iPhone market assistant calls the public answer endpoint through an ephemeral HTTPS session with no cookies or redirects. It sends the typed question and optional public ticker. Local account reporting remains deterministic. Model inference is a Worker responsibility and has separate per-day limits for background synthesis and interactive answers.

## Contextual evidence and private insights

The public question route searches the whole saved research edition instead of the curated screen feed. It can draw on issuer filings, newly indexed activity, regulator links, catalyst evidence, publisher excerpts, dated public observations and up to 14 archived editions for timeline questions, with sector-group expansion, domain synonyms and multi-company comparison summaries. Portfolio insights are computed from the active dashboard in the client. The free-only path makes no model calls. Central Intelligence monitors five RSS/Atom publisher feeds and seven official NSE/CBK/CMA/KNBS/Treasury pages, and exposes `/v1/macro`, `/v1/compare`, `/v1/topics`, `/v1/analysis` and `/v1/analysis/{ticker}` alongside existing endpoints. `analysis.mjs` synthesizes company documents, investor briefings, macro/regulatory context, news trends, catalysts and price action into coherent stock and market briefs, pre-computed on every edition (`edition.analysis`) and fed to the 3-model team pipeline in `team.mjs` (`GPT-OSS 20B`, `Llama 4 Scout`, `Gemma 4 26B`) as well as the dynamic iOS intelligence panels in `CentralResearchPanels.swift`.

## Visual market research lab

The public Worker builds a visual research edition from dated quotes, issuer records, official releases and news. Full runs also read the CBK rates table. The iPhone caches the last decoded public Lab edition.

## Mobile research delivery and layout

The native app requests a compact shared edition for company screens. Research Lab and company analysis use separate public routes. Hourly indicator collection attempts the CBK rates table and can recover using the second dated table on the official monetary-policy page.

## Vector search and Research Lab shell

`scripts/vector-adapter.js` defines the vendor-neutral `VectorAdapter` boundary (`indexDocument`, `searchDocuments`, `deleteDocument`, additive private deletion). A free local deterministic embedding + in-memory adapter needs no credentials; `PgVectorAdapter` accepts any PostgreSQL `query` client for pgvector on Supabase/Neon and `QdrantVectorAdapter` targets self-hosted Qdrant. Provider selection is server-only. No Cloudflare R2, Vectorize, paid Workers AI, paid vector service, or Cloudflare billing is introduced. Native consumers see one `SearchResult` schema and no provider-specific changes.

`scripts/document-indexer.js` implements public fetch → extract → chunk → embed → index → metadata-link. Only public NSE announcements, NSE financial results, CBK bulletins and macro context are accepted. Conditional GET, SHA-256 deduplication, page/section anchors, structurally available tables/links, scan/OCR-unavailable flags, and ingestion-run records are explicit. Private uploads are rejected by this public pipeline; the separate conservative private flow requires consent, client-side encryption, local precomputed vectors, account scope and explicit authorization. `documentId` links back to `investor_documents` / `document_facts`. `migrations/pgvector/0001_vector_search.sql` is additive Postgres schema; Cloudflare D1 remains untouched.

`scripts/research-shell.js` adds read-only `GET /api/v1/research-edition`, `GET /api/v1/research/library`, `GET /api/v1/search/documents`, and routes the existing `/api/v1/research/{tool}` Alpha engine without replacing it. Search scope is public + exact authenticated account; production callers derive user scope from session, never trust query `userId`. Public vectors have `user_id IS NULL`. No private data enters public research editions or shared caches. Native `ResearchLabShell`, `ResearchEditionCard`, `FeaturedCarousel`, `ResearchLibraryGrid` are additive; `ResearchLab.swift` remains and is one library node; `DocumentDeskStore` output is consumed read-only.

Private-document writes are unavailable in production until both encrypted-object storage and durable account metadata storage are configured. The Cloudflare Worker no longer defaults to process memory for these requests; the Node deployment returns 503 because its current document metadata store is process-local. Memory storage remains available to local development and tests only.

The Node release workflow tests Node 22 and 24, builds the web distribution, runs the repository suite, and checks responsive Chromium/WebKit flows. It also fails on moderate-or-higher npm advisories. The lockfile keeps Wrangler on its current major and pins the vulnerable transitive WebSocket dependency to its patched 8.23.1 release.

## Agent 5 interface curation & verification scaffolding (2026-11-27; additive)

No architecture change and no feature domain. `docs/INTERFACES.md` is the shared contract; Agent 5 appended a verified "Agent 5 verification" section mapping Agent 1–4 areas to actual code and flagging prose-vs-code mismatches (e.g. `DocumentStorage` real in `ios/ZiidiAssist/DocumentStorage.swift` with conformer `FileManagerDocumentStorage`, not `ServerDocumentStorage`/`DocumentStorageFactory`; `scripts/document-storage.mjs` not wired to routes; `migrations/0006_private_documents.sql` not committed; `scripts/vector-adapter.js` + `scripts/research-shell.js` + `migrations/pgvector` untracked/unwired; no `AIAdapter`/`BriefingResult`/prompt-versioning; `env.AI` called directly with AI gated off).

Private documents: client-side encryption + explicit user consent + account-scoped access; no paid infrastructure (no R2/Vectorize/paid Workers AI; `CENTRAL_AI_ENABLED="0"`; `workers_ai_free_plan` not enabled); provider-swap without rewriting logic. Financial values masked in UI + VoiceOver under privacy mode (`financialPrivacyMasked`); `documentId==evidenceId`.

Additive scaffolding only: `test/fixtures/*`, `test/mocks/*`, `test/integration-smoke.test.js`, `scripts/verify-interfaces.sh`, `scripts/run-integration-smoke.sh`, `scripts/verify-fixtures.mjs`. Nothing overwritten; concurrent work preserved. Verification details in `docs/TEST_REPORT.md` + `docs/INTERFACES.md`.
