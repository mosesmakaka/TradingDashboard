# Implementation status

## Resume here

Read AGENTS.md and docs/{ARCHITECTURE,PRODUCT_VISION,DESIGN_SYSTEM,IMPLEMENTATION_STATUS,API_CONTRACTS,FINANCIAL_METHODOLOGY,TEST_REPORT,DEVICE_DEPLOYMENT,DECISIONS}.md. Inspect git status, staged changes and unstaged changes before editing. Match each claim to a source entry point and acceptance result.

| Area | Latest evidence | Next verification or implementation |
| --- | --- | --- |
| Native home and art | Commits 80b1484 and 3c6e05d add the skyline, masthead and breadth panel. App installed and running on iPhone 15 Pro. | Review populated, empty and large-text layouts. |
| Document Desk | `DocumentDesk.swift` adds list search, sort/status/type/source filters, source screen, dated fact table, CSV export, comparison view, Today headlines and Records/Today entry points; migrations/0004 and tests are in the tree. Node v24.22.3: 114 tests passed, 0 failed. Xcode 26.5 Debug iOS build passed. P02 source review corrected the cross-currency comparison error path (F-21); this correction has not been tested or exercised through the API. | Focused mismatch regression and Node/Worker route verification remain unperformed; rerun on device, verify dates/citations/privacy masking and compare the sample-versus-connected sample. |
| Living portfolio card and privacy | Working-tree TodayWorkspace calls LivingPortfolioCard. Root exposes privacy control. | Verify missing observations, accessible values, account switching and scrubbing. Review staged and unstaged diffs before checkpointing this separate work. |
| Market and news | MarketRecords, MarketNews and ResearchLab provide native entry points. Today and related-coverage views retain NewsDesk's unavailable-publisher state and label possibly saved headlines; both provide empty-state/retry feedback. Today requests public research on entry and, while its scene remains active, checks every minute with a 15-minute automatic-request throttle; a completed refresh re-keys Today inline research and an open Trader Analysis sheet. This refresh is Today-scoped: Market rows, company dossiers, issuer panels, related coverage and Research Lab load on entry and/or explicit refresh; no app-wide refresh coordinator is evidenced. NewsDesk may reuse its in-memory edition for up to 15 minutes, and the Worker HTTP cache may still serve older content. NewsDesk coalesces concurrent fetches. Inline company research now decodes and displays the dated paired market observation and provenance; market analysis surfaces degraded quote collection status and falls back to the feed status when parallel analysis fails. | Source changes are unbuilt and untested. Verify publisher fetches, attribution, refresh failure, offline cache age, lifecycle behavior and assistive-technology announcement. Define a shared freshness/request-budget design before expanding automatic refresh beyond Today. |
| Watchlist | QuoteWidget builds and embeds. Source declares small, medium and large Home Screen families. | Reproduce reported widget failure on Home Screen and verify saved pins and sharing on/off. |
| Connected records and research | Swift request paths exist for historical journal, performance, M-Pesa, insights, research and monitoring. | Exercise success, expired session and error paths against a dedicated account. |
| Native account transport | F-05 code remediation removes the mirror retry from signed-in data and quote requests. | Verify session retention across a temporary primary failure and sign-in after genuine expiry on device. |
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

**2026-12-07 P02 local correction:** Market research now returns explicit range/partial-coverage statuses for non-representable derived returns, scales finite returns before Pearson covariance, uses an overflow-safe midpoint for Opportunity Radar's even-sample median, and exposes a per-row reason when a standardized anomaly score is unavailable. The iPhone routes research and anomaly status values through explanatory labels in source. The focused alpha/research suites pass 26/26 and the combined alpha/research/market-data suites pass 35/35 on synthetic data. The changed Swift file passes syntax parsing; the current Xcode build stopped at asset catalog compilation before emitting the Research Lab object, so type-checking and device acceptance remain unverified. The reviewed P01/P02 checkpoint including these changes was committed and pushed to `codex/td-p02-lifecycle` as `bc2df4787a2ea79e3544bc38e7621a3f49704130`; these changes are not deployed to production. Market signals remain descriptive research, not validated predictions.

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

## Agent 6 coordination checkpoint (2026-11-27; additive)

