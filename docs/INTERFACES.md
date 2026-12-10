# Shared interfaces — Ziidi Assist backend storage, encryption and evidence

Status: Draft for Agent 1 sign-off · Date: 2026-11-27 · Branch: `ios/portfolio-replay`

This document is the coordination contract between the four agents of the Ziidi Assist Research Lab & Document Desk overhaul. Agents 2 (native iOS), 3 (AI adapter) and 4 (vector search) must agree on the signatures below before their implementations land. Agent 9 owns checkpoint sign-off.

## Absolute constraint

Zero Cloudflare billing whatsoever. No R2, no Vectorize, no paid Workers AI. Every service runs on a free tier or is self-hosted. If a free tier fills up, another free provider is swapped in through the abstraction layer. The app never enters billing.

## Storage abstraction

### Swift protocol — `DocumentStorage`

Native app side (pure Swift, no vendor SDK). Implemented by `ServerDocumentStorage` through injectable handlers, selected at runtime by `DocumentStorageFactory`.

```swift
public protocol DocumentStorage {
    func storeDocument(userId: String, encryptedBytes: Data, metadata: DocumentMetadata) async throws -> String
    func retrieveDocument(userId: String, documentId: String) async throws -> Data
    func deleteDocument(userId: String, documentId: String) async throws
}
```

### Backend interface — `createDocumentStorage`

Worker / Node side. The backend keeps its own storage abstraction so the object-store provider can be swapped without touching routes or clients.

```js
createDocumentStorage({ backend, namespace, KV, bucket, fetchImpl })
// backend: "memory" | "kv" | "s3"
// returns { backend, store(userId, documentId, encryptedBytes, metadata), retrieve(userId, documentId), remove(userId, documentId) }
```

- `backend: "memory"` — in-process store for local development and tests (Node server / Worker isolate).
- `backend: "kv"` — Cloudflare Workers KV under the free tier; key prefix `ziidi:documents:${userId}/${documentId}`.
- `backend: "s3"` — S3-compatible free provider (Backblaze B2, Supabase Storage, self-hosted MinIO). Configured by `S3_*` environment bindings; swap path is environment plus implementation swap, never route or client change.

Storage keys are always namespaced by user: `${namespace}:${userId}/${documentId}`. Cross-account keys can never collide because the user segment is part of the key.

### Provider swap

- Backend swap: change `DOCUMENT_STORAGE_BACKEND` (and S3 bindings when moving to an S3-compatible provider). Routes and handlers are provider agnostic.
- Native swap: replace the `DocumentStorage` conformer passed into the app layer (for example `ServerDocumentStorage` for the hosted provider, or a local/self-hosted variant). Native code depends only on the protocol; no vendor SDK and no provider name appears in app code.

## Private document endpoints

Base path: `/api/v1/private/documents`. Wired into the existing Worker and Node `/api/v1/documents*` route families by prefix.

| Method | Path | Contract |
| --- | --- | --- |
| POST | `/api/v1/private/documents` | Store an encrypted private document. Requires session, `consent === true`, valid `sourceType`, base64 `encryptedBytes`. Returns `{ documentId, encryptionKeyId, status }`. |
| GET | `/api/v1/private/documents` | List the session user's private documents. Every row filtered by `user_id = session user`. |
| GET | `/api/v1/private/documents/{id}` | Retrieve the ciphertext for the session user's document. Returns `{ document, encryptedBytes }` or `404`. |
| DELETE | `/api/v1/private/documents/{id}` | Delete the session user's document and its facts. Returns `{ ok: true }` or `404`. |

Consent contract: the client sends `consent: true` only after the user opts in through the upload consent flow implemented by Agent 2. The server rejects any store without explicit consent with `400`. Server-side, consent is recorded via the `documents.status` metadata transition (`uploaded` → `processed` / `error`).

## DocumentMetadata

```swift
struct DocumentMetadata {
    let documentId: String
    let userId: String
    let sourceType: String        // "broker_statement", "performance_report", "contract_note", ...
    let uploadedAt: Date
    let status: String            // "uploaded", "processed", "error"
    let encryptionKeyId: String  // reference only — never the key material
}
```

