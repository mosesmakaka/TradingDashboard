/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/vector-search.test.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { LocalVectorAdapter, LocalHashingEmbeddingAdapter, PgVectorAdapter, QdrantVectorAdapter } = require("../scripts/vector-adapter.js");
const { indexPublicDocument } = require("../scripts/document-indexer.js");
const researchShell = require("../scripts/research-shell.js");

const publicBase = { userId: null, status: "curated", sourceUrl: "https://www.nse.co.ke/listed-company-announcements/", authority: "official-primary", licenseStatus: "public-page", currency: "KES", unit: null, denominator: null, periodFrom: null, periodTo: null, publishedAt: "2026-11-20" };

async function indexPublic(adapter, documentId, text, overrides = {}) {
  await adapter.indexDocument(documentId, text, { ...publicBase, ...overrides, documentId, sourceType: overrides.sourceType || "nse_announcement", title: overrides.title || documentId, chunkId: overrides.chunkId || "section-1" });
}

test("vector search returns relevant NSE and CBK results with full provenance", async () => {
  const adapter = new LocalVectorAdapter();
  await indexPublic(adapter, "nse-kcb-results", "NSE KCB Group announces financial results for year ended 2025-12-31", { title: "KCB Group financial results", sourceType: "nse_financial_results", unit: "KES million", denominator: "per filing period", periodFrom: "2025-01-01", periodTo: "2025-12-31" });
  await indexPublic(adapter, "cbk-weekly", "CBK Weekly Bulletin Kenya shilling reserves monetary policy", { title: "CBK Weekly Bulletin", sourceType: "cbk_bulletin", sourceUrl: "https://www.centralbank.go.ke/releases/weekly-bulletin/", authority: "official-context", publishedAt: "2026-11-21", unit: "KES million", denominator: "as reported", periodFrom: "2026-11-07", periodTo: "2026-11-13" });
  await indexPublic(adapter, "macro", "Kenya macro context inflation and exchange rate", { title: "Macro context", sourceType: "macro_context" });

  const nse = await adapter.searchDocuments("KCB financial results", null, 5);
  assert.equal(nse[0].documentId, "nse-kcb-results");
  assert.equal(nse[0].metadata.status, "curated"); assert.equal(nse[0].metadata.unit, "KES million"); assert.equal(nse[0].metadata.denominator, "per filing period");
  assert.equal(nse[0].provenance.sourceUrl, "https://www.nse.co.ke/listed-company-announcements/"); assert.equal(nse[0].provenance.authority, "official-primary"); assert.equal(nse[0].provenance.licenseStatus, "public-page"); assert.equal(nse[0].provenance.periodFrom, "2025-01-01"); assert.equal(nse[0].provenance.periodTo, "2025-12-31"); assert.ok(!("embedding" in nse[0].metadata));

  const cbk = await adapter.searchDocuments("CBK Weekly Bulletin reserves", null, 5);
  assert.equal(cbk[0].documentId, "cbk-weekly"); assert.equal(cbk[0].metadata.sourceType, "cbk_bulletin"); assert.equal(cbk[0].provenance.publishedAt, "2026-11-21"); assert.ok(cbk[0].snippet.includes("CBK Weekly Bulletin"));
});

test("account-scoped isolation returns public + exact own private documents only", async () => {
  const embedder = new LocalHashingEmbeddingAdapter(); const adapter = new LocalVectorAdapter({ embeddingAdapter: embedder, allowPrivate: true });
  await indexPublic(adapter, "public", "KCB public announcement");
  const privateBase = { documentId: "private", userId: "user-a", sourceType: "user-upload", title: "Private KCB note", status: "curated", sourceUrl: null, authority: "user-upload", licenseStatus: "private", publishedAt: null, periodFrom: null, periodTo: null, currency: null, unit: null, denominator: null, chunkId: "secret", page: null, sectionTitle: null, anchor: null, citation: null, sourceKey: null, ingestedAt: null, contentHash: "local-content-hash", snippet: null, embeddingModel: embedder.embeddingModel, extractionStatus: null, needsOcr: false, metadataLink: { documentId: "private", metadataTable: "investor_documents", factsTable: "document_facts" }, privateEmbeddingConsent: true, clientSideEncrypted: true, encryptionScheme: "AES-GCM", snippetEncrypted: true, embedding: await embedder.embed("Private KCB note") };
  await adapter.indexDocument("private", "ciphertext-not-plaintext", privateBase);
  await adapter.indexDocument("other-private", "ciphertext-not-plaintext", { ...privateBase, documentId: "other-private", userId: "user-b", title: "Other private KCB note", chunkId: "secret" });

  const anonymous = await adapter.searchDocuments("KCB", null, 20); assert.ok(anonymous.some((row) => row.documentId === "public")); assert.ok(!anonymous.some((row) => row.metadata.userId !== null));
  const userA = await adapter.searchDocuments("KCB", "user-a", 20); assert.ok(userA.some((row) => row.documentId === "private" && row.metadata.userId === "user-a")); assert.ok(!userA.some((row) => row.documentId === "other-private" || row.metadata.userId === "user-b"));
  const userB = await adapter.searchDocuments("KCB", "user-b", 20); assert.ok(userB.some((row) => row.documentId === "other-private" && row.metadata.userId === "user-b")); assert.ok(!userB.some((row) => row.documentId === "private" || row.metadata.userId === "user-a"));
  const privateResult = userA.find((row) => row.documentId === "private"); assert.equal(privateResult.snippet, ""); assert.ok(!JSON.stringify(privateResult).includes("ciphertext-not-plaintext")); assert.ok(!("embedding" in privateResult.metadata));
  await adapter.deletePrivateDocument("private", "user-b"); assert.ok((await adapter.searchDocuments("KCB", "user-a", 20)).some((row) => row.documentId === "private")); await adapter.deletePrivateDocument("private", "user-a"); assert.ok(!(await adapter.searchDocuments("KCB", "user-a", 20)).some((row) => row.documentId === "private"));
});