Agent 6 recorded coordination in `docs/COORDINATION.md`, `docs/PROGRESS-REPORTS/AGENT6-INTEGRATION-CHECKPOINTS.md`, `docs/PROGRESS-REPORTS/AGENT6-FINAL-HANDOFF.md`, and `/Users/moses/.opencode/plan`. No feature code was written; no existing contributor work was overwritten.

**Checkpoint results:** (1) interfaces frozen **FAIL**; (2) individual features **FAIL**; (3) Agent 5 integrated smoke **FAIL / NOT FULLY RUN**; (4) Xcode 26.5 Debug iOS source build **PASS** + baseline Node **156 passed / 0 failed** on Node v26.13.1, but not milestone signoff; current `scripts/verify-interfaces.sh` **FAIL** with **191/194 passed / 3 failed** + standalone mock smoke **4/4**; (5) documentation current **FAIL**. **No milestone is complete.**

**Blockers:** `docs/INTERFACES.md` draft not frozen + signoffs missing + Agent 9/Agent 5 conflict; `migrations/0005_private_documents.sql` missing; migration 0005 conflicts with existing `migrations/0005_research_alerts.sql`; draft `migrations/0006_private_documents.sql` present but untracked + unapplied + schema/cross-account/plaintext conflicts; `migrations/pgvector` not private schema; partial `DocumentStorage`, `createAIAdapter`, `VectorAdapter`, `PROMPT_REGISTRY`, `SearchResult`-like output, `briefing-result`, mock smoke; exact `AIAdapter`, `BriefingResult`, `SearchResult`, `DocumentStorageFactory`, `ServerDocumentStorage`, `recordUpload`, signed contracts missing; consent UI source exists; actual encrypted upload/account-scope/no-overwrite/VoiceOver evidence missing; incompatible AES-256-GCM formats; provider-specific/no-paid-AI conflicts; `CENTRAL_AI_ENABLED` + `[ai]` + `workers_ai_free_plan` insufficient; `/api/insights` private inference redesign; `financialPrivacyMasked` VoiceOver value suppression unverified; privacy PASS and zero-billing PASS not recorded; current Node failures in concurrent snapshot; `document-storage` module wiring + `document-encryption.js` crypto conflicts; `research-shell` not wired.

**Hard constraints:** zero Cloudflare billing; no R2, Vectorize, or paid Workers AI; no provider preference or provider SDK/hardcoded provider; private uploads only with explicit per-upload consent, client-side encryption, account scope, and no plaintext leakage; no private inference without explicit authorization; no trade advice/predictions/urgency/celebrations; no overwriting. No paid infrastructure, production deployment, production scraping, APNs, or private hosting is approved by Agent 6.

**Exact verification performed on 2026-11-27:** read `AGENTS.md` + ten listed project records; checked branch `ios/portfolio-replay`, staged diff (empty baseline), unstaged diff, untracked files; inspected required contracts, migrations, privacy modifier, provider configuration, `/api/insights`, keychain/security files, new Agent 1–5 outputs, and coordination artifacts; `node --test` baseline **156/156 passed** Node v26.13.1; `xcodebuild` Xcode 26.5 build 17F42 Debug generic iOS unsigned no-deployment **BUILD SUCCEEDED**, repeated after concurrent additions **BUILD SUCCEEDED**; `bash scripts/verify-interfaces.sh` **FAIL** (**194 total / 191 passed / 3 failed / 0 cancelled / 0 skipped**; 3-fixture + narrow zero-billing check passed; `git diff --check` + cached check passed; exited before own smoke + `plutil`); `bash scripts/run-integration-smoke.sh` **4/4 passed on mocks**; no physical launch, VoiceOver, verified private-upload, cross-account, real-adapter encryption, provider-swap, full integration-smoke, privacy, or account-billing verification performed. Build output outside repository. No signing/account/device/credential data recorded.

**Next executable step:** Agent 5 + Agents 1–4 create signed additive contract proposals under current hard constraints; resolve migration/provider/private-data/privacy conflicts; freeze `docs/INTERFACES.md`; then Agent 1 storage; Agent 2 upload/consent; Agent 3 AI; Agent 4 vector/shell; Agent 5 smoke + Xcode + Node + docs; no milestone without Agent 5 smoke; ask user before any approval-gated action.

