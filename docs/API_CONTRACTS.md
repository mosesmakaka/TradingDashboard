# Native API contracts

AccountConnection expects a successful JSON response from the requested host and supplies a matching Origin on JSON POST requests. An authenticated 401 or redirect to login resets local session state. Verify these paths with a dedicated account before distribution.

| Interface | Native consumer and data requirements |
| --- | --- |
| /data/portfolio.json and /data/prices.json (Node GET/HEAD; Worker any method) | Authenticated, no-store account reads; response bodies are the saved portfolio and price JSON, without an envelope. The Worker scopes D1 reads to the session user and augments prices with shared market history; Node reads per-user files directly. The browser loads both together; AccountConnection combines them through Dashboard.load and may try its fallback host, which cannot authenticate the primary host-only session (F-05). If the fallback is reachable and redirects to its own `/login` while the client is connected, the app clears its saved Keychain session and local state without revoking the server session; see the native audit. |
| POST /api/refresh | Requests a provider refresh. A successful call alone does not establish quote freshness. |
| GET and POST /api/v1/ledger/entries | PerformanceJournal reads and appends account entries. Stable entry IDs support retries. |
| GET /api/v1/ledger/performance | Records supplies inclusive from and to Nairobi dates. Render missing-price and opening-statement issues alongside the result. |
| GET /api/v1/research and POST /api/v1/research/{id} | ResearchLab reads published tool definitions and submits read-only calculation inputs. Market tools return explicit coverage/range statuses; non-representable changes use `numeric_out_of_range`, and breadth/movers expose `partial_numeric_coverage` with `invalidMoves`. Opportunity Radar uses an overflow-safe median midpoint and adds row-level `anomalyStatus` for available/insufficient/constant/missing-source/out-of-range scores while retaining `anomalyScore` and the Boolean `unusual` field. The iPhone maps research and anomaly states to explanatory labels in source; current native type-check/build, device rendering and deployed API version skew remain unverified. |
| /api/v1/monitor | TradingMonitor uses account rules, alert history and broker revisions. |
| POST /api/mpesa/preview, /import, /reconcile and /delete under /api/mpesa | Records previews the input, obtains consent and submits decisions. Deletion is explicit. |
| POST /api/insights | Records submits a question. Provider failure needs a visible unavailable state. |
| GET /api/v1/documents | DocumentDesk lists public issuer evidence; ticker and type filters are visible and account-scoped server-side. |
| GET /api/v1/documents/{id} and /documents/{id}/facts | DocumentDesk shows cited dated facts with unit, denominator, period, status and source. |
| GET /api/v1/briefings | DocumentDesk renders curated portfolio/watchlist/today feeds with freshness states. |
| GET /api/v1/comparisons | DocumentDesk compares only facts with matching units, denominators and evidence state. |

`/api/v1/private/documents` requires an authenticated session. Only `POST` uploads require `consent: true` and client-encrypted bytes; list, detail and delete operations use session ownership and do not accept those upload fields. Node disables this route in production with `503`; Worker writes use D1 plus configured durable encrypted-byte storage and return `503` when storage is unavailable or memory-only. Local handler behavior does not verify deployed configuration.

Additional schemas and limits are in [historical accounting](performance-ledger.md), [research](trader-research-api.md) and [order monitoring](order-monitor.md). The checkout contains fallback-host logic. Mirror deployment, authorization boundaries and session behavior need verification before relying on it.

The on-device assistant reuses authenticated GET /api/v1/ledger/entries, GET /api/v1/monitor and GET /api/v1/ledger/performance?from=YYYY-MM-DD&to=YYYY-MM-DD. The model can select a read operation, a ticker, a date range and a local filter. Host and paths are controlled by the app. Only the two dates are sent for a performance query. Search terms and question text remain on device in this mode.