test("public-only indexing rejects private uploads and never calls embedding for private data", async () => {
  const adapter = new LocalVectorAdapter(); const runs = []; let fetchCalls = 0;
  const result = await indexPublicDocument({ documentId: "public-nse", sourceType: "nse_announcement", title: "NSE public announcement", sourceUrl: "https://www.nse.co.ke/listed-company-announcements/", authority: "official-primary", licenseStatus: "public-page", status: "curated", publishedAt: "2026-11-20", periodFrom: null, periodTo: null, currency: null, unit: null, denominator: null, raw: "NSE public announcement for issuer; no private account data." }, { vectorAdapter: adapter, fetchImpl: () => { fetchCalls++; throw new Error("must not fetch"); }, recordIngestionRun: (run) => runs.push(run) });
  assert.equal(result.status, "success"); assert.equal(fetchCalls, 0); assert.ok(result.chunks.length > 0); assert.ok(result.contentHash); assert.equal(result.metadata.userId, null); assert.equal(result.metadata.sourceType, "nse_announcement"); assert.equal(result.metadata.documentId, "public-nse"); assert.equal(result.metadata.sourceUrl, "https://www.nse.co.ke/listed-company-announcements/"); assert.equal(runs.at(-1).status, "success"); assert.ok(!JSON.stringify(result).includes("private account data") || result.chunks.some((chunk) => chunk.text.includes("private account data")));
  await assert.rejects(indexPublicDocument({ documentId: "private", sourceType: "user-upload", title: "Private", sourceUrl: "https://example.test/private", authority: "user-upload", userId: "user-a", raw: "private" }, { vectorAdapter: adapter, throwOnError: true }), /Private user uploads/);
  assert.equal(adapter.size(), result.chunks.length);
});

test("deduplication re-fetching same document creates no duplicate vectors", async () => {
  const adapter = new LocalVectorAdapter(); const raw = "NSE public announcement. Same source text."; const source = { documentId: "nse-dedupe", sourceType: "nse_announcement", title: "NSE announcement", sourceUrl: "https://www.nse.co.ke/listed-company-announcements/", authority: "official-primary", licenseStatus: "public-page", status: "curated", raw };
  const first = await indexPublicDocument(source, { vectorAdapter: adapter }); const countAfterFirst = adapter.size(); const second = await indexPublicDocument(source, { vectorAdapter: adapter, existingContentHash: first.contentHash });
  assert.equal(first.status, "success"); assert.equal(second.status, "skipped_duplicate"); assert.equal(second.skippedDuplicate, true); assert.equal(adapter.size(), countAfterFirst); assert.equal((await adapter.searchDocuments("Same source text", null, 20)).length, first.chunks.length);
  const rerun = await indexPublicDocument(source, { vectorAdapter: adapter }); assert.equal(adapter.size(), countAfterFirst); assert.equal(rerun.contentHash, first.contentHash);
});

test("scanned PDFs are flagged needs OCR unavailable, not silently parsed", async () => {
  const adapter = new LocalVectorAdapter(); const raw = new TextEncoder().encode("%PDF-1.4 image-only scan"); const result = await indexPublicDocument({ documentId: "scan", sourceType: "nse_announcement", title: "Scanned NSE notice", sourceUrl: "https://www.nse.co.ke/notice.pdf", authority: "official-primary", licenseStatus: "unknown", raw, contentType: "application/pdf" }, { vectorAdapter: adapter });
  assert.equal(result.status, "needs_ocr_unavailable"); assert.equal(result.chunks.length, 0); assert.match(result.note, /needs OCR \/ unavailable/); assert.equal(adapter.size(), 0);
});

