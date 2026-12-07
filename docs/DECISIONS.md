# Engineering and product decisions

| Date | Decision | Consequence |
| --- | --- | --- |
| 2026-11-25 | Retain the existing native app, separate WidgetKit extension and shared financial adapter. | New UI can reuse existing accounting rules and data sources. Verify adapter units when introducing charts. |
| 2026-11-25 | Keep the current skyline and editorial Today hierarchy from commits 80b1484 and 3c6e05d. | Subsequent visual work can target other screens and accessibility without recreating the artwork. |
| 2026-11-25 | Preserve the pre-existing partially staged native work during documentation checkpoints. | Device builds reflect the working tree. A source commit alone cannot reproduce those builds until the outstanding edits are reviewed and committed. |
| 2026-11-25 | Track install, launch, sustained execution and screen-level acceptance separately. | Release claims must cite the corresponding evidence in DEVICE_DEPLOYMENT.md and TEST_REPORT.md. |
| 2026-11-25 | Add a Document Desk slice with sample fixture, D1 tables, deterministic comparison, Node tests and native read-only views. | Hosted AI summaries, private uploads and paid NSE production data remain gated and out of scope. |
| 2026-12-02 | Do not accept private document uploads in production unless encrypted-byte and account metadata storage are durable and configured. | Return an explicit unavailable response instead of reporting success for process-local data; local memory storage remains for development and tests. |

For on-device assistance, expose paginated evidence tools to Apple Foundation Models. A single large prompt would drop late records when an account outgrows the context window. A session can instead look up exact symbols and dates and follow a continuation offset. Connected performance comes from the ledger calculation already used by Records.

Adopt Nairobi Atlas for native Renaissance screens. Retain native tabs, put financial values above supplementary art and use a shared research lens in Today, Company and Portfolio. See the [design review](renaissance/DESIGN_REVIEW.md) and [visual studies](renaissance/concepts.html).

Alpha uses a constrained, auditable screening grammar before introducing model interpretation. The screen exposes its parsed rules. The same source supplies the native adapter and server to prevent drift. Estimates stay unavailable when quote coverage or adjustment provenance is insufficient.

For client growth, add first-run goal choice, sample-first discovery, private account invitation and privacy-safe market sharing; the Nairobi editorial welcome is the design feature. Reuse the local sample and authenticated invite API. Never make holdings shareable by default. App Store uplift and referral conversion remain hypotheses until measured against a released baseline.

Use the existing Worker and D1 binding for the first issuer intelligence service. The cron has fixed source URLs. Index source links and apply deterministic price analysis before introducing financial statement extraction. Bundle verified issuer marks to remove dependence on a favicon service.

Explicit Foundation Models argument schemas keep the same evidence tool interface and remove the build dependency on the Foundation Models macro plugin. Include the privacy and quote model definitions the native screens require in the committed device source.

Keep Metal geometry independent of private financial figures and let native SwiftUI own navigation, accessibility and evidence. Retain source coverage and disclosure activity in the existing edition to preserve compatibility with earlier clients and D1 deployments.

Deploy Central Intelligence as its own Cloudflare Worker with a separate D1 database. Use cached public editions and reserve AI work on a schedule. Enable AI inference only when the account's free allowance is confirmed. Require a separately configured quote provider for the public market endpoints.

Use the CMA roster as the baseline for company logos and supplement it with dated listing notices. Store normalized PNGs in the public research database to keep rendering independent of issuer website uptime and compatible with native image loading. Keep source attribution in Git and in the API. Refresh roster membership through explicit source review.

Derive company events from saved evidence using exact roster identifiers and conservative headline matching. Preserve all source links and evidence dates in a group, distinguish newly indexed issuer documents from published articles, and keep reports with conflicting figures apart.

Keep Central Intelligence queries on the public HTTPS origin and leave portfolio authentication on its existing account origin. Use server ticker recognition for news matching and retain the older headline matcher for responses that lack ticker metadata. Present public screener availability independently of the portfolio's saved quotes.

Keep news cadence independent of the heavier issuer and quote collection. Persist a daily research summary and bounded catalyst history in existing D1. Let the public Worker decide which events qualify for alerts and the authenticated account Worker decide which opted-in devices can receive them. Store durable alert IDs to avoid resending events on repeated polls.

Keep analysis and media curation on the Worker, surface cards in existing workflows and remove the dedicated research UI. Give three segregated editorial jobs to the optional model panel. Keep validated source IDs and the daily usage reservation.