The Alpha research catalog adds an optional source capability registry. Authenticated `radar` and `screener` requests use the existing research origin and body limits. The bundled iPhone path works offline on the selected portfolio’s saved data. See [Alpha endpoints](trader-research-api.md#alpha-endpoints).

The connected iPhone's account invitation form POSTs `{ "email": "..." }` to authenticated `/auth/invites/email`. The existing Worker and Node handlers validate the address, rate-limit delivery, reject an existing account and send a 24-hour email invitation. The recipient creates an independent account. The Market Pulse share uses only the local instrument quote count, portfolio observation date/source, static educational caveat and the public login link; it makes no network request and contains no account-specific data.

## Issuer intelligence

The main Worker exposes an unauthenticated exact GET at /api/v1/issuer-intelligence. It returns the stored version 1 snapshot {checkedAt, companies, marketSource, breadth, activity, coverage}; breadth may be null. The snapshot is read from D1 app_meta key issuer_intelligence_v1 and is populated by the main Worker's daily 10 16 * * * cron. Before the first successful collection, GET returns 503 {error: "Issuer indexing has not run yet."}. A stored-source failure is represented by indexed/stale/unavailable status and retained prior documents where available. Each source identifies its official page, last successful index time, status and disclosure links. referenceYear is inferred from a title; firstIndexedAt records discovery by Ziidi Assist. Neither is a publication date. activity contains at most 36 added or retitled links retained for 14 days; coverage reports monitored/indexed/retained/unavailable counts. breadth contains aggregate quote observations and source labels, not account holdings. No write route exists. Node has no matching handler: its /api path requires a session and then returns 404 for this route. No tracked web or iPhone caller for the main-Worker route was found; the iPhone reads v1/edition?view=iphone from the separate Central Intelligence Worker.

Mobile exchange retains the nonce and verifier handoff. A successful exchange sets the existing secure, revocable session cookie with a 30-day lifetime. The web invite email uses the independent-account enrollment fragment.

Issuer editions optionally include coverage counters and up to 36 added or retitled links from the last 14 days. observedAt and firstIndexedAt are collection timestamps. Breadth adds quoteSources and scoredSymbols. The iPhone accepts older version 1 editions that omit these fields. Source fetching accepts at most two redirects within the approved issuer host, with transport and size bounds.

The standalone public research API serves status, editions, news, company dossiers, deal signals, market coverage, a constrained screener and cited research briefs. Search accepts q, ticker, type, from, limit and offset. Results identify evidence type, date basis and source status. The API and deployment contract are in [Central Intelligence](../central-intelligence/README.md). Account data continues through the authenticated dashboard endpoints.

`GET /v1/logos` returns `asOf`, roster `sources`, a ticker `aliases` map and `logos`. Each logo carries `ticker`, `issuer`, `status`, an optional HTTPS `url` and an optional source with `kind`, `page` and `asset`. The same object is optional as `logoDirectory` on research editions. `GET /v1/logos/{ticker}.png` returns PNG bytes with an ETag. It accepts conditional GET and HEAD. Unknown symbols return 404.

`GET /v1/events` accepts optional `ticker`, `type` and `limit` from 1–30. Supported types are `deal`, `corporate action` and `results`. It returns `checkedAt`, `matches` and `events`. Each event includes `ticker`, `type`, `headline`, `lastEvidenceAt`, `sourceCount`, `issuerEvidence` and attributed `evidence`. Evidence includes `sourceStatus` and `dateBasis`. Invalid filters return 400.

The native Events section reads `/v1/events` and sends the selected company and event type when present. Research search submits text, evidence type and pagination to `/v1/search`. Sources reads `/v1/status`. The public market screener sends a supported preset to `/v1/screen` and shows the comparable-quotes state for the documented 503. Company and watchlist news use attributed ticker tags from `/v1/news` when present.

`GET /v1/desk` exposes `asOf`, `pulse`, `sources`, `followUps` and `scenarios`. An optional `tickers` query filters follow-ups and scenarios to up to 20 comma-separated roster symbols. Invalid symbols return 400. `GET /v1/inbox` returns up to 30 recent alert summaries with an ID and trigger time. `GET /v1/archive` returns up to 14 UTC-day summaries. The authenticated account endpoint `POST /api/v1/monitor/research-alerts` accepts an `enabled` Boolean. It requires APNs configuration for opt-in. The monitor response includes the optional `researchAlerts` setting.

`GET /v1/feed` returns `version`, `asOf`, `quoteStatus` and up to 12 ordered `cards`. Intent selects market, following or company. Following requires 1–20 symbols. Company requires exactly one. Cards include evidence type, source, link, date basis and optional logo, image, video and scenario fields. `GET /v1/sources` returns monitoring status for market, issuer and publisher inputs.

`POST /v1/answer` accepts JSON with `question` and optional `ticker`. The question is limited to 1,200 UTF-16 code units and the request to 8 KiB. The response contains `status`, `asOf`, `text` and `citations`. Each citation includes the title, source and HTTPS URL. HTTP responses are private to the request and use `no-store`. Model calls, when enabled, require matching public evidence.

Answer citations optionally carry `observedAt`, `dateBasis`, `evidenceType`, `sourceStatus` and a bounded publisher-provided `excerpt`. Historical questions can use archived public catalyst summaries. Explicit ISO dates limit eligible time-stamped records. Market quotes in answers are recorded observations and retain their session dates.

`GET /v1/macro` returns `summary`, `sources` (official CBK, KNBS, CMA, National Treasury and NSE notice indexes) and `reporting` (macro and regulatory news). `GET /v1/compare?tickers=KCB,EQTY` compares 2–5 roster companies with disclosures, news, events, logos and available market observations, returning `400` on invalid scope. `GET /v1/topics` aggregates current evidence by topic (`deal`, `corporate action`, `results`, `macro`, `regulatory`, `market news`). `GET /v1/analysis` and `GET /v1/analysis/{ticker}` synthesize multi-pillar market and single-stock briefs across documents, investor briefings, macro context, news trends, catalysts and recorded price observations (also summarized on `/v1/companies/{ticker}`). `/v1/search` also accepts `macro`, `regulatory` and `official` types, and `/v1/status` includes `marketSourceCoverage`.

## Visual market research lab

GET /v1/lab exposes prices, seven Nairobi calendar days of attributed research, sectors, topics, source health and CBK indicators. GET /v1/status includes collector timing, outstanding issues and catch-up state.

## Mobile research delivery and layout

GET /v1/edition?view=iphone returns the fields consumed by the native issuer edition, including compact ticker-to-logo entries. The default view remains available. Optional followUps in /v1/lab carry a ticker, headline, next check and source URLs that are present in that edition.

## Vector search and Research Lab shell

Shared schemas and provider-swap rules are in [INTERFACES.md](INTERFACES.md). Additive read-only endpoints:

| Endpoint | Result |
| --- | --- |
| GET /api/v1/research-edition | `{ hero: ResearchEdition, featured: [FeaturedCard], asOf, status }`; no invented source/period/unit/currency/denominator; `missing` explicit |
| GET /api/v1/research/library | `{ tools: [ResearchTool], asOf, status }`; includes existing Research Lab as `research-lab`; no-store |
| GET /api/v1/research/{tool} | existing Alpha research route (currently POST calculations remain unchanged; shell link does not replace `/api/v1/research`); no-store shell wrapper does not alter account scope |
| GET /api/v1/search/documents?q=... | `[SearchResult]`; `status`, `type`, `source`, `from`, `to`, `limit`; no-store |

`SearchResult` is `{ documentId, score, snippet, metadata, provenance }`. `DocumentMetadata` carries `documentId`, nullable `userId`, `sourceType`, `title`, `publishedAt`, `periodFrom`, `periodTo`, `currency`, `unit`, `denominator`, `status`, `sourceUrl`, `authority`, `licenseStatus`, chunk/page/section anchors, `contentHash`, `ingestedAt`, `extractionStatus`, `needsOcr`, `metadataLink`. `provenance` repeats source URL, publication/period, authority, license, type, status, unit/currency/denominator, chunk/page/section, ingestion time and hash. `status` is `sample|missing|estimated|stale|curated`; unknown becomes `missing`, not a claim. `licenseStatus` unknown is not clearance. Public `userId=null`; private results require exact authenticated own scope. Public indexing excludes private uploads. Production wrappers derive user scope from session and must not trust query `userId`. No private data in public caches. `GET` read-only; no trade advice. `no-store` applies to shell/search responses.

## Agent 5 shared interface curation (2026-11-27; additive)

Canonical cross-agent contract is `docs/INTERFACES.md`. Agent 5 adds no new protocol and no endpoint. Consistency rules verified by shared fixtures + `scripts/verify-fixtures.mjs`:

- Identity: `documentId == evidenceId == investor_documents.id == documents.id == SearchResult.documentId`. Briefings reference documents via `documentIds`; Central briefs via `sourceIds` -> integer re-id `id = index + 1` -> `citations`. Fixture proof: `test/fixtures/{document-metadata,evidence-bundle,briefing-result}.json`.
- Document evidence carries verified date, `periodFrom`/`periodTo`, `currency`, `unit`, `denominator`, `status`, `citation`, `sourceUrl`, provenance; comparisons require matching period + currency + unit + denominator + evidence state; nothing invented; missing/estimated/stale explicit.
- Private document endpoints (when landed; not enabled here): session-auth, `consent === true`, client-side AES-256-GCM, per-account scope, no key material, no plaintext; `financialPrivacyMasked` for financial values in UI + VoiceOver under privacy mode. `GET /api/v1/documents*` etc. in this file are public issuer evidence behind session auth; not per-account partitioned (see `docs/INTERFACES.md` finding).
- Zero Cloudflare billing; no R2, no Vectorize, no paid Workers AI; AI flags off; vendor-agnostic provider swap; no provider SDKs in shared scaffolding.
- Conservative read-only tone: no trade advice, no predictions, no urgency, no celebration.

Verification: `bash scripts/verify-interfaces.sh`; smoke `bash scripts/run-integration-smoke.sh`. Full Node suite baseline 156/156; with concurrent untracked tests 191/194 (3 concurrent failures, not Agent 5). Not every claim in `docs/INTERFACES.md` prose is backed by committed code; see its Agent-5 findings.
