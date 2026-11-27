# Search index

Additive full-text search index for `docs/`, `scripts/`, `migrations/`, agent instruction/prompt files, and this index. **Generated:** 2026-11-27. **Branch:** `ios/portfolio-replay`. Source files remain in repository; this is a discovery index, not a replacement. No build output, `node_modules`, `.git`, `.wrangler`, `dist`, `.DS_Store`, credentials, signing identities, account data, or device identifiers are included.

## How to full-text search

Use ripgrep/grep over source plus this index. Examples (no scraping; local only):

```
rg -n "encryption|AES-256-GCM|client-side" docs scripts migrations AGENTS.md
grep -RIn --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist --exclude-dir=.wrangler "userId" docs scripts migrations AGENTS.md
rg -n "^#|^##" docs scripts migrations AGENTS.md
```

Case-insensitive: `rg -i`. Literal: `rg -F`. Search index itself: `rg -n "term" docs/SEARCH-INDEX.md`. Searchable keys in tables below: path, kind, first heading, keywords. Full text remains in source files. This index does not verify content correctness, privacy, build, license, or reachability; see `docs/RESOURCES.md`, `docs/TEST_REPORT.md`, `docs/COORDINATION.md`.

## Agent instruction / prompt files

No standalone agent prompt file separate from `AGENTS.md` was found. User-supplied prompts are not repository files. Agent-adjacent repo records are indexed under `docs/` below. No agent prompt file is overwritten.

| Path | Kind | Notes |
|------|------|-------|
| `AGENTS.md` | agent instructions | Read ten records; inspect branch/staged/unstaged; preserve work; additive; no credentials; no build output; no device identifiers; no signing identities; no account data; update records; exact verification; unresolved failures; next executable step; no paid infrastructure; iPhone primary; financial provenance; VoiceOver privacy. |
| `docs/COORDINATION.md` | agent coordination / prompt boundaries | Agent 6 record; hard rules; ownership; conflicts; no feature code; no paid Cloudflare; no provider preference; private docs; no trade advice; preserve work. |
| `docs/AGENT-STATUS.md` | agent status | Observational; not signed evidence; not overwritten. |
| `docs/INTERFACES.md` | shared interface contract | Additive; not signed freeze; vector/search/private docs; no paid infrastructure. |
| `docs/COORDINATION-CHECKPOINTS.md` | checkpoint records | Preserve. |
| `docs/CHECKPOINT-LOG.md` | checkpoint log | Preserve. |
| `docs/PROGRESS-REPORTS/CP-001-report.md` | progress report | Preserve. |

## docs/

| Path | Kind | First heading / notes |
|------|------|----------------------|
| `docs/AGENT-STATUS.md` | doc | Agent status; observational. |
| `docs/API_CONTRACTS.md` | doc | Native API contracts; Document Desk; issuer; research; mobile. |
| `docs/ARCHITECTURE.md` | doc | Architecture; Document Desk; Central Intelligence; privacy; research. |
| `docs/CHECKPOINT-LOG.md` | doc | Checkpoint log. |
| `docs/CLIENT_GROWTH.md` | doc | Client growth. |
| `docs/COORDINATION-CHECKPOINTS.md` | doc | Coordination checkpoints. |
| `docs/COORDINATION.md` | doc | Agent 6 coordination record; hard rules; conflicts. |
| `docs/DECISIONS.md` | doc | Engineering and product decisions. |
| `docs/DESIGN_SYSTEM.md` | doc | Ziidi Assist design system; privacy; native; Document Desk. |
| `docs/DEVICE_DEPLOYMENT.md` | doc | Physical iPhone deployment; no device identifiers committed; sanitized. |
| `docs/FINANCIAL_METHODOLOGY.md` | doc | Financial methodology; units; denominators; provenance; no advice. |
| `docs/IMPLEMENTATION_STATUS.md` | doc | Implementation status; ten records; preserve unstaged; no claims beyond evidence. |
| `docs/INTERFACES.md` | doc | Shared research and vector interfaces. |
| `docs/NEXT_IMPROVEMENTS.md` | doc | Next improvements. |
| `docs/PRODUCT_REDESIGN_PLAN.md` | doc | Product redesign plan. |
| `docs/PRODUCT_VISION.md` | doc | Product vision; Document Desk; no advice. |
| `docs/PROGRESS-REPORTS/CP-001-report.md` | doc | CP-001 report. |
| `docs/PROJECT_ALPHA.md` | doc | Project Alpha. |
| `docs/TEST_REPORT.md` | doc | Verification report; exact checks; no unverified claims. |
| `docs/UX_AUDIT.md` | doc | UX audit. |
| `docs/UX_DECISIONS.md` | doc | UX decisions. |
| `docs/order-monitor.md` | doc | Order monitoring contract. |
| `docs/performance-ledger.md` | doc | Historical accounting and correction rules. |
| `docs/renaissance/DESIGN_REVIEW.md` | doc | Renaissance design review. |
| `docs/renaissance/concepts.html` | html doc | Visual studies; not a code example; no private data. |
| `docs/trader-research-api.md` | doc | Research and Alpha endpoints. |
| `docs/RESOURCES.md` | doc | Master resource index; providers; official sources; legal; security; code examples; freshness. |
| `docs/SEARCH-INDEX.md` | doc | This full-text search index. |
| `docs/snippets/AES256GCM.mjs` | verified docs snippet | AES-256-GCM; WebCrypto `AES-GCM`; 32-byte key; 12-byte nonce; no hardcoded key; verified roundtrip 2026-11-27; not feature code. |