test("provider swap simulation keeps the same VectorAdapter contract and native API", async () => {
  class ProviderSwapAdapter extends LocalVectorAdapter {}
  const a = new LocalVectorAdapter(); const b = new ProviderSwapAdapter(); const source = { documentId: "swap", sourceType: "cbk_bulletin", title: "CBK Weekly Bulletin", sourceUrl: "https://www.centralbank.go.ke/releases/weekly-bulletin/", authority: "official-context", licenseStatus: "public-page", status: "curated", publishedAt: "2026-11-21", periodFrom: "2026-11-07", periodTo: "2026-11-13", currency: "KES", unit: "KES million", denominator: "as reported", raw: "CBK Weekly Bulletin reserves" };
  await indexPublicDocument(source, { vectorAdapter: a }); await indexPublicDocument(source, { vectorAdapter: b });
  const url = "http://localhost/api/v1/search/documents?q=CBK%20Weekly%20Bulletin&limit=5"; const first = await researchShell.handle({ path: "/api/v1/search/documents", method: "GET", url, vectorAdapter: a }); const second = await researchShell.handle({ path: "/api/v1/search/documents", method: "GET", url, vectorAdapter: b });
  assert.equal(first.status, 200); assert.equal(second.status, 200); assert.deepEqual(first.body.map((row) => row.documentId), second.body.map((row) => row.documentId)); assert.equal(first.headers["cache-control"], "no-store"); assert.ok(first.body[0].provenance.sourceUrl); assert.equal(first.body[0].metadata.userId, null);
  const library = await researchShell.handle({ path: "/api/v1/research/library", method: "GET", vectorAdapter: a }); assert.equal(library.body.tools.filter((tool) => tool.id === "research-lab").length, 1); assert.ok(library.body.tools.some((tool) => tool.title === "Opportunity Radar")); assert.ok(library.body.tools.some((tool) => tool.title === "Constrained Screener")); assert.ok(library.body.tools.some((tool) => tool.title === "Drawdown & Stress")); assert.ok(library.body.tools.some((tool) => tool.title === "Correlation Matrix")); assert.ok(library.body.tools.some((tool) => tool.title === "Dividend Calendar")); assert.ok(library.body.tools.some((tool) => tool.title === "Issuer Result Comparator"));
});

test("pgvector implementation uses parameterized public/private scope and account-safe deletion", async () => {
  const calls = []; const adapter = new PgVectorAdapter({ dimensions: 16, query: async (sql, params) => { calls.push({ sql, params }); return { rows: [] }; }, embeddingAdapter: { dimensions: 16, embed: async () => { const vector = Array(16).fill(0); vector[0] = 1; return vector; } } });
  const metadata = { ...publicBase, documentId: "pg-public", sourceType: "nse_announcement", title: "NSE public", chunkId: "c1", page: 1, sectionTitle: "Notice", publishedAt: "2026-11-20", periodFrom: null, periodTo: null, currency: null, unit: null, denominator: null, authority: "official-primary", licenseStatus: "public-page" };
  await adapter.indexDocument("pg-public", "NSE public announcement", metadata); await adapter.searchDocuments("NSE", null, 5); await adapter.deleteDocument("pg-public"); await adapter.deletePrivateDocument("pg-public", "user-a");
  const insert = calls.find((call) => call.sql.startsWith("INSERT INTO")); const search = calls.find((call) => call.sql.includes("ORDER BY embedding")); assert.ok(insert); assert.equal(insert.params[1], "pg-public"); assert.equal(insert.params[2], null); assert.ok(search.sql.includes("user_id IS NULL OR user_id = $3::text")); assert.equal(search.params[2], null); assert.ok(calls.some((call) => call.sql.includes("user_id IS NULL") && call.sql.startsWith("DELETE"))); assert.ok(calls.some((call) => call.sql.includes("user_id = $2::text") && call.params[1] === "user-a"));
});

test("Qdrant implementation is self-hosted, parameterized, and provider-swappable", async () => {
  const calls = []; const adapter = new QdrantVectorAdapter({ baseUrl: "http://localhost:6333", collection: "research_public", dimensions: 16, embeddingAdapter: { dimensions: 16, embed: async () => { const vector = Array(16).fill(0); vector[0] = 1; return vector; } }, fetchImpl: async (url, init) => { calls.push({ url, init, body: init?.body ? JSON.parse(init.body) : null }); return { ok: true, json: async () => ({ result: [] }) }; } });
  const metadata = { ...publicBase, documentId: "qdrant-public", sourceType: "cbk_bulletin", title: "CBK public", chunkId: "c1", publishedAt: "2026-11-20", periodFrom: null, periodTo: null, currency: null, unit: null, denominator: null, authority: "official-context", licenseStatus: "public-page" };
  await adapter.indexDocument("qdrant-public", "CBK public bulletin", metadata); await adapter.searchDocuments("CBK", null, 5); await adapter.searchDocuments("CBK", "user-a", 5); await adapter.deleteDocument("qdrant-public");
  assert.ok(calls.some((call) => call.url.startsWith("http://localhost:6333/"))); assert.ok(calls.some((call) => call.body?.filter?.must?.some((part) => part.is_null?.key === "user_id"))); assert.ok(calls.some((call) => call.body?.filter?.should?.some((part) => part.is_null?.key === "user_id"))); assert.ok(!calls.some((call) => call.init?.headers?.["api-key"]));
});
