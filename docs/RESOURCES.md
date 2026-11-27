# Resources

Master additive index for external resources and in-repo references. Agent 7 role: research librarian and knowledge indexer. No feature code is added here beyond a standalone verified documentation snippet.

**Last checked:** 2026-11-27. **Branch inspected:** `ios/portfolio-replay`. **Method:** `curl -sS -o /dev/null -w '%{http_code} %{url_effective}\n' -L --max-time 30 <url>` plus web search for provider documentation. Reachability is not a license check, not a security audit, not production approval, and not verification of current numeric quotas. Re-run checks each milestone.

## Constraints

- Zero Cloudflare billing. No paid infrastructure is recommended. No Cloudflare R2, Cloudflare Vectorize, paid Workers AI, or billing-enabled Cloudflare service is recommended. Existing project references to Cloudflare Workers/D1 are not a recommendation for new paid infrastructure; account-level zero billing is not verified here.
- No provider preference. Storage, vector, AI, embedding, and self-hosted options are listed equally. Provider selection belongs outside application contracts; no provider SDK, provider-specific model identifier, storage key, or deployment credential is hardcoded.
- Private document uploads are allowed only with explicit per-upload user consent, client-side encryption, account-scoped access, no plaintext on server, no cross-account reads, no key leakage in logs/VoiceOver, and a verified consent flow. Private data is not sent to hosted inference unless separately and explicitly authorized. No resource is recommended that encourages uploading private documents without encryption and consent.
- Encryption, privacy, security first. Prioritize encryption-at-rest, key management, TLS, account scoping, least privilege, no key/plaintext leakage. No hardcoded API keys or credentials. Secrets are never committed or documented.
- No scraping of pages whose terms prohibit automated access. This index records public URLs and reachability; it does not scrape content. Production scraping, licensed feeds, NSE production data, or redistribution require separate approval and license review.
- Neutral factual resources only. No trade advice, no buy/sell signals, no predictions, no urgency cues, no celebrations, no hype.

## Searchable sections