## Agent 5 interface curation & verification scaffolding (2026-11-27; additive)

Agent 5 built no feature domain and modified no Agent 1–4 core file; everything here is additive and nothing was overwritten; concurrent untracked work on `ios/portfolio-replay` was preserved.

- Consolidated/curated `docs/INTERFACES.md` with an appended **"Agent 5 verification"** section: mapping of the four agent areas to actual committed code, published-vs-not status, consistency findings routed to owners, canonical identity rule `documentId == evidenceId`, status-vocabulary conflict, zero-billing + no-provider-preference + privacy invariants, cross-agent dependency matrix (daily re-stamp), and exact verification performed. No new protocols invented; where a name in prose has no code symbol it is flagged, not fabricated.
- Shared fixtures (synthetic; no private data; validated): `test/fixtures/document-metadata.json`, `test/fixtures/evidence-bundle.json`, `test/fixtures/briefing-result.json`.
- Shared mocks (test-only; no provider SDKs/keys/network; account-scoped; consent+encryption enforced; not production): `test/mocks/mock-storage.js`, `test/mocks/mock-ai.js`, `test/mocks/mock-vector.js`.
- Verification scaffolding: `scripts/verify-interfaces.sh`, `scripts/run-integration-smoke.sh`, `scripts/verify-fixtures.mjs`, `test/integration-smoke.test.js`. Integration smoke covers upload → encrypt → store → search → summarize → display with no private-data leakage on sample data; static checks confirm real `financialPrivacyMasked` + VoiceOver masking, Keychain, consent, and zero-billing invariants in committed source. "Mocks pass against real Agent 1–4 implementations" is NOT RUN (partial/concurrent/untracked real implementations).
- Zero-billing check (`scripts/verify-fixtures.mjs`): no `r2_buckets`, no Vectorize binding, `CENTRAL_AI_ENABLED` not `"1"`, `workers_ai_free_plan` not committed enabled, no paid vector/AI provider SDK added. No paid infrastructure enabled by Agent 5.

**Exact verification performed (2026-11-27, Agent 5):** read `AGENTS.md` + ten project records; checked branch `ios/portfolio-replay`, staged + unstaged diffs, untracked files; inspected `DocumentStorage.swift`, `scripts/document-storage.mjs`, `scripts/document-encryption.mjs`, `scripts/vector-adapter.js`, `scripts/document-indexer.js`, `scripts/research-shell.js`, `migrations/0004_investor_documents.sql`, `migrations/pgvector`, `scripts/document-desk.js`, `scripts/research/index.js`, `central-intelligence/team.mjs`, `scripts/portfolio-assistant.mjs`, `worker.mjs`, `server.js`, `wrangler.toml`, `central-intelligence/wrangler.toml`, `ios/ZiidiAssist/DesignSystem.swift`, `ios/ZiidiAssist/Security/KeychainStore.swift`, `ios/ZiidiAssist/DocumentDesk.swift`, `ios/ZiidiAssist/ResearchLab.swift`.
`bash scripts/verify-interfaces.sh`: fixtures OK; smoke 4/4; `git diff --check` (unstaged+staged) clean; `plutil -lint ios/ZiidiAssist.xcodeproj/project.pbxproj` OK; full `npm test` Node v26.13.1 **191 passed / 3 failed (tests 194)** — 3 failures in concurrent untracked `test/intelligence-growth.test.mjs`, not Agent 5 artifacts; baseline before my additions was **156/156** (committed tree + my baseline check), excluding concurrent untracked tests.
NOT RUN by Agent 5 here: Xcode build, physical iPhone, VoiceOver, real private-upload E2E, real Agent 1–4 conformance, provider-swap against live backends, production/zero-billing account scan. Unresolved items + next steps are in `docs/INTERFACES.md` (findings + dependency matrix).

## Resource discovery and information indexing (Agent 7)

Added `docs/RESOURCES.md`, `docs/SEARCH-INDEX.md`, and `docs/snippets/AES256GCM.mjs`. No existing file content was removed or overwritten; additive entries only. No feature code, storage, UI, AI, vector search, provider key, paid service, Cloudflare R2, Cloudflare Vectorize, paid Workers AI, scraping, trade advice, prediction, urgency cue, or celebration. No provider preference. Private documents require explicit consent + client-side encryption + account scope. Existing staged/unstaged/untracked work preserved; nothing staged or committed by Agent 7.