Server metadata columns mirror this in the private documents table (migration `0006_private_documents.sql`).

## Encryption contract

- Client-side AES-256-GCM before any byte leaves the device.
- Key: 256-bit key generated per user account context and held in the iOS Keychain (service `com.ziidiassist.portfolio`, account `document-encryption-<userId>`). Never sent to the server.
- Sealed blob format: `nonce (12 bytes) || ciphertext (AES-256-GCM ciphertext including auth tag)`.
- The server stores base64 ciphertext and the `encryption_key_id` reference only. It never sees plaintext and never holds key material.
- If the server is compromised, the attacker sees ciphertext only.

## AI evidence contract (shared with Agent 3)

```ts
{
  evidenceId: String
  sourceUrl: String?
  publishedAt: String?
  periodFrom: String?
  periodTo: String?
  currency: String?
  unit: String?
  denominator: String?
  value: Double?
  status: String   // "sample" | "missing" | "estimated" | "stale" | "curated"
  citation: String
}
```

The `status` vocabulary is shared with the financial methodology records: sample (synthetic/curated fixture), missing (no data), estimated (derived/lower confidence), stale (outside freshness window), curated (human-reviewed). The private ingestion layer persists facts through the same status vocabulary.

## Database schema (additive migration)

Migration `migrations/0006_private_documents.sql` adds the user-scoped private document layer:

- `documents`
- `private_document_facts` (user-scoped facts keyed by document)
- `private_ingestion_runs` (per-user ingestion runs)

Every document query filters `WHERE user_id = ?`. Cross-account reads are impossible at the database and storage layers.

## Verification contract

Agent 1 must keep passing:

- Storage round-trip through each backend.
- Encryption round trip, tamper detection, key-size validation.
- Cross-account denial (user B cannot retrieve or delete user A's document).
- Provider swap simulation (memory → s3 via fake S3 transport) without route or client changes.

## Open items

- Live free-provider deployment credentials (Supabase Storage or Backblaze B2) remain with the user; default backend today is the free Cloudflare Workers KV tier with S3-compatible swap.
- Physical device encryption acceptance is recorded by Agent 2; backend contract above is the authority.

## Agent 5 verification (additive · 2026-11-27 · observed state)

Agent 5 owns this document and curates it; nothing here overrides code. This section is additive; prior sections are left unchanged. **Method:** inspect working tree (`git ls-files`, `git status`, file reads, `grep`); run `npm test`, `git diff --check`, `plutil -lint`, and my scaffolding (`scripts/verify-interfaces.sh`, `scripts/run-integration-smoke.sh`, `scripts/verify-fixtures.mjs`). **Timestamp:** 2026-11-27. **Scope caveat:** a heavily concurrent working tree; several sections above and several artifacts below are UNTRACKED work-in-progress by other agents. Presence in prose, or an untracked file, is not evidence of a passing build, committed state, or verified workflow. A source change, a successful build, a physical launch, and a verified user workflow are four different observations (AGENTS.md).

### Claims above vs. actual committed tree (findings; routed to owners, not silently changed)

Agent 1 (DocumentStorage / encryption / metadata):
- `DocumentStorage` protocol now exists in `ios/ZiidiAssist/DocumentStorage.swift` (`storeDocument(userId:encryptedBytes:metadata:)`, `retrieveDocument(userId:documentId:)`, `deleteDocument(userId:documentId:)`, `DocumentMetadata`, `DocumentStorageError`). VERIFIED-IN-SOURCE; target membership, callers, build, privacy and tests NOT verified by me.
- Prose names `ServerDocumentStorage` + `DocumentStorageFactory`, but no such symbols exist. The only conformer observed is `FileManagerDocumentStorage` (local per-user folder; `DocumentUserId.shared.current`). Finding for Agent 1/Agent 6: prose name vs code mismatch; nothing enabling a hosted provider is wired.
- Backend `createDocumentStorage` exists in `scripts/document-storage.mjs` (`memory` | `kv` | `s3`; injected KV / S3-compatible; per-user `${namespace}:${userId}/${documentId}` keys; no route or client change for swap). Observed; NOT wired into `worker.mjs` / `server.js`; not built/tested by me.
- Zero-billing conflict: section above says Cloudflare Workers KV free tier + S3-compatible (Backblaze B2 / Supabase Storage / MinIO). Constraint is **zero Cloudflare billing whatsoever; no R2, no Vectorize, no paid Workers AI; no provider preference**. KV/D1/Workers themselves are existing infrastructure (not enabled by Agent 5), but "free tier" is not "zero billing." Finding for Agent 1 + Agent 6. Agent 5 enables nothing.
- Encryption: `scripts/document-encryption.mjs` AES-256-GCM, 256-bit key, 12-byte nonce, sealed `v1:base64(nonce||ciphertext+tag)`, key never sent/stored; native CryptoKit AES-256-GCM parity claimed. Observed; NOT independently verified (no tamper/round-trip run by me on this revision). Keychain service `com.ziidiassist.portfolio`, `kSecAttrAccessibleWhenUnlockedThisDeviceOnly` (`ios/ZiidiAssist/Security/KeychainStore.swift`, untracked, target membership unverified). The `document-encryption-<userId>` key account in prose not found in code.
- Metadata schema: migration `migrations/0004_investor_documents.sql` committed (public issuer evidence `investor_documents` + `document_facts` + `document_sources` + `document_briefings` + `document_comparisons` + `ingestion_runs`). Private layer references migration `migrations/0006_private_documents.sql` and tables `documents`, `private_document_facts`, `private_ingestion_runs`, but **no `migrations/0006*.sql` file exists**. Finding for Agent 1. `migrations/pgvector/0001_vector_search.sql` exists (untracked); Cloudflare not enabled; not applied/verified.
- `documentId` (Document Desk `investor_documents.id`, `documentIds`, `documentId`) vs `evidenceId` (this doc §AI evidence contract; Central `sourceIds` -> integer re-id in `team.mjs`). Consistency rule enforced by my shared fixtures + `scripts/verify-fixtures.mjs`: `evidenceId == documentId`; briefing `documentIds`/`evidenceIds` resolve to `document-metadata.json#id`. Harmonize naming in `docs/INTERFACES.md` (owner Agent 1 + Agent 3).

Agent 2 (upload UI / consent / financialPrivacyMasked):
- `financialPrivacyMasked` is real: `ios/ZiidiAssist/DesignSystem.swift` `FinancialPrivacyMask`, `privacyMode`, `.redacted(reason: .placeholder)`, `.accessibilityLabel("Hidden in privacy mode")`. Used on numeric facts/totals/comparisons in `DocumentDesk.swift`. VERIFIED-IN-SOURCE; VoiceOver + privacy-mode behavior NOT verified on device by me; physical VoiceOver acceptance remains OPEN (docs/DESIGN_SYSTEM.md "Confirm privacy masking suppresses the accessibility value"). Financial values must be masked in BOTH visible UI and VoiceOver under privacy mode; status never colour-only; explicit sample/missing/estimated/stale labels.
- Consent: existing consent patterns require `consent === true` server-side (M-Pesa `/api/mpesa/import`, `body.consent !== true` -> 400 in `server.js` + `worker.mjs`; private document `handlePrivateDocuments` -> 400 without `consent === true`; deletion requires `confirm === true`). **No Agent-5 upload UI is built; no private upload without explicit user consent + client-side encryption + account-scoped access.** The concurrent Agent-2 private upload consent dialog contract is untracked and unverified; I did not find its published signature in committed code. Owner Agent 2.
- `financialPrivacyMasked` usage contract owner Agent 2; consistent with `docs/DESIGN_SYSTEM.md` §Document Desk.

Agent 3 (AIAdapter / BriefingResult / prompt versioning):
- No type named `AIAdapter`, no `BriefingResult`, no prompt versioning in committed code. Current seams: account `/api/insights` -> `generateAnswer` (gated `aiEnabled` -> `app_meta.workers_ai_free_plan="enabled"` AND `env.AI`, default OFF; 503 otherwise); public Central `POST /v1/answer` + `GET /v1/analysis[/{ticker}]`; `central-intelligence/team.mjs` `runTeamBrief`/`answerWithTeam` calling `env.AI.run(modelId,...)`. Models in `team.mjs` (`@cf/...`, GPT-OSS 20B / Llama 4 Scout / Gemma 4 26B); production `CENTRAL_AI_ENABLED="0"`; deterministic evidence-only fallback; `validateBrief` rejects unknown `sourceIds`. The public answer path also applies a narrow lexical/amount heuristic to primary and counterpoint outputs: selected advice/target phrases and KES amounts not found in cited title/excerpt text are rejected. This does not prove semantic source support; alternate wording, non-KES or unlabeled quantities, and unsupported factual text can still pass.
- Zero-billing + vendor-neutral finding for Agent 3: `env.AI` (Cloudflare Workers AI) is called directly; NOT a vendor-agnostic `AIAdapter`. No paid inference is enabled in committed config; nothing I added enables it. Recommend Agent 3 wrap model access in a provider-agnostic adapter + versioned prompts; keep free/deterministic fallback as default.
- BriefingResult shape (two real analogs; no single `BriefingResult` type in repo): (a) Document Desk `Briefing` `{id,scope,asOf,status,items:[{id,kind,headline,detail,documentIds,publishedAt,freshness}],...}` (`migrations/0004`, `scripts/document-desk.js`, Swift `BriefingResponse`); (b) Central team `Brief` `{status:'evidence-only'|'unavailable',generatedAt,thesis,transmission,counterpoint,nextCheck,points:[{text,sourceIds,citations}]}` + citations `{title,source,url,documentId?,evidenceId?,observedAt,dateBasis,evidenceType,sourceStatus,excerpt}`. Shared fixture `test/fixtures/briefing-result.json` + mock `test/mocks/mock-ai.js` match these. Conservative tone; no trade advice/predictions/urgency.
- `evidenceId == documentId`. Owner Agent 3 confirm against `evidenceId` (this doc) vs actual `documentIds`/`sourceIds`.

Agent 4 (VectorAdapter / SearchResult / research shell):
- `VectorAdapter` + `SearchResult` now present in `scripts/vector-adapter.js` (untracked, concurrent; NOT verified by me): methods `indexDocument`, `searchDocuments(query,userId,limit)`, `deleteDocument`, `deletePrivateDocument`, `...`; `SearchProvenance` fields. `scripts/document-indexer.js`, `scripts/research-shell.js`, `migrations/pgvector/0001_vector_search.sql` (untracked). Not wired to routes; no Cloudflare Vectorize/R2/paid infra; not built/tested by me.
- Claimed research-shell endpoints `/api/v1/research-edition`, `/api/v1/research/library`, `/api/v1/search/documents`: `scripts/research-shell.js` exists (untracked) but NOT wired into `worker.mjs`/`server.js`. Actual committed `GET /api/v1/research` + `POST /api/v1/research/{tool}` catalog `{tool,fields}` (no shadowing `library` reservation in committed code). Actual committed document search endpoints `/api/v1/documents*` + `/api/v1/briefings*` + `/api/v1/comparisons*`. Finding for Agent 4; owner confirm before consumers build against shell routes.
- Account scoping in committed Document Desk is session-auth + read-only allowlisted GET, but D1 `investor_documents` has no per-user column (public issuer evidence); API text "account-scoped server-side" means authenticated-session requirement, not per-account data partition. Private uploads (if landed) must be per-account (`user_id = ?`, public `user_id IS NULL`). Finding.
- No paid vector provider; deterministic local embeddings; embeddings never returned; private content never sent to a provider without explicit consent + client-side encryption + account scope.

### Status vocabulary conflict (flag; owner Agent 1/4 + Agent 6)
This doc §AI evidence + vector says `"sample" | "missing" | "estimated" | "stale" | "curated"`. Committed code uses `sample`, `unavailable`, `curated`, `retained`, `stale`, `estimated`, `sourceStatus`, `provider-unconfigured`, `awaiting update`, and `null`. AGENTS.md requires explicit `sample`, `missing`, `estimated`, `stale`. My scaffolding uses `sample` + `unavailable` (matching committed code) and invents nothing. Recommend one canonical set + mapping; not silently rewritten here.

### Agent 5 cross-cutting consistency rules (applies to all four; no new protocols)
- One identity: `documentId` == `evidenceId` == `investor_documents.id` == `documents.id` (private) == `SearchResult.documentId`. Briefings reference via `documentIds`; Central briefs via `sourceIds` -> integer re-id `id=index+1` -> `citations`. Agent-3 evidence id must match Agent-1 document id; Agent-4 `SearchResult` must carry fields Agent-3 needs for citation (`documentId`, `sourceUrl`, `publishedAt`, `periodFrom`, `periodTo`, `currency`, `unit`, `denominator`, `status`, `citation`, provenance).
- Financial integrity: verify date, unit, denominator, provenance of every metric; matching period+currency+unit+denominator+evidence-state for comparisons; never invent values/periods; missing/estimated/stale explicit; private data scoped to account.
- Privacy/security invariant (all agents): client-side encryption + explicit user consent + account-scoped access for private uploads; never log keys or plaintext; financial values masked in UI + VoiceOver under privacy mode; no private data in public indexes/fixtures/logs.
- Zero Cloudflare billing; no R2/Vectorize/paid Workers AI; production model flag off; no provider preference; provider swap without rewriting logic. (Scan enforced by `scripts/verify-fixtures.mjs`.)
- Read-only, evidence-cited, conservative: no trade advice, no predictions, no urgency, no celebration.
- Additive only: nothing overwritten; concurrent untracked work preserved; no Agent 1–4 core file modified by Agent 5; no feature domain built.

### Agent 5 cross-agent dependency matrix (2026-11-27; see note on concurrency)
| Blocked party | Blocked on | Interface (published?) | Status (observed) | Next |
| --- | --- | --- | --- | --- |
| Agent 2 | Agent 1 `DocumentStorage` + encryption contract + metadata schema | `DocumentStorage.swift` + `scripts/document-storage.mjs` + `scripts/document-encryption.mjs` + `docs/INTERFACES.md` | Partial; untracked; migration 0006 + `ServerDocumentStorage`/`DocumentStorageFactory` not in tree | Agent 1 commit + migration; verify target membership/build/tests; then Agent 2 consent UI |
| Agent 2 | own consent dialog contract + `financialPrivacyMasked` | `financialPrivacyMasked` real; consent patterns exist (M-Pesa + private `consent===true`) | `financialPrivacyMasked` verified-in-source; consent dialog unpublished/untracked | Agent 2 publish consent contract; physical VoiceOver acceptance |
| Agent 3 | vendor-neutral `AIAdapter` + `BriefingResult` + prompt versioning | not in committed code; seam `env.AI`/`answer`; `Briefing`+`Brief` analogs | No `AIAdapter`/`BriefingResult`/versioning; AI off | Agent 3 publish adapter + schema + `promptVersion`; keep free fallback; confirm evidenceId==documentId |
| Agent 4 | `VectorAdapter` + `SearchResult` + research-shell endpoints | `scripts/vector-adapter.js`, `scripts/research-shell.js`, pgvector (untracked) | Partial; not wired; route names in prose vs committed `/api/v1/research*`,`/api/v1/documents*` | Agent 4 commit + wire + test; confirm no paid infra; schema for citation fields |
| Agent 4 | evidence for Agent 3 citation fields | `SearchResult` provenance vs `team.mjs` citation fields | reconcile | Agent 3 + Agent 4 agree field set |
| Agent 5 (this) | shared fixtures + mocks + verification scaffolding + docs sync | delivered (below) | delivered; see verification | re-run `scripts/verify-interfaces.sh` before any milestone claim |
| Agent 6 (Coordinator) | conflict resolution + approval gates | `docs/INTERFACES.md` + `docs/COORDINATION-CHECKPOINTS.md` | open findings listed above | route owner confirmations; paid-infra + private-upload approvals are user-gated |
| Agent 1–4 | **no** paid infrastructure; no provider SDKs; no secrets | n/a | verified: no R2/Vectorize/paid Workers AI enabled; AI flag off; no keys in repo | re-scan in `scripts/verify-fixtures.mjs` each run |
Daily update: re-run `scripts/verify-interfaces.sh`; re-check `git status` for concurrent work; re-stamp this matrix. Concurrent agents on `ios/portfolio-replay` are actively modifying the tree; "blocked on" reflects observed snapshots, not a lock.

### Agent 5 shared scaffolding (additive; nothing overwritten)
- Fixtures (synthetic; no private data; explicit statuses; validated): `test/fixtures/document-metadata.json`, `test/fixtures/evidence-bundle.json`, `test/fixtures/briefing-result.json`.
- Mocks (test-only; no provider SDKs; no keys; no network; account-scoped; consent+encryption enforced in `mock-storage`; `mock-ai` mirrors `validateBrief`; `mock-vector` mirrors scope rules; NOT published protocols; NOT to be used for production): `test/mocks/mock-storage.js`, `test/mocks/mock-ai.js`, `test/mocks/mock-vector.js`.
- Verification: `scripts/verify-interfaces.sh` (full Node suite + `git diff --check` unstaged+staged + `plutil -lint project.pbxproj` + fixture/interface/zero-billing validation + smoke; runs every check; non-zero on any failure), `scripts/run-integration-smoke.sh`, `scripts/verify-fixtures.mjs`, `test/integration-smoke.test.js`.
- Smoke chain on synthetic data only: **upload -> encrypt -> store -> search -> summarize -> display**, asserting no plaintext/key/secret/cross-account leakage; static checks that real `financialPrivacyMasked` + Keychain + consent + zero-billing invariants exist in committed source; physical VoiceOver/build NOT performed here.

### Mock implementations vs real agent implementations
Per instructions, mocks must pass against real implementations. Real implementations are partial/concurrent/untracked, so **"pass against real agent implementations" is NOT RUN.** Agent 5's mocks are stand-ins matching observed shapes; conformance testing against committed Agent 1–4 implementations is an open dependency (matrix above).

### Agent 5 exact verification performed (2026-11-27)
Baseline BEFORE my changes: `npm test` -> Node v24.22.3 recorded in docs; locally Node v26.13.1, 156/156 passed; `git diff --check` clean; `plutil -lint ios/ZiidiAssist.xcodeproj/project.pbxproj` OK.
AFTER my additive changes (this session): `bash scripts/run-integration-smoke.sh` -> 4/4 passed; `node scripts/verify-fixtures.mjs` -> OK; `node --version` v26.13.1; `plutil -lint ...project.pbxproj` -> OK; `git diff --check` (unstaged+staged) clean.
`npm test` (full suite incl. my tests + concurrent untracked tests): **191 passed / 3 failed**, `tests 194`. The 3 failures are all in concurrent untracked `test/intelligence-growth.test.mjs` against concurrent untracked `scripts/intelligence-growth.js` (`advice vocabulary...`, `scoreConfidence...`, `freshnessFor...`); NOT my artifacts; NOT modified by me. On my artifacts + committed tree (excluding concurrent untracked), my 4 smoke tests + full committed suite passed at baseline 156/156. No Xcode build, no physical VoiceOver, no production scan of private data beyond fixture/source checks were performed here; **Xcode build NOT RUN, physical acceptance NOT RUN** in this Agent-5 verification.

## Agent 4 vector search & Research Lab shell (2026-11-27; additive)

Implemented `scripts/vector-adapter.js`, `scripts/document-indexer.js`, `scripts/research-shell.js`, additive native `ResearchLabShell.swift`, `ResearchEditionCard.swift`, `FeaturedCarousel.swift`, `ResearchLibraryGrid.swift`, Xcode target membership, additive `ResearchLab.researchLibraryNode`, and read-only `GET /api/v1/research/{tool}` alias while retaining POST. `PgVectorAdapter` migration is `migrations/pgvector/0001_vector_search.sql`. `DocumentMetadata` above is the cross-agent contract; native uses `ResearchDocumentMetadata` (distinct from private `PrivateDocumentMetadata`). No existing file content is replaced; no provider SDK/key is bundled.