- [Storage Providers (Free Tier)](#storage-providers-free-tier)
- [Vector Providers (Free Tier)](#vector-providers-free-tier)
- [AI Providers (Free Tier)](#ai-providers-free-tier)
- [Embedding Providers (Free Tier)](#embedding-providers-free-tier)
- [NSE / CBK Official Sources](#nse--cbk-official-sources)
- [CMA Official Sources](#cma-official-sources)
- [Other Official Macro Sources](#other-official-macro-sources)
- [Code Examples](#code-examples)
- [Legal & Compliance Index](#legal--compliance-index)
- [Security & Encryption Resources](#security--encryption-resources)
- [API Specification Index](#api-specification-index)
- [Project-Internal References](#project-internal-references)
- [Freshness Checks](#freshness-checks)
- See [docs/SEARCH-INDEX.md](SEARCH-INDEX.md) for full-text search over `docs/`, `scripts/`, `migrations/`, and agent instruction/prompt files.

## Storage Providers (Free Tier)

No provider is selected. "Free tier" means a provider's non-paid plan or self-hosted deployment; numeric limits are not independently verified unless stated. Do not enable paid tiers, paid overage, billing, or production data licenses. Verify no-billing/account caps before use. Self-hosted means no provider fee; hardware and operational costs still exist.

| Provider | Free Tier Limit | API Endpoint | Auth | Swap Path | Docs URL |
|----------|----------------|--------------|------|-----------|----------|
| Self-hosted MinIO (S3-compatible) | No provider fee; no provider quota; host disk/memory limits; not independently measured | S3-compatible `/` API; endpoint is operator-chosen, e.g. `http://localhost:9000` | Server-configured access/secret keys; TLS; least-privilege policy; never hardcode | Use any S3-compatible provider; keep bucket/object paths; no app code change if endpoint/credentials injected | https://docs.min.io/aistor/ (reachable 2026-11-27; original `https://min.io/docs/minio/linux/index.html` redirects here) |
| Supabase Storage | Free tier exists; current numeric storage/egress/file limits not independently verified; see pricing URL; no paid tier recommended | `https://<project-ref>.supabase.co/storage/v1` (template; not called without project credentials) | Project API key server-side; user JWT with RLS; service key server-only; never expose service key to clients | Swap S3-compatible/self-hosted storage; keep object keys and account scope; preserve `userId`/account-scoped policies | https://supabase.com/docs/guides/storage (reachable 2026-11-27); pricing https://supabase.com/pricing (reachable 2026-11-27) |
| Backblaze B2 (S3-compatible) | Free tier exists; current numeric storage/download/transaction limits not independently verified; see pricing URL; no paid tier recommended | B2 native API base `https://api.backblazeb2.com/`; S3-compatible endpoint per account/docs; not called without credentials | B2 application key ID/key server-side; S3 keys server-side; TLS; least privilege; never hardcode | Swap S3-compatible endpoint or self-hosted MinIO; preserve object keys; no app feature code change | https://www.backblaze.com/cloud-storage (reachable 2026-11-27); pricing https://www.backblaze.com/cloud-storage/pricing (reachable 2026-11-27); B2 API root `https://api.backblazeb2.com/` returns redirect to `https://www.backblaze.com/cloud-storage` on check |
| Local filesystem / app documents (non-hosted) | No provider fee; device/OS limits; not encrypted unless app encrypts; not cross-device | Local file APIs; no remote endpoint | OS app sandbox; explicit user consent for private docs; key in Keychain; never plaintext shared | Move encrypted blobs to any S3-compatible store; keep account scope; no server plaintext | https://developer.apple.com/documentation/security/keychain-services (reachable 2026-11-27) |

Not recommended: Cloudflare R2; any paid storage tier; private hosting without explicit consent + client-side encryption + account scope.

## Vector Providers (Free Tier)

Vector provider does not imply embedding provider. No numeric cloud quota is independently verified. Self-hosted rows have no provider fee; host resources still cost. Private uploads are never embedded by public pipeline; private flow requires `privateEmbeddingConsent=true`, `clientSideEncrypted=true`, `encryptionScheme`, non-null `userId`, `authority=user-upload`, precomputed local embeddings, encrypted snippets, no plaintext on server, exact account filter, and no hosted inference without separate authorization. No embedding API key in native code or returned to clients.

| Provider | Free Tier Limit | Embedding Model | API | Docs URL |
|----------|----------------|-----------------|-----|----------|
| pgvector (self-hosted PostgreSQL) | No provider fee; no provider quota; database host limits; `CREATE EXTENSION vector` requires DB admin; not independently executed | Not included; any external/local embedding matching `vector(1536)` in `migrations/pgvector/0001_vector_search.sql`; `local-hashing-v1` available in `scripts/vector-adapter.js`; dimensions must match | SQL; `PgVectorAdapter({query,...})` injected `query(sql,params)`; `user_id IS NULL OR user_id = $caller`; no vendor client bundled | https://github.com/pgvector/pgvector (reachable 2026-11-27); schema `migrations/pgvector/0001_vector_search.sql`; swap `migrations/pgvector/0001_vector_search.sql` |
| Qdrant (self-hosted) | No provider fee; no provider quota; host limits; not independently launched | Not included; any external/local embedding; `local-hashing-v1`; dimensions must match collection | REST; `QdrantVectorAdapter({baseUrl,collection,apiKey?,fetchImpl?})`; API key server-side only; `api-key` header; exact `user_id` filter | https://qdrant.tech/documentation/ (reachable 2026-11-27); self-hosted no Qdrant account/billing; `scripts/vector-adapter.js` |
| `LocalVectorAdapter` in this repository | No provider fee; in-memory; not persistent; no external service; verified locally 2026-11-27 | `local-hashing-v1` deterministic lexical feature hashing; dimensions 16–32768; not semantic; `embeddingModel` `local-hashing-v1`; no paid embedding | JS `indexDocument` / `searchDocuments(query,userId,limit)` / `deleteDocument` / `deletePrivateDocument`; `InMemoryVectorAdapter` alias | `scripts/vector-adapter.js`; `docs/INTERFACES.md`; `migrations/pgvector/0001_vector_search.sql` |
| Supabase pgvector (if used) | Free tier exists in product; vector quota not independently verified; no paid tier recommended | Not included; any matching model; local embeddings preferred | SQL/PostgREST as configured; `CREATE EXTENSION vector` requires admin | https://supabase.com/docs/guides/storage (reachable 2026-11-27); pgvector https://github.com/pgvector/pgvector (reachable 2026-11-27); swap to self-hosted pgvector |

Not recommended: Cloudflare Vectorize; paid vector tiers; private embeddings without explicit consent + client-side encryption + account scope; cross-account filters.

## AI Providers (Free Tier)

No provider is selected. `AIAdapter`/`BriefingResult` are vendor-neutral boundaries; provider-specific model IDs must not be hardcoded. No paid Workers AI. No private inference without explicit authorization. Deterministic non-AI fallback is preferred. `CENTRAL_AI_ENABLED="0"` in existing project is not proof of zero billing; provider-account billing cannot be verified here. Free tier numeric rate limits/model availability are not independently verified; see docs. API keys server-side only; no key in native code or VoiceOver. Private account evidence not sent to hosted inference unless separately authorized.

| Provider | Free Tier Limit | Model | Rate Limit | Docs URL |
|----------|----------------|-------|------------|----------|
| Groq | Free tier exists; current numeric daily/monthly token/request quotas not independently verified; no paid tier recommended | Model names listed in provider docs; not hardcoded; no provider-specific model identifier in app contracts | See provider docs; not independently verified; 429/backoff; no private inference without authorization | https://console.groq.com/docs (final `https://console.groq.com/docs/overview`, reachable 2026-11-27); OpenAI-compatible API base in docs `https://api.groq.com/openai/v1` (root not a public page; not called without key) |
| Together AI | Free tier status not independently verified; no paid tier recommended; numeric quota not verified | Model names listed in provider docs; not hardcoded | See provider docs; not independently verified; no private inference without authorization | https://docs.together.ai/ (final `https://docs.together.ai/intro`, reachable 2026-11-27); API base in docs `https://api.together.xyz/v1` (root not a public page; not called without key) |
| OpenRouter | Free-tier/free-model availability not independently verified; no paid tier recommended; numeric quota not verified | Provider-prefixed model names in docs; not hardcoded; no provider-specific model identifier in app contracts | See provider docs; not independently verified; no private inference without authorization | https://openrouter.ai/docs (final `https://openrouter.ai/docs/quickstart`, reachable 2026-11-27); API base `https://openrouter.ai/api/v1` (root not a public page; not called without key) |
| Self-hosted inference | No provider fee; hardware/operational cost; no provider quota; not independently verified | Operator-chosen local model; not hardcoded in app | Operator-enforced; no provider rate limit; resource limits; no private data leakage | No external URL required; use OpenAI-compatible local endpoint injected server-side; see `scripts/ai-adapter.js` if present; deterministic fallback `scripts/briefing-engine.js` if present |
| Deterministic non-AI fallback in this repository | No provider fee; no rate limit; not a model | Not a model; evidence-only structured output; `CENTRAL_AI_ENABLED="0"`; deterministic fallback | No external calls; no provider rate limit; bounded output | `scripts/briefing-engine.js`; `central-intelligence/team.mjs`; `scripts/ai-adapter.js`; `docs/INTERFACES.md` |

## Embedding Providers (Free Tier)

| Provider | Free Tier Limit | Embedding Model | API | Docs URL |
|----------|----------------|-----------------|-----|----------|
| Local on-device `LocalHashingEmbeddingAdapter` | No provider fee; no network; no provider quota; verified locally 2026-11-27 | `local-hashing-v1`; dimensions 16–32768; default 1536; deterministic lexical feature hashing; not semantic | JS `embed`/`embedBatch`; no key | `scripts/vector-adapter.js` |
| Optional self-hosted `HttpEmbeddingAdapter` | No provider fee if self-hosted; provider free tier not verified; no paid recommendation | `model` injected; output must match `dimensions`; no private content sent; `publicOnly`; `isPrivate` rejected | HTTP POST; `Authorization: Bearer <key>` server-side only; not native; `content-type: application/json` | `scripts/vector-adapter.js`; no external URL required |
| pgvector / Qdrant external embedding | See vector provider; no embedding included; no provider preference | Any matching model; precomputed local embeddings for private; no private to provider without consent | SQL/REST as above | https://github.com/pgvector/pgvector (reachable 2026-11-27); https://qdrant.tech/documentation/ (reachable 2026-11-27) |

## NSE / CBK Official Sources

Official pages are indexed for reference. Not scraping. Not a production license. Terms/robots must be re-checked. No paid NSE production data is recommended. NSE "API specification documents" are not proof of public unlicensed data; production data access requires approval. Financial metrics require verified date, unit, denominator, provenance, reporting period, revisions. No trade advice. **Rate limit:** not independently verified unless noted; see PDF/terms; no numeric limit fabricated. **License status:** public page reachable; licensing/redistribution not cleared; verify before production.

| Source | URL | Terms | Rate Limit | License Status |
|--------|-----|-------|------------|----------------|
| Nairobi Securities Exchange homepage | https://www.nse.co.ke/ | NSE terms https://www.nse.co.ke/terms-and-conditions/ (reachable 2026-11-27); no automated scraping recommended; robots https://www.nse.co.ke/robots.txt (reachable 2026-11-27) | Not independently verified; check NSE data policies | Public reachable; not redistribution-cleared; no paid production use recommended |
| NSE listed company announcements | https://www.nse.co.ke/listed-company-announcements/ | NSE terms; issuer documents retain original source/date; no scraping unless allowed; re-check robots | Not independently verified | Public reachable; license not cleared; first-indexed time not publication time |
| NSE corporate actions | https://www.nse.co.ke/corporate-actions/ | NSE terms; no automated access assumed; verify | Not independently verified | Public reachable; license not cleared |
| NSE Data Services | https://www.nse.co.ke/dataservices/ | NSE market data policies; production data approval required | See NSE Market Data Policies PDF; not independently verified | Public reachable; data services may be licensed/paid; not recommended without approval |
| NSE API Specification Documents | https://www.nse.co.ke/dataservices/api-specification-documents/ | FIX 5.0, MITCH/UDP, Drop Copy Gateway, Equities Trading Gateway docs; access/credentials/terms separate; not public unlicensed data | See specifications; not independently verified; production data approval required | Public specification reachable; not production-data license |
| NSE Market Data Policies (PDF) | https://nse.co.ke/dataservices/wp-content/uploads/sites/8/2026/09/NSE_Market_Data_Policies-F.pdf | Read with other NSE documents; production use subject to NSE market data terms | See PDF; not independently verified | Public reachable; not independently summarized; license status not cleared |
| NSE Delayed Data | https://www.nse.co.ke/dataservices/delayed-data/ | Delayed at least 15 minutes per page; updated every minute per page; not live; production data approval required | See page/spec; not independently verified | Public reachable; not production-data license |
| NSE Terms and Conditions | https://www.nse.co.ke/terms-and-conditions/ | Historical data personal/internal per page snippet; re-check full text; no redistribution assumption | Not applicable; no API rate limit verified | Public reachable; not independently legal-reviewed |
| NSE robots.txt | https://www.nse.co.ke/robots.txt | Disallows WP uploads logs, WooCommerce transients, admin, add-to-cart; Yoast allows otherwise; not permission to scrape; check ToS | Not applicable | Public reachable; scraping policy noted; no automated scraping recommended |
| Central Bank of Kenya homepage | https://www.centralbank.go.ke/ | CBK regulations https://www.centralbank.go.ke/regulations-and-licensing/; information security https://www.centralbank.go.ke/information-security-policy-statement/; re-check | Not independently verified; no public API numeric limit verified | Public reachable; not redistribution-cleared |
| CBK monetary policy | https://www.centralbank.go.ke/monetary-policy/ | Official monetary policy; dated key rates; source period must be retained; no investment advice | Not independently verified | Public reachable; license not cleared; no automated scraping |
| CBK new rates | https://www.centralbank.go.ke/new-rates/ | Rates table; reference-period/unit validation required; no invented values | Not independently verified | Public reachable; license not cleared |
| CBK monetary-policy fallback rates table | https://www.centralbank.go.ke/monetary-policy/ | Second dated table used by project fallback; same reference-period/unit validation; not a separate license | Not independently verified | Public reachable; license not cleared |
| CBK foreign exchange rates | https://www.centralbank.go.ke/forex/ | Daily KES exchange rates; source date retained; no predictions | Not independently verified | Public reachable; license not cleared |
| CBK treasury securities | https://www.centralbank.go.ke/securities/ | Treasury bills/bonds; no trade advice; production use re-check terms | Not independently verified | Public reachable; license not cleared |
| CBK treasury bills | https://www.centralbank.go.ke/securities/treasury-bills/ | Official treasury bills; no trade advice | Not independently verified | Public reachable via securities; license not cleared |
| CBK treasury bonds | https://www.centralbank.go.ke/securities/treasury-bonds/ | Official treasury bonds; no trade advice | Not independently verified | Public reachable via securities; license not cleared |
| CBK regulations and licensing | https://www.centralbank.go.ke/regulations-and-licensing/ | Legal/regulatory reference; not legal advice | Not applicable | Public reachable 2026-11-27; not independently legal-reviewed |
| CBK robots.txt | https://www.centralbank.go.ke/robots.txt | Record scraping policy; no scraping unless allowed; re-check ToS | Not applicable | Public reachable 2026-11-27; no automated scraping recommended |
| CBK information security policy statement | https://www.centralbank.go.ke/information-security-policy-statement/ | Security reference; not a license | Not applicable | Public reachable 2026-11-27; license not relevant |

## CMA Official Sources

Capital Markets Authority Kenya. Public pages reachable 2026-11-27. No paid NSE/CMA production data recommended. Not scraping. Terms/robots/license must be re-checked. CMA listing/artwork sources require explicit review; logo coverage is not trade eligibility. **Rate limit:** not independently verified. **License status:** public reachable; not redistribution-cleared; production approval required.

| Source | URL | Terms | Rate Limit | License Status |
|--------|-----|-------|------------|----------------|
| CMA homepage | https://www.cma.or.ke/ | Regulatory source; no automated scraping; re-check terms | Not independently verified | Public reachable; not redistribution-cleared |
| CMA regulatory framework | https://www.cma.or.ke/regulatory-framework/ | Acts/regulations/guidelines/circulars; legal reference; not legal advice; re-check | Not independently verified | Public reachable 2026-11-27; not independently legal-reviewed; transient 500 possible; retry then record |
| CMA publications | https://www.cma.or.ke/publications/ | Statistical bulletins, EASRA, AMERC, soundness, annual reports, notices; source date retained | Not independently verified | Public reachable; license not cleared |
| CM Statistical Bulletin | https://www.cma.or.ke/publications/#bulletin | CMA statistical bulletin; anchor on publications page; verify current PDF; no invented figures | Not independently verified | Public page reachable; specific PDF not independently checked; license not cleared |
| CMA Soundness Report | https://www.cma.or.ke/cma-soundness-report/ | Quarterly capital markets stability indicators; not investment advice; source period retained | Not independently verified | Public reachable 2026-11-27; license not cleared |
| CMA List of Licensees | https://licensees.cma.or.ke/ | Regulatory list; re-check; not trade recommendation | Not independently verified | Public reachable 2026-11-27; license not cleared |
| CMA robots.txt | https://www.cma.or.ke/robots.txt | Record scraping policy; no scraping unless allowed; re-check ToS | Not applicable | Public reachable 2026-11-27; no automated scraping recommended |

## Other Official Macro Sources

| Source | URL | Terms | Rate Limit | License Status |
|--------|-----|-------|------------|----------------|
| Kenya National Bureau of Statistics (KNBS) | https://www.knbs.or.ke/ | Official statistics; source period retained; no invented figures | Not independently verified | Public reachable 2026-11-27; license not cleared; no automated scraping |
| National Treasury Kenya | https://www.treasury.go.ke/ | Official fiscal source; legal reference; no trade advice | Not independently verified | Public reachable 2026-11-27; license not cleared; no automated scraping |

## Code Examples

Verified additive snippets. No hardcoded keys. No feature code wired into app. Re-verify each milestone. `scripts/document-encryption.mjs` in this checkout is not listed as verified: dynamic import exposes no `encrypt`/`decrypt` exports and `AES-256-GCM` is not a WebCrypto algorithm name; Agent 7 did not modify it. Use verified docs snippet instead; report conflict.

| Purpose | Language | Snippet Location | Verified Date |
|---------|----------|------------------|---------------|
| AES-256-GCM encryption (client-side; server receives ciphertext only; no key on server; no hardcoded key; 32-byte key; 12-byte nonce; v1 prefix; WebCrypto `AES-GCM` with 256-bit key) | JavaScript ESM (Node 18+/browser WebCrypto) | `docs/snippets/AES256GCM.mjs`; external reference https://developer.apple.com/documentation/cryptokit/aes/gcm (reachable 2026-11-27); not relying on `scripts/document-encryption.mjs` | 2026-11-27; verified `node --input-type=module` encrypt→decrypt roundtrip; no app integration; no VoiceOver test; no key-management audit |
| Keychain storage (device-only, accessible when unlocked; no plaintext in app groups; no keys in logs; account-scoped service; SecItem add/delete/read) | Swift | `ios/ZiidiAssist/Security/KeychainStore.swift`; session keychain in `ios/ZiidiAssist/Connection.swift`; external https://developer.apple.com/documentation/security/keychain-services (reachable 2026-11-27) | 2026-11-27; `swiftc -typecheck ios/ZiidiAssist/Security/KeychainStore.swift` passed; runtime iPhone VoiceOver not verified; target membership not verified |
| Vector search (vendor-neutral `VectorAdapter`; `LocalVectorAdapter`; `PgVectorAdapter`; `QdrantVectorAdapter`; `LocalHashingEmbeddingAdapter`; public+own-account only; no private without explicit consent+encryption; provenance; explicit states) | JavaScript + SQL | `scripts/vector-adapter.js`; `migrations/pgvector/0001_vector_search.sql`; `docs/INTERFACES.md`; pgvector https://github.com/pgvector/pgvector; Qdrant https://qdrant.tech/documentation/ | 2026-11-27; local `LocalVectorAdapter` index/search smoke passed; pgvector schema not executed against Postgres; Qdrant not launched; no cross-account physical test |
| Document parsing (`normalizeFixture`; validates object/array; filters invalid facts; preserves unit, denominator, period, status, citation, source; no invented values; `GET`-only document endpoints; no OCR claim) | JavaScript | `scripts/document-desk.js#normalizeFixture`; `scripts/document-desk.js#handle`; `migrations/0004_investor_documents.sql`; `public/data/document-desk.json`; `test/document-desk.test.mjs` | 2026-11-27; `normalizeFixture` smoke passed; repository `node --test test/document-desk.test.mjs` previously reported in docs; not re-run full suite in this milestone; PDF OCR not verified (`needs_ocr_unavailable` in vector pipeline; no OCR implementation claimed) |
| Privacy masking (`.redacted(.placeholder)`, `accessibilityLabel("Hidden in privacy mode")`, `privacyMode`, `financialPrivacyMasked`; no financial value in share; no private data in public indexes) | Swift | `ios/ZiidiAssist/DesignSystem.swift`; `ios/ZiidiAssist/DocumentDesk.swift`; `docs/DESIGN_SYSTEM.md`; `docs/COORDINATION.md` | 2026-11-27; `swiftc -typecheck ios/ZiidiAssist/DesignSystem.swift` passed; no VoiceOver/accessibility-value clearing verified; `docs/COORDINATION.md` C-010 notes no `.accessibilityValue` clearing in source; physical privacy test not performed |

## Legal & Compliance Index

- NSE: terms https://www.nse.co.ke/terms-and-conditions/ ; robots https://www.nse.co.ke/robots.txt ; data services https://www.nse.co.ke/dataservices/ ; API specs https://www.nse.co.ke/dataservices/api-specification-documents/ ; market data policies https://nse.co.ke/dataservices/wp-content/uploads/sites/8/2026/09/NSE_Market_Data_Policies-F.pdf . No production scraping or redistribution without approval. No paid NSE production licensing recommended. No automated access against robots/ToS.
- CBK: regulations https://www.centralbank.go.ke/regulations-and-licensing/ ; robots https://www.centralbank.go.ke/robots.txt ; information security https://www.centralbank.go.ke/information-security-policy-statement/ . Not legal advice. No automated scraping unless allowed. License not cleared.
- CMA: regulatory framework https://www.cma.or.ke/regulatory-framework/ ; robots https://www.cma.or.ke/robots.txt ; licensees https://licensees.cma.or.ke/ ; publications https://www.cma.or.ke/publications/ . Not legal advice. No automated scraping unless allowed. License not cleared.
- Robots/scraping: re-check `robots.txt` and terms each milestone. `robots.txt` not permission to scrape. Do not index or recommend pages whose ToS prohibit automated access. This index only checks reachability.
- Licensing boundaries: public reachable != licensed. Synthetic/sample data must be labeled. Sample != curated. Missing/estimated/stale != reported. No financial metric without verified date, unit, denominator, provenance, period. No trade advice.
- Approval gates: paid infrastructure (AGENTS.md); paid Cloudflare (hard veto); production NSE/CMA data; scraping; hosted inference; private document hosting; private embeddings; migration production; account-level zero-billing proof; security/legal review. No paid infrastructure without explicit approval. No Cloudflare R2/Vectorize/paid Workers AI.
- Private documents: explicit per-upload consent; client-side encryption; account-scoped access; no server plaintext; no key leakage; no cross-account reads; no private hosted inference without separate authorization; no private indexing without explicit authorized account-scoped flow; no private data in public indexes; VoiceOver privacy verification required.
- Existing repo conflicts: `docs/COORDINATION.md` records no verified `DocumentStorage`, no encryption contract, no private upload/consent, no account-scope evidence, no `migrations/0005_private_documents.sql`, concurrent `migrations/0006_private_documents.sql` present but not reviewed/executed by Agent 7, no physical VoiceOver privacy test, no accessibility-value clearing, no `AIAdapter`/`BriefingResult` signoff, no provider account zero-billing proof, `docs/INTERFACES.md` additive not signed freeze. `scripts/document-encryption.mjs` currently not working as an ESM module; not claimed verified. `docs/INTERFACES.md` references `scripts/vector-adapter.js` (present) and `scripts/document-indexer.js` (present; not independently verified by Agent 7). No feature code changed by Agent 7.

## Security & Encryption Resources

- Encryption-at-rest: use client-side encryption before any hosted storage; encrypted-at-rest provider is defense-in-depth, not sufficient; no plaintext on server; no private data in public indexes. No resource recommending plaintext private uploads.
- Key management: per-user derived key material; 32-byte AES-256-GCM key; 12-byte random nonce; never reuse nonce with key; key in Keychain/secret store; not in repo; not in logs/VoiceOver; server never receives key; rotation/recovery out of scope; no hardcoded keys.
- TLS: HTTPS required for APIs; no downgrade; no HTTP for secrets; no redirects to untrusted hosts; no credentials in URLs; no API key in native code or client-returned fields; server-side provider keys only.
- Account scoping: `userId` from authenticated session; `user_id IS NULL` public; `user_id = ?` exact private; no caller-selected scope; no cross-account reads/snippets/metadata/content hash/vector/source/deletion; public+own-account only; no sample private; no public indexing of private.
- iOS Keychain: `kSecClassGenericPassword`, `kSecAttrAccessibleWhenUnlockedThisDeviceOnly`, `kSecAttrService`, `kSecAttrAccount`, no `kSecAttrSynchronizable`, no App Group secret sharing unless reviewed; `KeychainStore` in `ios/ZiidiAssist/Security/KeychainStore.swift`. No VoiceOver key leakage.
- WebCrypto/CryptoKit: `docs/snippets/AES256GCM.mjs`; `scripts/document-encryption.mjs` not verified; Apple CryptoKit AES.GCM https://developer.apple.com/documentation/cryptokit/aes/gcm (reachable 2026-11-27); Keychain Services https://developer.apple.com/documentation/security/keychain-services (reachable 2026-11-27).
- Privacy masking: `financialPrivacyMasked`; `.redacted`; no financial value in share; no key/plaintext in VoiceOver; physical VoiceOver not verified; `docs/COORDINATION.md` C-010.
- Vector security: `migrations/pgvector/0001_vector_search.sql`; `scripts/vector-adapter.js`; no embeddings returned to native; no private embedding to provider without explicit authorized account-scoped flow; no Cloudflare Vectorize.
- Project hard rules: `docs/COORDINATION.md`; `docs/INTERFACES.md`; `AGENTS.md`; no paid infrastructure; no provider preference; no feature code.

## API Specification Index

| API | Endpoint / Spec | Auth | Rate Limit | Terms / License |
|-----|-----------------|------|------------|-----------------|
| NSE Data Services | https://www.nse.co.ke/dataservices/ ; https://www.nse.co.ke/dataservices/api-specification-documents/ | Specific access/credentials per NSE; not provided; server-side if used | See PDF; not independently verified | NSE terms + market data policies; production approval required |
| NSE FIX 5.0 Equities Trading Gateway | NSE API Specification Documents | NSE-issued credentials; no keys committed | See spec; not independently verified | NSE market data/terms; not public unlicensed |
| NSE Equities Market Data Feed (MITCH/UDP) | NSE API Specification Documents | NSE-issued credentials; no keys committed | See spec; not independently verified | NSE market data/terms; not public unlicensed |
| NSE Drop Copy Gateway | NSE API Specification Documents | NSE-issued credentials; no keys committed | See spec; not independently verified | NSE market data/terms; not public unlicensed |
| CBK data pages | No public API numeric contract verified; `https://www.centralbank.go.ke/new-rates/` ; `https://www.centralbank.go.ke/monetary-policy/` ; `https://www.centralbank.go.ke/forex/` | No CBK API key used; no production credentials; no scraping without approval | Not independently verified; no numeric public API limit found | CBK regulations; license not cleared; no production scraping |
| CMA data pages | No public API numeric contract verified; `https://www.cma.or.ke/publications/` ; `https://www.cma.or.ke/cma-soundness-report/` | No CMA API key used; no production credentials; no scraping without approval | Not independently verified | CMA regulatory framework; license not cleared; no production scraping |
| Groq OpenAI-compatible | `https://api.groq.com/openai/v1` ; `/chat/completions` ; provider docs https://console.groq.com/docs | Bearer API key server-side; no native key; no private inference without authorization | Not independently verified; provider docs | Free tier status not independently verified; no paid recommendation |
| Together AI OpenAI-compatible | `https://api.together.xyz/v1` ; provider docs https://docs.together.ai/ | Bearer API key server-side; no native key; no private inference without authorization | Not independently verified; provider docs | Free tier status not independently verified; no paid recommendation |
| OpenRouter | `https://openrouter.ai/api/v1` ; provider docs https://openrouter.ai/docs | Bearer API key server-side; no native key; no private inference without authorization | Not independently verified; provider docs | Free tier/free model status not independently verified; no paid recommendation |
| pgvector | SQL `migrations/pgvector/0001_vector_search.sql`; injected `query(sql,params)`; `CREATE EXTENSION vector` requires DB admin | Postgres auth server-side; no cross-account; exact `user_id`; no provider key hardcoded | No provider rate limit; DB limits; not independently measured | Self-hosted no provider fee; no paid recommendation |
| Qdrant self-hosted | REST `/collections`, `/points`, `/points/search`, `/points/delete`; docs https://qdrant.tech/documentation/ | `api-key` server-side only; exact `user_id` filter; no native key | Operator-enforced; no provider rate limit; not independently measured | Self-hosted no provider fee; no paid recommendation |
| Supabase Storage | `https://<project-ref>.supabase.co/storage/v1` template; docs https://supabase.com/docs/guides/storage | Project API key server-side; user JWT + RLS; service key server-only; no hardcoded key | Free tier numeric not verified; no paid recommendation | Supabase pricing; production license/approval; no billing recommendation |
| Backblaze B2 | `https://api.backblazeb2.com/`; S3-compatible per account; docs https://www.backblaze.com/cloud-storage | B2 application key server-side; S3 keys server-side; no hardcoded key | Free tier numeric not verified; no paid recommendation | Backblaze pricing; production license/approval; no billing recommendation |

## Project-Internal References

- `AGENTS.md`: read ten records; branch/diff inspection; preserve staged/unstaged; no credentials; no build output; no device identifiers; no signing identities; no account data; update records; exact verification; unresolved failures; next executable step; no destructive production; no paid infrastructure without approval; iPhone primary; financial provenance; VoiceOver privacy.
- Ten records listed in `docs/IMPLEMENTATION_STATUS.md`: `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/PRODUCT_VISION.md`, `docs/DESIGN_SYSTEM.md`, `docs/IMPLEMENTATION_STATUS.md`, `docs/API_CONTRACTS.md`, `docs/FINANCIAL_METHODOLOGY.md`, `docs/TEST_REPORT.md`, `docs/DEVICE_DEPLOYMENT.md`, `docs/DECISIONS.md`.
- `docs/COORDINATION.md`: hard rules, ownership, conflicts, unresolved register; `docs/INTERFACES.md`: additive shared vector/research interfaces; `docs/AGENT-STATUS.md`: observational not signed evidence.
- Document Desk: `ios/ZiidiAssist/DocumentDesk.swift`, `ios/ZiidiAssist/DocumentDeskStore`, `scripts/document-desk.js`, `migrations/0004_investor_documents.sql`, `public/data/document-desk.json`, `docs/API_CONTRACTS.md`.
- Encryption/private docs: `scripts/document-encryption.mjs` (not verified), `scripts/document-storage.mjs` (present; not reviewed by Agent 7), `ios/ZiidiAssist/DocumentStorage.swift`, `ios/ZiidiAssist/DocumentConsentView.swift`, `ios/ZiidiAssist/DocumentUploadView.swift`, `docs/snippets/AES256GCM.mjs`.
- Vector: `scripts/vector-adapter.js`, `migrations/pgvector/0001_vector_search.sql`, `docs/INTERFACES.md`; `scripts/document-indexer.js` present; not independently verified; `scripts/vector-adapter.js` present.
- AI: `scripts/ai-adapter.js`, `scripts/briefing-engine.js`, `central-intelligence/team.mjs`, `central-intelligence/wrangler.toml` `CENTRAL_AI_ENABLED="0"`; provider-specific model IDs in existing code are conflicts; not a zero-billing proof; no paid Workers AI recommended.
- Search index: `docs/SEARCH-INDEX.md`; generated from current working tree; includes untracked additive files; no build output; no `dist/`; no `.wrangler/`; no `node_modules/`; no `.DS_Store`; no credentials.

## Freshness Checks

- Date checked: 2026-11-27.
- Re-check every milestone: external URL reachability; robots.txt; ToS/license; provider free tier numeric limits; provider model names; rate limits; CMA/CBK/NSE publication dates; `docs/INTERFACES.md` consistency; `docs/COORDINATION.md` conflicts; no paid service; no Cloudflare billing; no credentials; code snippets compile/roundtrip; tests; privacy/VoiceOver; account scope; `scripts/document-encryption.mjs` status; `scripts/vector-adapter.js` status; `migrations/pgvector` presence.
- No external URL in this file is listed without a reachability check on 2026-11-27 unless marked "not checked", "template", "not called", "not independently verified", "root not a public page", or "not present". Known `scripts/document-indexer.js` is present in this checkout; Agent 7 did not modify it and did not independently run its full pipeline. Known `scripts/document-encryption.mjs` is marked not verified, not a recommendation.
- No numeric free-tier quota, rate limit, provider model, or current license is fabricated. Unknown is explicit. No paid tier is recommended. No Cloudflare billing service is recommended.