**Master resource index:** external storage/vector/AI/embedding free-tier options without provider preference; NSE/CBK/CMA official sources; API specification index; legal/compliance; scraping/robots; licensing; approval gates; security/encryption-at-rest/key management/TLS/account scoping; code examples; project-internal references; freshness checks. Numeric free-tier limits, current provider model names, provider rate limits, production licensing, and account-level zero Cloudflare billing are explicitly **not independently verified**; no paid tier recommended. Self-hosted options noted.

**Official sources checked reachable 2026-11-27:** NSE `https://www.nse.co.ke/`, `/listed-company-announcements/`, `/corporate-actions/`, `/dataservices/`, `/dataservices/api-specification-documents/`, `/dataservices/delayed-data/`, `/terms-and-conditions/`, `/robots.txt`, NSE Market Data Policies PDF; CBK `https://www.centralbank.go.ke/`, `/monetary-policy/`, `/new-rates/`, `/forex/`, `/securities/`, `/securities/treasury-bills/`, `/securities/treasury-bonds/`, `/regulations-and-licensing/`, `/robots.txt`, `/information-security-policy-statement/`; CMA `https://www.cma.or.ke/`, `/regulatory-framework/`, `/publications/`, `/cma-soundness-report/`, `/robots.txt`, `https://licensees.cma.or.ke/`; KNBS `https://www.knbs.or.ke/`; National Treasury `https://www.treasury.go.ke/`. Not scraping; license not cleared; production approval required. **Not found / not listed as verified:** `https://www.nse.co.ke/news-publications/` returned 404; `https://www.nse.co.ke/listed-companies/announcements/` returned 404; `migrations/0005_private_documents.sql` not present; concurrent `migrations/0006_private_documents.sql` present but not reviewed/executed by Agent 7; `scripts/document-indexer.js` present but not independently verified; `scripts/document-encryption.mjs` not verified working.

**Provider docs checked reachable 2026-11-27:** Supabase storage/pricing, Backblaze B2 storage/pricing, MinIO docs, pgvector, Qdrant, Groq, Together AI, OpenRouter. API base roots `https://api.groq.com/openai/v1`, `https://api.together.xyz/v1`, `https://openrouter.ai/api/v1`, `https://api.backblazeb2.com/` are API templates/roots not standalone public pages; not called without credentials. No numeric quota fabricated. No Cloudflare service recommended; no Cloudflare billing proof.

**Code examples verified 2026-11-27:** `docs/snippets/AES256GCM.mjs` Node encrypt→decrypt roundtrip; `ios/ZiidiAssist/Security/KeychainStore.swift` `swiftc -typecheck`; `ios/ZiidiAssist/DesignSystem.swift` `swiftc -typecheck`; `scripts/document-desk.js#normalizeFixture` smoke; `scripts/vector-adapter.js#LocalVectorAdapter` index/search smoke. **Not verified:** pgvector schema against Postgres; Qdrant live; physical iPhone/VoiceOver; privacy accessibility-value clearing; full app; `scripts/document-encryption.mjs`; feature target membership. `docs/COORDINATION.md` C-010 remains.

**Search index:** `docs/SEARCH-INDEX.md` covers `docs/`, `scripts/`, `migrations/`, `AGENTS.md`, agent-adjacent records; full-text local `rg`/`grep`; no build output/node_modules/credentials/device IDs; `migrations/pgvector/0001_vector_search.sql`; no standalone agent prompt file found; user prompts not repo files.