Remove the Foundation Models dependency and the iPhone inference tools. Send market questions to the central research service and retain a sourced answer path when inference is disabled. Use no billable services and leave Workers AI disabled unless a hard free allowance is established for the account.

Separate feed presentation limits from research retrieval. Prefer primary records and retain explicit scope when comparing multiple companies. Keep private insights deterministic and local under the current free-only constraint. Recognized account questions remain in Portfolio and Records. Remove the stand-alone assistant navigation and use a contextual evidence sheet.

## Visual market research lab

Keep the existing quarter-hour schedule. Eligible lightweight ticks recover overdue full collections. Retain original observation periods on source failures. Display missing equity quotes explicitly and collect independent official macro readings.

## Mobile research delivery and layout

Keep the original edition compatible with earlier clients and give the iPhone an explicitly selected lightweight response. Use native charts for dated financial observations.

## Vector search and Research Lab shell

| Date | Decision | Consequence |
| --- | --- | --- |
| 2026-11-27 | Use vendor-neutral `VectorAdapter`; free local deterministic embeddings + in-memory default, optional pgvector on Supabase/Neon or self-hosted Qdrant; no Cloudflare R2/Vectorize/paid Workers AI or billing. | Native apps and research routes do not depend on provider. Semantic providers are injected server-side; no keys in clients. |
| 2026-11-27 | Public-only ingestion for NSE announcements, NSE financial results, CBK bulletins, macro context; private uploads never enter public indexing. | Conditional fetch, extraction, page/section chunks, SHA-256 dedup, scans need OCR/unavailable, ingestion runs, `documentId` metadata links. Private embedding only through separate explicit consent + client-side encryption + account scope + local precomputed vectors. |
| 2026-11-27 | Exact account scope for private vectors (`user_id=?`, public `user_id IS NULL`). | No cross-account results, snippets, deletion, caches or inference. Public production callers derive scope from authenticated session, never trust query `userId`. |
| 2026-11-27 | Read-only calm Research Lab shell with shared `SearchResult`. | Hero/featured/library/search/filters + existing `ResearchLab` node + `DocumentDeskStore`; provenance and missing/estimated/stale/sample/curated; no advice/trade/prediction/urgency/celebration. |

| 2026-11-27 | Agent 5 curates shared interfaces + verification scaffolding additively. | `docs/INTERFACES.md` is canonical; no new protocols; no files overwritten; no feature domain; `documentId==evidenceId`; explicit statuses; financial values masked in UI + VoiceOver; client-side encryption + consent + account scope for private docs; zero Cloudflare billing; no R2/Vectorize/paid Workers AI; no provider preference; AI off; conservative read-only. `scripts/verify-interfaces.sh` gates milestone claims; unverified concurrent work is not counted. |
| 2026-12-02 | Keep Wrangler on major version 4 and resolve the remaining transitive `ws` advisory with a pinned patched release instead of forcing a downgrade. | `ws` 8.23.1 is locked; CI rejects moderate-or-higher npm advisories. Recheck the full suite and Worker bundle after dependency updates. |
| 2026-12-02 | User selected RapidAPI NSE and confirmed its $0 plan and redistribution rights; private-document uploads remain disabled. | Keep the key server-side. Quote refresh remains unavailable until the runtime secret is configured; do not provision storage or deploy. |
| 2026-12-07 | Treat FIOS intelligence as a continuously evaluated, multi-specialist product architecture distinct from TDCollective; allow bounded automatic promotion only under a preapproved release scope and measurable policy with rollback. | Add model-independent role orchestration, point-in-time and out-of-sample evaluation, adversarial and paper/shadow gates, rights/privacy/cost checks, versioned promotion and rollback. Preserve negative results and require measurable improvement over simple baselines. Canary entry and broader promotion remain distinct; scope or methodology changes require explicit review. This is a strategic requirement, not an implemented capability. |
| 2026-12-07 | Assemble FIOS specialist teams dynamically by task, evidence state and uncertainty; isolate account-aware analysis from public research. | Each role returns traceable findings and abstention reasons; escalation and disagreement are explicit. External use of account-derived context requires informed user authorization, minimum-necessary disclosure, verified provider retention/training/access/deletion controls, and revocation. If controls are unknown, do not transfer the context. Measure each role's added decision value and cost. This requirement is proposed, not implemented. |
