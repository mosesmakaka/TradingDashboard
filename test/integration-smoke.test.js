/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/integration-smoke.test.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";
/**
 * Agent 5 integration smoke test (additive; no feature domain).
 *
 * Exercises the cross-agent chain on synthetic sample data only:
 *   upload -> encrypt -> store -> search -> summarize -> display
 * and asserts no private data leakage. Uses only shared mocks + fixtures;
 * no network, no keys on disk, no paid infrastructure, no provider SDKs.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const { createMockStorage, encryptForTest, decryptForTest, createTestKey } = require("./mocks/mock-storage.js");
const { createMockVector } = require("./mocks/mock-vector.js");
const { createMockAI } = require("./mocks/mock-ai.js");

const docFixture = JSON.parse(fs.readFileSync(path.join(root, "test/fixtures/document-metadata.json"), "utf8"));
const evidenceFixture = JSON.parse(fs.readFileSync(path.join(root, "test/fixtures/evidence-bundle.json"), "utf8"));
const briefingFixture = JSON.parse(fs.readFileSync(path.join(root, "test/fixtures/briefing-result.json"), "utf8"));

// Markers that must never appear in stored/returned/logged artifacts.
const PRIVATE_MARKERS = [
  "PRIVATE-PLAINTEXT-MARKER",
  "sk-", "Bearer ", "password", "PRIVATE KEY", "api_key", "apikey",
  "+2547", "2547", "@gmail.", "@nse.co.ke"
];

function assertNoLeak(value, label) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  for (const marker of PRIVATE_MARKERS) {
    assert.ok(!text.includes(marker), label + " leaked marker: " + marker);
  }
}

test("shared fixtures are synthetic, consistent, and contain no private data", () => {
  assert.equal(docFixture.status, "sample");
  assert.equal(docFixture.documentId, docFixture.id);
  assert.ok(docFixture.facts.every((fact) => fact.unit && fact.denominator && fact.periodFrom && fact.periodTo && fact.status && fact.citation));
  assert.equal(evidenceFixture.documentId, docFixture.id);
  assert.ok(evidenceFixture.evidence.every((item) => item.documentId === docFixture.id && item.evidenceId === item.documentId));
  assert.ok(evidenceFixture.documentIds.includes(docFixture.id));
  assert.ok(briefingFixture.documentIds.includes(docFixture.id));
  assert.ok(briefingFixture.items.every((item) => item.documentIds.includes(docFixture.id)));
  assert.ok(briefingFixture.evidenceIds.every((id) => id === docFixture.id));
  assertNoLeak([docFixture, evidenceFixture, briefingFixture], "fixture");
});

test("upload -> encrypt -> store -> search -> summarize -> display without private data leakage", async () => {
  const storage = createMockStorage();
  const vector = createMockVector();
  const ai = createMockAI();

  // --- upload (synthetic; no real upload UI is built here) ---
  const uploaded = { ...docFixture };

  // --- encrypt (client-side; key generated in-memory, never persisted/logged) ---
  const key = createTestKey();
  const plaintextBody = "PRIVATE-PLAINTEXT-MARKER synthetic body for contract testing";
  const encrypted = encryptForTest(plaintextBody, key);
  assert.notEqual(encrypted.ciphertext, plaintextBody);
  assert.ok(!encrypted.ciphertext.includes("PRIVATE-PLAINTEXT-MARKER"));
  assertNoLeak(encrypted, "encrypted payload");

  // --- store ---
  // public sample evidence
  storage.putDocument(uploaded, { visibility: "public" });
  // private document requires explicit consent + account scope + pre-encrypted ciphertext
  const privateId = "fixture-doc-private-encrypted";
  storage.putDocument({
    id: privateId,
    title: "Private encrypted sample",
    type: "note",
    status: "sample",
    encrypted: true,
    encryptionScheme: encrypted.scheme,
    ciphertext: encrypted.ciphertext,
    facts: []
  }, { visibility: "private", consent: true, accountId: "account-fixture-1" });

  const storedPublic = storage.getDocument(uploaded.id, {});
  const storedPrivate = storage.getDocument(privateId, { accountId: "account-fixture-1" });
  assertNoLeak(storedPublic, "stored public");
  assertNoLeak(storedPrivate, "stored private");
  assert.ok(!JSON.stringify(storedPrivate).includes("PRIVATE-PLAINTEXT-MARKER"));
  assert.ok(!JSON.stringify(storedPrivate).includes(key.toString("base64")));
  assert.ok(!JSON.stringify(storedPrivate).includes(key.toString("hex")));
  // account scoping: another account cannot see the private record
  assert.equal(storage.getDocument(privateId, { accountId: "account-fixture-2" }), null);
  assert.equal(storage.getDocument(privateId, {}), null);
  assert.ok(!storage.listDocuments({ accountId: "account-fixture-2" }).some((d) => d.id === privateId));

  // ciphertext is recoverable only with the caller-held key; key never entered storage
  assert.equal(decryptForTest({ scheme: encrypted.scheme, iv: encrypted.iv, tag: encrypted.tag, ciphertext: storedPrivate.ciphertext }, key), plaintextBody);

  // key material is refused at the storage boundary
  assert.throws(() => storage.putDocument({ id: "x", key: key.toString("hex") }, {}), /key material/);
  assert.throws(() => storage.putDocument({ id: "x2", encryptionKey: "k" }, { visibility: "private", consent: true, accountId: "a", encrypted: true, ciphertext: "c" }), /key material/);

  // consent + encryption are mandatory for private uploads
  assert.throws(() => storage.putDocument({ id: "x3", encrypted: true, ciphertext: "c" }, { visibility: "private", accountId: "a" }), /consent/);
  assert.throws(() => storage.putDocument({ id: "x4" }, { visibility: "private", consent: true, accountId: "a" }), /encrypted/);
  assert.throws(() => storage.putDocument({ id: "x5", encrypted: true, ciphertext: "c" }, { visibility: "private", consent: true }), /accountId/);

  // --- search (account-scoped; no cross-account leakage; no embeddings returned) ---
  await vector.indexDocument(uploaded.id, uploaded.summary + " " + uploaded.title, {
    userId: null, status: "sample", sourceType: "sample-document",
    sourceUrl: uploaded.sourceUrl, publishedAt: uploaded.publishedAt,
    periodFrom: uploaded.periodFrom, periodTo: uploaded.periodTo,
    currency: uploaded.currency, unit: uploaded.unit, denominator: uploaded.denominator,
    snippet: uploaded.title, licenseStatus: uploaded.source.licenseStatus,
    authority: uploaded.source.authority
  });
  await vector.indexDocument(privateId, plaintextBody, { userId: "account-fixture-1", status: "sample", snippet: "Private encrypted sample" });

  const publicResults = await vector.searchDocuments("sample annual result", null, 10);
  assert.ok(publicResults.length >= 1);
  assert.ok(publicResults.every((r) => !("embedding" in r) && !("_embedding" in r)));
  assertNoLeak(publicResults, "public search results");

  const ownPrivate = await vector.searchDocuments("private", "account-fixture-1", 10);
  assert.ok(ownPrivate.some((r) => r.documentId === privateId));
  const otherAccount = await vector.searchDocuments("private", "account-fixture-2", 10);
  assert.ok(!otherAccount.some((r) => r.documentId === privateId));
  assertNoLeak(otherAccount, "cross-account search results");
  assert.ok(!JSON.stringify(otherAccount).includes("PRIVATE-PLAINTEXT-MARKER"));
  assert.ok(!JSON.stringify(ownPrivate).includes(key.toString("base64")));

  // --- summarize (evidence-only; no fabricated facts; no trade advice/predictions) ---
  const evidenceForAi = publicResults.map((r, index) => ({
    id: index + 1,
    documentId: r.documentId,
    evidenceId: r.documentId,
    headline: r.metadata.snippet || r.snippet || r.documentId,
    source: r.provenance.sourceType,
    sourceUrl: r.provenance.sourceUrl,
    observedAt: r.provenance.publishedAt,
    dateBasis: "synthetic fixture",
    evidenceType: r.provenance.sourceType,
    sourceStatus: r.provenance.status
  }));
  const summary = await ai.summarize(evidenceForAi, { generatedAt: "2026-11-27T00:00:00Z" });
  assert.ok(["evidence-only", "unavailable"].includes(summary.status));
  assert.ok(summary.points.every((point) => point.sourceIds.every((id) => Number.isInteger(id))));
  assertNoLeak(summary, "summary output");
  assert.ok(!/\b(buy|sell|hold|target price|will rise|will fall|guaranteed|urgent)\b/i.test(JSON.stringify(summary)));
  // no invented numbers or claims: point text is exactly the supplied evidence headline (bounded), citations resolve
  for (const point of summary.points) {
    const source = evidenceForAi.find((item) => item.id === point.sourceIds[0]);
    assert.ok(source, "sourceId must resolve to supplied evidence");
    assert.equal(point.text, source.headline.trim().slice(0, 350));
    assert.equal(point.citations[0].documentId, source.documentId);
    assert.equal(point.citations[0].id, source.id);
  }

  // shared briefing fixture stays conservative
  assert.equal(briefingFixture.status, "sample");
  assert.ok(!/\b(buy|sell|hold|target price|will rise|will fall|guaranteed|urgent)\b/i.test(JSON.stringify(briefingFixture)));

  // --- display (financial privacy masking contract; VoiceOver masked; no key/plaintext) ---
  const display = {
    documentId: uploaded.id,
    title: uploaded.title,
    statusLabel: "Sample",
    financialPrivacyMasked: true,
    accessibilityLabelWhenMasked: "Hidden in privacy mode",
    facts: uploaded.facts.map((fact) => ({ ...fact, displayValue: null }))
  };
  assertNoLeak(display, "display output");
  assert.ok(!JSON.stringify(display).includes(key.toString("base64")));

  // --- cleanup (no persistence) ---
  assert.ok(vector.deletePrivateDocument !== undefined);
  await vector.deletePrivateDocument(privateId, "account-fixture-2"); // wrong account: no-op
  assert.ok((await vector.searchDocuments("private", "account-fixture-1", 10)).some((r) => r.documentId === privateId));
  await vector.deletePrivateDocument(privateId, "account-fixture-1");
  assert.ok(!(await vector.searchDocuments("private", "account-fixture-1", 10)).some((r) => r.documentId === privateId));
  assert.ok(storage.deleteDocument(privateId, { accountId: "account-fixture-2" }) === false);
  assert.ok(storage.deleteDocument(privateId, { accountId: "account-fixture-1" }) === true);
});

test("real iPhone privacy contract is present in committed source (static check; VoiceOver run NOT RUN here)", () => {
  const design = fs.readFileSync(path.join(root, "ios/ZiidiAssist/DesignSystem.swift"), "utf8");
  assert.ok(design.includes("func financialPrivacyMasked("));
  assert.ok(design.includes(".redacted(reason: .placeholder)"));
  assert.ok(design.includes('.accessibilityLabel("Hidden in privacy mode")'));
  assert.ok(design.includes("privacyMode"));

  const documentDesk = fs.readFileSync(path.join(root, "ios/ZiidiAssist/DocumentDesk.swift"), "utf8");
  assert.ok(documentDesk.includes("financialPrivacyMasked"));

  const keychain = fs.readFileSync(path.join(root, "ios/ZiidiAssist/Security/KeychainStore.swift"), "utf8");
  assert.ok(keychain.includes("kSecAttrAccessibleWhenUnlockedThisDeviceOnly"));
});

test("iPhone performance journal clears and fences rows across account generations (static check)", () => {
  const journal = fs.readFileSync(path.join(root, "ios/ZiidiAssist/PerformanceJournal.swift"), "utf8");
  assert.match(journal, /\.task\(id: account\.generation\)\s*\{\s*entries = \[\]\s*failure = nil\s*loading = false\s*activeLoadID = nil\s*await load\(\)\s*\}/);
  assert.ok(journal.includes("let generation = account.generation"));
  const load = journal.slice(journal.indexOf("@MainActor private func load() async {"));
  const successGuard = load.indexOf("guard activeLoadID == loadID, account.generation == generation else { return }");
  const successPublish = load.indexOf("entries = response.entries");
  const failureGuard = load.indexOf("guard !Task.isCancelled, activeLoadID == loadID, account.generation == generation else { return }");
  const failurePublish = load.indexOf("failure = error.localizedDescription");
  assert.ok(successGuard >= 0 && successGuard < successPublish);
  assert.ok(failureGuard >= 0 && failureGuard < failurePublish);
  assert.ok(load.indexOf("if activeLoadID == loadID { loading = false }") >= 0);
});

test("iPhone performance report clears and fences results across account generations (static check)", () => {
  const source = fs.readFileSync(path.join(root, "ios/ZiidiAssist/MarketRecords.swift"), "utf8");
  const start = source.indexOf("private struct PerformanceReportScreen: View {");
  const end = source.indexOf("\nprivate ", start + 1);
  const screen = source.slice(start, end);
  assert.ok(screen.includes("@ObservedObject var account: AccountConnection"));
  assert.match(screen, /\.task\(id: account\.generation\)\s*\{\s*report = nil\s*errorMessage = nil\s*submitting = false\s*activeLoadID = nil\s*\}/);
  assert.ok(screen.includes("let generation = account.generation"));
  const load = screen.slice(screen.indexOf("@MainActor private func load() async {"));
  const successGuard = load.indexOf("guard activeLoadID == loadID, account.generation == generation,");
  const successPublish = load.indexOf("report = result");
  const failureGuard = load.indexOf("guard !Task.isCancelled, activeLoadID == loadID, account.generation == generation,");
  const failurePublish = load.indexOf("errorMessage = error.localizedDescription");
  assert.ok(successGuard >= 0 && successGuard < successPublish);
  assert.ok(failureGuard >= 0 && failureGuard < failurePublish);
  assert.ok(load.includes("if activeLoadID == loadID { submitting = false }"));
});

test("iPhone performance report source contract includes quote provenance and blocked-return notices (static check)", () => {
  const source = fs.readFileSync(path.join(root, "ios/ZiidiAssist/MarketRecords.swift"), "utf8");
  const start = source.indexOf("private struct PerformanceReportScreen: View {");
  const end = source.indexOf("\nprivate ", start + 1);
  const screen = source.slice(start, end);
  const decoder = screen.slice(screen.indexOf("private struct Report: Decodable {"));
  const ledger = fs.readFileSync(path.join(root, "scripts/performance-ledger.js"), "utf8");
  const calculationStart = ledger.indexOf("function performance(");
  const calculationEnd = ledger.indexOf("\nasync function handle", calculationStart);
  const calculation = ledger.slice(calculationStart, calculationEnd);
  const serverStatuses = new Set([...calculation.matchAll(/status:\"([^\"]+)\"/g)].map(([, status]) => status));
  const dynamicStatuses = calculation.match(/status:capital>0\?\"([^\"]+)\":\"([^\"]+)\"/);
  assert.ok(dynamicStatuses, "the calculation's positive-capital status branch should remain explicit");
  serverStatuses.add(dynamicStatuses[1]);
  serverStatuses.add(dynamicStatuses[2]);
  const expectedStatuses = [
    "fractional_or_unsupported_split", "invalid_amount", "invalid_cash_balance", "invalid_inventory",
    "invalid_trade", "missing_endpoint_quotes", "mixed_sources", "nonpositive_weighted_capital",
    "ok", "opening_statement_required", "period_totals_out_of_range", "receipt_classification_required",
    "source_unavailable", "statement_mismatch", "valuation_out_of_range"
  ];
  assert.deepEqual([...serverStatuses].sort(), [...expectedStatuses].sort(),
    "update this contract test when the performance route adds or removes a response status");
  const notice = decoder.slice(decoder.indexOf("var notice: String? {"));
  const phoneStatuses = new Set();
  for (const [, labels] of notice.matchAll(/case ([^:\n]+):/g)) {
    for (const [, status] of labels.matchAll(/\"([^\"]+)\"/g)) phoneStatuses.add(status);
  }
  for (const status of serverStatuses) {
    assert.ok(phoneStatuses.has(status), `iPhone performance report must explicitly explain ${status}`);
  }
  assert.ok(decoder.includes("struct SourceCoverage: Decodable, Identifiable"));
  assert.match(decoder, /let ticker: String\s+let sources: \[String\]\s+let unattributedObservations: Int/);
  assert.ok(decoder.includes("let sourceCoverage: [SourceCoverage]?"), "older reports may omit provenance");
  assert.ok(decoder.includes('case "mixed_sources":'));
  assert.ok(decoder.includes('case "source_unavailable":'));
  assert.ok(decoder.includes('case "statement_mismatch":'));
  assert.ok(decoder.includes("The journal balances differ from a recorded statement."));
  assert.ok(decoder.includes('case "fractional_or_unsupported_split":'));
  assert.ok(decoder.includes("The journal contains a split that could not be applied to whole shares."));
  assert.ok(decoder.includes('case "invalid_trade":'));
  assert.ok(decoder.includes("Review the trade details in the historical journal."));
  assert.match(decoder, /case "invalid_amount", "invalid_cash_balance", "valuation_out_of_range", "period_totals_out_of_range":/);
  assert.ok(decoder.includes('case "nonpositive_weighted_capital":'));
  assert.ok(decoder.includes("A return percentage requires positive weighted capital."));
  assert.ok(screen.includes('Section("Quote provenance")'));
  assert.ok(screen.includes('"No source recorded"'));
});

test("iPhone research explains numeric-range failures without assuming a return calculation (static check)", () => {
  const source = fs.readFileSync(path.join(root, "ios/ZiidiAssist/ResearchLab.swift"), "utf8");
  assert.ok(source.includes('"numeric_out_of_range": "Calculation unavailable: value exceeds numeric range"'));
  assert.ok(!source.includes("Calculation unavailable: return exceeds numeric range"));
});

test("iPhone Research Lab gives explicit guidance for every market-calculation status (static check)", () => {
  const market = fs.readFileSync(path.join(root, "scripts/research/market.js"), "utf8");
  const resultStatuses = new Set([...market.matchAll(/status\s*:\s*"([^"]+)"/g)].map(([, status]) => status));
  for (const [, status] of market.matchAll(/"(mixed_sources|source_unavailable)"/g)) resultStatuses.add(status);
  const expectedStatuses = [
    "constant_series", "insufficient_history", "insufficient_pairs", "missing_benchmark", "missing_quotes",
    "mixed_sources", "numeric_out_of_range", "ok", "partial_numeric_coverage", "source_unavailable"
  ];
  assert.deepEqual([...resultStatuses].sort(), [...expectedStatuses].sort(),
    "update this contract when market analysis adds or removes a result status");

  const source = fs.readFileSync(path.join(root, "ios/ZiidiAssist/ResearchLab.swift"), "utf8");
  const start = source.indexOf("fileprivate static func title(_ key: String) -> String {");
  const end = source.indexOf("\n    fileprivate static func anomalyTitle", start);
  const titleFunction = source.slice(start, end);
  const titleKeys = new Set([...titleFunction.matchAll(/"([^\"]+)":\s*"/g)].map(([, key]) => key));
  for (const status of expectedStatuses.filter(status => status !== "ok")) {
    assert.ok(titleKeys.has(status), `iPhone Research Lab must explain ${status}`);
  }
  assert.match(source, /if let status = result\["status"\] as\? String, status != "ok"/,
    "successful calculations should not show a failure notice");
  assert.ok(source.includes('Label(Self.title(status), systemImage: "info.circle")'),
    "the mapped title should be the text displayed for a market calculation status");
});

test("iPhone Research Lab explains shared portfolio research failure statuses (static check)", () => {
  const domain = fs.readFileSync(path.join(root, "scripts/research/index.js"), "utf8");
  const planStart = domain.indexOf("function plan(");
  const planEnd = domain.indexOf("\nasync function handle", planStart);
  const plan = domain.slice(planStart, planEnd);
  const serverStatuses = new Set([...plan.matchAll(/status:\"([^\"]+)\"/g)].map(([, status]) => status));
  const dynamicStatuses = plan.match(/status:!quote\?\"([^\"]+)\":\"([^\"]+)\"/);
  assert.ok(dynamicStatuses, "the quote/equity fallback statuses should remain explicit");
  serverStatuses.add(dynamicStatuses[1]);
  serverStatuses.add(dynamicStatuses[2]);
  const expectedStatuses = [
    "amount_out_of_range", "book_unavailable", "empty_account", "missing_quote",
    "missing_valuation", "no_position", "numeric_out_of_range"
  ];
  assert.deepEqual([...serverStatuses].sort(), [...expectedStatuses].sort(),
    "update this contract when portfolio research adds or removes a result status");

  const source = fs.readFileSync(path.join(root, "ios/ZiidiAssist/ResearchLab.swift"), "utf8");
  const titleStart = source.indexOf("fileprivate static func title(_ key: String) -> String {");
  const titleEnd = source.indexOf("\n    fileprivate static func anomalyTitle", titleStart);
  const titleFunction = source.slice(titleStart, titleEnd);
  const titleKeys = new Set([...titleFunction.matchAll(/\"([^\"]+)\":\s*\"/g)].map(([, key]) => key));
  for (const status of expectedStatuses) {
    assert.ok(titleKeys.has(status), `iPhone Research Lab must explain ${status}`);
  }
  for (const status of expectedStatuses) {
    const mappedTitle = titleFunction.match(new RegExp(`\"${status}\":\\s*\"([^\"]+)\"`))?.[1];
    assert.ok(mappedTitle && mappedTitle !== status,
      `iPhone Research Lab must provide readable guidance for ${status}`);
  }
  assert.ok(source.includes('if key == "status" { return ResearchCalculation.title(text) }'),
    "research status values should use the explicit title mapping");
});

test("consent and zero-billing invariants are present in committed source (static check)", () => {
  // explicit consent on the M-Pesa import route (existing private-data path)
  const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
  const worker = fs.readFileSync(path.join(root, "worker.mjs"), "utf8");
  assert.ok(server.includes("body.consent !== true"));
  assert.ok(worker.includes("body.consent !== true"));

  // no private document upload route is built by Agent 5; no paid infrastructure enabled
  const rootWrangler = fs.readFileSync(path.join(root, "wrangler.toml"), "utf8");
  const ciWrangler = fs.readFileSync(path.join(root, "central-intelligence/wrangler.toml"), "utf8");
  for (const toml of [rootWrangler, ciWrangler]) {
    assert.ok(!toml.includes("r2_buckets"), "R2 must not be enabled");
    assert.ok(!toml.toLowerCase().includes("vectorize"), "Vectorize must not be enabled");
    assert.ok(!/CENTRAL_AI_ENABLED\s*=\s*"1"/.test(toml), "CENTRAL_AI_ENABLED must not be 1");
  }
  assert.ok(ciWrangler.includes('CENTRAL_AI_ENABLED = "0"'));

  // Workers AI on the account worker stays gated off by default
  assert.ok(worker.includes('"workers_ai_free_plan"'));
  assert.ok(worker.includes("Only enable this binding on a deployment whose Workers Free plan has been confirmed."));
});