**Exact verification performed (2026-11-27, Agent 7):** read `AGENTS.md` + ten project records listed in `docs/IMPLEMENTATION_STATUS.md`; `git branch --show-current`, `git rev-parse --show-toplevel`, `git status --porcelain=v1`, `git diff`, `git diff --cached`; inspected `docs/INTERFACES.md`, `docs/COORDINATION.md`, `docs/RESOURCES` target absence, `scripts/document-desk.js`, `scripts/vector-adapter.js`, `scripts/document-encryption.mjs`, `migrations/pgvector/0001_vector_search.sql`, `ios/ZiidiAssist/Security/KeychainStore.swift`, `ios/ZiidiAssist/DesignSystem.swift`, `ios/ZiidiAssist/Connection.swift`, `ios/ZiidiAssist/DocumentDesk.swift`; `find docs scripts migrations -type f`; `grep` for AES-256-GCM/CryptoKit/Keychain/pgvector/financialPrivacyMasked/Agent Prompt; `curl -sS -o /dev/null -w '%{http_code} %{url_effective}\n' -L --max-time 30 <url>` reachability; `swiftc -typecheck ios/ZiidiAssist/Security/KeychainStore.swift`; `swiftc -typecheck ios/ZiidiAssist/DesignSystem.swift`; Node `normalizeFixture` smoke; Node `LocalVectorAdapter` smoke; Node `docs/snippets/AES256GCM.mjs` roundtrip; negative check `scripts/document-encryption.mjs` import/export + WebCrypto algorithm check. **No full Node suite re-run by Agent 7. No Xcode build. No production deploy. No scraping. No provider-account billing check.**

**Unresolved / conflicts:** concurrent untracked work present; `scripts/document-encryption.mjs` not working as ESM and uses non-WebCrypto `AES-256-GCM`; `scripts/document-indexer.js` present but not independently verified; concurrent `migrations/0006_private_documents.sql` mentions Cloudflare D1/Workers KV free tier, not verified and not a Agent 7 recommendation; `docs/INTERFACES.md` says `scripts/vector-adapter.js` `document-indexer.js` output while `scripts/vector-adapter.js` exists; `docs/COORDINATION.md` older conflicts not overwritten; no private upload/consent/account-scope verification; no VoiceOver physical test; no no-billing proof; no NSE/CBK/CMA license clearance; no numeric provider quotas verified; `docs/TEST_REPORT.md` concurrent failure note not re-verified by Agent 7. **Next executable step:** re-run `git diff` + `git diff --cached`, verify `scripts/document-encryption.mjs` exports and WebCrypto name or remove from recommendations, re-check all `docs/RESOURCES.md` URLs, run `node --test`, `swiftc -typecheck` targets, then commit Agent 7 additive docs separately without staging others' changes.

**Concurrency re-stamp (2026-11-27, later same session):** `npm test` re-run -> tests 194, pass 188, fail 6. Agent 5 artifacts still pass; additional concurrent edits to `worker.mjs` now cause 3 committed worker tests to fail, plus the 3 concurrent `test/intelligence-growth.test.mjs` failures. See `docs/TEST_REPORT.md`. Agent 5 did not modify those files. Unresolved + next executable step unchanged.

## Agent 4 vector search and Research Lab shell (2026-11-27; additive)

Implemented vendor-neutral `VectorAdapter`, free local hashing embeddings + in-memory default, pgvector/Supabase/Neon and self-hosted Qdrant adapters, public NSE/CBK/macro ingestion, conditional fetch, extraction/chunking, scan flags, SHA-256 dedup, ingestion runs, exact account scope, read-only research shell + search, native shell/hero/carousel/grid, and additive `ResearchLab`/`DocumentDeskStore` integration. No existing contributor work is overwritten; no Cloudflare billing/R2/Vectorize/paid Workers AI; no provider key; no private public indexing; no advice/prediction/urgency/celebration. See `docs/INTERFACES.md`, `docs/API_CONTRACTS.md`, `docs/ARCHITECTURE.md`, `docs/FINANCIAL_METHODOLOGY.md`, `docs/DECISIONS.md`, `docs/TEST_REPORT.md`. **Physical iPhone/VoiceOver, live Postgres/Qdrant, live NSE/CBK fetch, real semantic provider, production schedule, and production zero-billing account scan are NOT RUN.**

**Next executable step:** resolve unrelated concurrent `test/intelligence-growth.test.mjs` + worker failures; run quiet-tree full `node --test`, `scripts/verify-interfaces.sh`, Xcode 26.5 Debug iOS, then physical Research Lab + Dynamic Type/VoiceOver/privacy checks; review/execute pgvector migration only with database admin + explicit approval; verify production billing remains zero.