## scripts/

| Path | Kind | First heading / notes |
|------|------|----------------------|
| `scripts/accuracy-engine.js` | script | Present; not reviewed by Agent 7; preserve. |
| `scripts/ai-adapter.js` | script | AI adapter; present; provider-specific paths conflict; not claimed billing-free; no paid inference. |
| `scripts/briefing-engine.js` | script | Briefing engine; deterministic fallback; not independently verified here. |
| `scripts/build-overview.mjs` | script | Build overview. |
| `scripts/build-standalone.js` | script | Build standalone worker. |
| `scripts/document-desk.js` | script | Document Desk; `normalizeFixture`; `handle`; `compareDocuments`; `persist`; `fromRows`; no private hosted AI. |
| `scripts/document-encryption.mjs` | script | AES-256-GCM intended; currently not verified; no ESM exports in checkout; not recommended; not modified. |
| `scripts/document-indexer.js` | script | Public document indexing; `extractDocument`; `chunkDocument`; `indexPublicDocument`; `runPublicIndexing`; public only; no private uploads; no scraping unless allowed; not independently run by Agent 7. |
| `scripts/document-storage.mjs` | script | Present; not reviewed by Agent 7; private docs require consent/encryption/account scope; preserve. |
| `scripts/insight-catalog.js` | script | Present; not reviewed by Agent 7; preserve. |
| `scripts/intelligence-growth.js` | script | Present; not reviewed by Agent 7; no trade advice claims; preserve. |
| `scripts/issuer-intelligence.mjs` | script | Issuer intelligence; source retention; no paid data. |
| `scripts/live-pipeline.js` | script | Present; not reviewed by Agent 7; preserve. |
| `scripts/market-data.js` | script | Market data; quote validation; no invented values. |
| `scripts/mobile-auth.mjs` | script | Mobile auth; secrets server-side; no credentials documented. |
| `scripts/money.js` | script | Money; minor-unit rounding; no invented values. |
| `scripts/mpesa-import.js` | script | M-Pesa import; no receipt/device secrets documented; private data account-scoped. |
| `scripts/node-market-cache.js` | script | Node market cache. |
| `scripts/order-monitor.mjs` | script | Order monitor; no order entry; no trade advice. |
| `scripts/order-push.mjs` | script | Order push; no APNs keys documented. |
| `scripts/performance-ledger.js` | script | Performance ledger; Modified Dietz; missing quotes; no advice. |
| `scripts/portfolio-assistant.mjs` | script | Portfolio assistant; private data boundary conflict; no paid inference. |
| `scripts/refresh-prices.js` | script | Refresh prices; no provider keys documented. |
| `scripts/research-notifications.mjs` | script | Research notifications; no trade advice. |
| `scripts/research/index.js` | script | Research; evidence; no private leakage. |
| `scripts/research/market.js` | script | Research market. |
| `scripts/research-shell.js` | script | Research Lab shell; read-only; evidence-cited; no private vector access; no advice; not independently verified by Agent 7. |
| `scripts/vector-adapter.js` | script | `VectorAdapter`; `LocalVectorAdapter`; `PgVectorAdapter`; `QdrantVectorAdapter`; `LocalHashingEmbeddingAdapter`; `HttpEmbeddingAdapter`; no Cloudflare; no private without consent; verified local smoke 2026-11-27. |

## migrations/

| Path | Kind | Notes |
|------|------|-------|
| `migrations/0001_initial.sql` | SQL migration | Initial schema; not modified. |
| `migrations/0002_multi_user.sql` | SQL migration | Multi-user; account scope; not modified. |
| `migrations/0003_order_monitor.sql` | SQL migration | Order monitor; not modified. |
| `migrations/0004_investor_documents.sql` | SQL migration | Document Desk investor documents; no private upload default; not modified. |
| `migrations/0005_research_alerts.sql` | SQL migration | Research alerts; migration number 0005; not modified. |
| `migrations/0006_private_documents.sql` | SQL migration | Present; private user documents; user-scoped; server stores ciphertext only; `encryption_key_id` reference not key material; not reviewed/executed by Agent 7; no feature credit; hard constraints re-check. |
| `migrations/pgvector/0001_vector_search.sql` | SQL migration | Additive pgvector schema; `research_vectors`; `ingestion_runs`; `CREATE EXTENSION vector` requires admin; not executed here; no private default; no Cloudflare. |
| `migrations/0005_private_documents.sql` | not present | `docs/COORDINATION.md` says missing; `migrations/0005_research_alerts.sql` already uses 0005; actual private migration is `migrations/0006_private_documents.sql`; do not rename/overwrite; not indexed as file. |

## Excluded paths

- `node_modules/`, `.git/`, `dist/`, `.wrangler/`, `.DS_Store`, `ios/.DS_Store`, build output, generated caches, signing identities, account data, device identifiers, credentials, `.env`, keychain exports, private documents, plaintext, tokens, API keys.
- `ios/`, `central-intelligence/`, `e2e/`, `test/`, `public/` are not in required search scope but full-text search commands can include them locally; this index does not claim to index every app/test file. Required scope `docs/`, `scripts/`, `migrations/`, agent prompts is covered.