## Physical release verification on 27 November 2026

Release 67f135a is installed and running on the iPhone 15 Pro. The latest checked production edition contained 94 research records. Source availability for dated CBK readings and a configured public equity quote provider remain open.

## Main branch integration

Integrated the remaining private-document, research, iOS service and test work into local main. Three intelligence-growth assertions remain open. The prior physical-device verification applies to release 67f135a.

## 2026-12-02 reliability follow-up

Fixed the three recorded intelligence-growth failures: reserved-advice detection now recognizes "urgently" without matching word fragments such as "holdings"; high confidence requires corroboration from multiple evidence items; and the exact half-threshold freshness boundary is `fresh`, not `live`. Private-document production routes now fail closed when durable storage is unavailable; the Node production route is disabled because its metadata store is process-local, and the Worker no longer silently selects memory storage.

**Verification:** Node v26.13.1 `npm test` passed 210/210; `bash scripts/verify-interfaces.sh` passed, including fixtures, full Node suite, integration smoke 4/4, project lint and diff checks; focused storage/server tests passed 26/26. Physical iPhone/VoiceOver acceptance and an Xcode build were not run for this backend-only change. Public quote-provider coverage remains blocked on an authorized, licensed feed; no provider credentials or production changes were made. `npm ci` reported four dependency advisories (one moderate, three high), not investigated in this change.

## 2026-12-02 dependency and release-gate follow-up

Updated the semver-compatible Wrangler dependency graph and pinned transitive `ws` to patched 8.23.1 after `npm audit fix` left advisories through Miniflare's older pinned version. The lockfile now audits cleanly, and `.github/workflows/node.js.yml` fails CI on moderate-or-higher advisories. The existing production fail-closed behavior for private documents is unchanged.

**Verification:** Node v26.13.1 `npm ci` completed; `npm audit --audit-level=moderate` reported 0 vulnerabilities; `bash scripts/verify-interfaces.sh` passed (210/210 Node tests, fixture/zero-billing checks, 4/4 integration smoke, project lint and diff checks); `npm run build` passed; `npm run test:browser` passed 5/5 after installing the missing local Playwright Chromium/WebKit binaries; `npx wrangler deploy --dry-run` packaged successfully with Wrangler 4.170.0. No deployment was performed. An initial browser run failed solely because those local browser binaries were absent. Xcode/device/VoiceOver verification remains blocked because no active Apple developer directory is selected; `xcrun devicectl list devices` could not run. The user has since selected RapidAPI NSE and confirmed its $0 plan and redistribution rights; live access remains unverified until the runtime secret is configured or confirmed. Private uploads remain intentionally disabled. No credentials were read or recorded.

## 2026-12-02 provider and privacy selections

The user selected RapidAPI NSE and confirmed the $0 plan and redistribution rights. The existing `scripts/market-data.js` adapter is already used by the Central Intelligence Worker and has provider-normalization and selection tests; a name-only check found no `RAPIDAPI_NSE_KEY` in the current local process environment. The key must be configured through runtime secrets before live quote refresh can be verified; no credential value was read. The user chose to keep private-document uploads disabled. Xcode/iPhone acceptance remains pending until the developer tools and device are made available.

**2026-12-07 P02 evidence clarification:** The prior sentence records the founder's reported selection and confirmation; it is not independent proof of the provider's current grant. Public Mansa API licensing pages and the RapidAPI listing/marketplace terms reviewed for P02 leave FIOS product classification, active subscription entitlement, and explicit NSE data redistribution authority unresolved. Treat the reported selection as a founder statement pending written provider confirmation; see the [P02 provider review](engineering/investigations/TD-P02/OUTBOUND_INTEGRATIONS.md#market-data-plan-and-licensing-review-public-pages-checked-2026-12-07). No live key, provider account or contract was inspected.

## 2026-12-02 TD-P01 engineering foundation

Added a concise root instruction file and a versioned engineering constitution. Existing product, architecture, design, API, methodology, test, device and decision records remain in their current locations. Extended the existing product vision with the FIOS strategic identity and a verified-versus-proposed boundary. Added the proposed 60-mission roadmap and agent continuity records for current state, implementation history, prompt registry and the P02 handoff. No new product feature or production change was made.

**Baseline verification:** Xcode 26.5 (17F42) was available. The unsigned generic iOS build failed during asset-catalog compilation after CoreSimulator services became unavailable. `/Applications/ChatGPT.app/Contents/Resources/node --test` ran 192 tests, with 189 passing and 3 failing because the declared `@simplewebauthn/server` dependency was absent from the checkout. `git diff --check` passed. No dependencies were installed. P01 is **IMPLEMENTED — VERIFICATION INCOMPLETE**; see `docs/agent/CURRENT_STATE.md` and `docs/agent/IMPLEMENTATION_LOG.md`.

## P02 investigation checkpoint — monitor notification routes (2026-12-10)

SQLite-backed Worker route checks now exercise iPhone APNs-device registration and research-alert preference handling using repository migrations. Coverage includes other-tenant order rejection, token rebind cleanup, invalid/unavailable opt-in errors, account-scoped opt-out cleanup, preservation of other tenants' queued alerts, and updated report state. Focused monitor tests pass 12/12; full Node/Worker suite passes 248/248. This does not verify deployed D1, APNs delivery, device behavior or finish P02. P02 remains partial, P03 has not started, and no simulator was run. See the [P02 route-contract audit](engineering/investigations/TD-P02/ROUTE_CONTRACT_COVERAGE.md) and [evidence reconciliation](engineering/investigations/TD-P02/EVIDENCE_RECONCILIATION.md).

**Additional P02 route evidence (2026-12-10):** Worker monitor rule submission now has dispatcher coverage for new-rule persistence, archived-quote evaluation, one-time threshold event creation, idempotent repeat submission and conflicting-ID rejection without state change. Focused monitor tests pass 12/12 and the full suite passes 248/248. Synthetic local evidence only; live data and deployed D1 remain unverified.


**Additional P02 route evidence (2026-12-10):** The Worker order-revisions endpoint now has dispatcher coverage for two-tenant same-ID isolation, foreign-only empty results, missing/malformed ID errors and unchanged history. Focused monitor suite passes 13/13; full suite passes 249/249. Local SQLite evidence only; D1 deployment and native runtime remain unverified.


**Additional P02 market-data evidence (2026-12-10):** Paired Node/Worker refresh dispatch rejects an HTTP-200 response with no valid quote rows and preserves stale caches, Worker archive and tenant prices; responses match at 502. The dispatch test passes and the full suite remains 249/249. Synthetic provider response/local stores only; live provider and deployed storage remain unverified.


**Additional P02 monitor evidence (2026-12-10):** Worker broker-order import dispatch now verifies cross-origin no-write rejection, same-origin persistence and reservation reporting, one scheduled delivery task, and no outbound APNs call when unconfigured. Focused monitor suite passes 14/14; full suite passes 251/251. Local synthetic evidence only; deployment and device behavior remain unverified.


**Additional P02 AI integrity evidence (2026-12-10):** The Central Intelligence answer route now tests deterministic cited fallback after a provider exception and after model output cites an unknown evidence ID. Focused tests pass 6/6; full suite passes 251/251. Synthetic model adapters only; live model quality/deployment remain unverified.

**P02 AI claim-boundary update (2026-12-10):** A narrow post-check now applies to primary and counterpoint answers, rejecting selected buy/sell or target/forecast language and KES amounts absent from cited title/excerpt text. Route tests cover a valid citation paired with fabricated target/advice, counterpoint bypass, an unsupported KES amount alone, and a KES amount present in the cited excerpt. This is a deterministic heuristic, not semantic entailment; alternate wording, non-KES or unlabeled numbers, and unsupported factual prose may pass, while evidence omitted from excerpts may be rejected. Focused Central Intelligence tests pass 15/15 and the complete Node/Worker suite passes 259/259 after these checks. Central AI remains disabled in checked configuration; no live model was called.


**Additional P02 collective-intelligence evidence (2026-12-10):** Scheduled daily-brief helper tests cover all specialists failing (deterministic evidence-only fallback) and missing evidence (unavailable, no AI calls). Focused suite passes 7/7; full suite passes 252/252. Helper-level synthetic evidence only; scheduled collection, real model behavior and production remain unverified.
