/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/document-desk.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import documentDesk from "../scripts/document-desk.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixture = JSON.parse(fs.readFileSync(path.join(root, "public/data/document-desk.json"), "utf8"));

test("sample document desk fixtures preserve status, period and denominator", () => {
  const data = documentDesk.normalizeFixture(fixture);
  assert.equal(data.status, "sample");
  assert.equal(data.documents.length, 3);
  assert.ok(data.documents.every((doc) => doc.periodFrom && doc.periodTo && doc.unit));
  assert.ok(data.documents.every((doc) => doc.facts.every((fact) => fact.denominator && fact.unit)));
  assert.ok(data.briefings.length > 0);
});

test("document list supports ticker and type filters", () => {
  const data = documentDesk.normalizeFixture(fixture);
  const url = new URL("http://localhost/api/v1/documents?ticker=SAMP&type=annual_result");
  const result = documentDesk.handle({ path: "/api/v1/documents", method: "GET", data, url });
  assert.equal(result.body.count, 2);
  assert.ok(result.body.documents[0].facts.length > 0);
});

test("document list includes the complete facts and sources required by the native snapshot", () => {
  const data = documentDesk.normalizeFixture(fixture);
  const list = documentDesk.handle({
    path: "/api/v1/documents", method: "GET", data,
    url: new URL("http://localhost/api/v1/documents?limit=50")
  }).body;
  assert.ok(list.sources.length > 0);
  assert.equal(list.documents.length, data.documents.length);
  for (const summary of list.documents) {
    const detail = documentDesk.handle({
      path: "/api/v1/documents/" + summary.id, method: "GET", data,
      url: new URL("http://localhost/api/v1/documents/" + summary.id)
    }).body.document;
    assert.deepEqual(summary.facts, detail.facts, "list facts should match the detail route for " + summary.id);
  }
});

test("deterministic comparison uses matching units and periods", () => {
  const data = documentDesk.normalizeFixture(fixture);
  const result = documentDesk.compareDocuments(data, "sample-nse-result-2025", "sample-nse-result-2024");
  assert.equal(result.status, "sample");
  assert.equal(result.rows.find((row) => row.metric === "revenue").base, 1320);
  assert.equal(result.rows.find((row) => row.metric === "revenue").compare, 1200);
  assert.equal(result.rows.find((row) => row.metric === "revenue").denominator, "per filing period");
});

test("comparison percentage uses the rounded absolute difference", () => {
  const data = documentDesk.normalizeFixture(fixture);
  const base = data.documents.find((doc) => doc.id === "sample-nse-result-2025");
  const compare = data.documents.find((doc) => doc.id === "sample-nse-result-2024");
  base.facts[0].value = 10;
  compare.facts[0].value = 10.005;
  const row = documentDesk.compareDocuments(data, base.id, compare.id).rows.find((item) => item.metric === "revenue");
  assert.equal(row.absolute, 0.01);
  assert.equal(row.changePct, 0.1);
});

test("comparison refuses mismatched denominators and periods", () => {
  const data = documentDesk.normalizeFixture(fixture);
  const compareDoc = data.documents.find((doc) => doc.id === "sample-nse-result-2024");
  compareDoc.facts[0].denominator = "different";
  const result = documentDesk.compareDocuments(data, "sample-nse-result-2025", compareDoc.id);
  assert.equal(result.rows.length, 0);
  assert.ok(result.reasons.some((reason) => reason.includes("denominators differ")));
});

test("cross-currency comparison returns unavailable without throwing", () => {
  const data = documentDesk.normalizeFixture(fixture);
  const compareDoc = data.documents.find((doc) => doc.id === "sample-nse-result-2024");
  compareDoc.currency = "USD";
  const url = new URL("http://localhost/api/v1/comparisons?base=sample-nse-result-2025&compare=sample-nse-result-2024");

  const response = documentDesk.handle({ path: "/api/v1/comparisons", method: "GET", data, url });

  assert.equal(response.status, 200);
  assert.equal(response.body.status, "unavailable");
  assert.equal(response.body.currency, null);
  assert.deepEqual(response.body.rows, []);
  assert.ok(response.body.reasons.some((reason) => reason.includes("Currencies differ")));
});

test("briefings are served by scoped path and unavailable scopes fail visibly", () => {
  const data = documentDesk.normalizeFixture(fixture);
  const portfolio = documentDesk.handle({ path: "/api/v1/briefings?scope=portfolio", method: "GET", data, url: new URL("http://localhost/api/v1/briefings?scope=portfolio") });
  assert.equal(portfolio.status, 200);
  assert.equal(portfolio.body.briefing.scope, "portfolio");
  assert.throws(() => documentDesk.handle({ path: "/api/v1/briefings?scope=missing", method: "GET", data, url: new URL("http://localhost/api/v1/briefings?scope=missing") }), { status: 404 });
});

test("persist is idempotent and captures the seed marker", async () => {
  const calls = [];
  const run = (sql, ...values) => { calls.push([sql, values]); return Promise.resolve({ ok: true }); };
  await documentDesk.persist(run, fixture);
  assert.ok(calls.some(([sql]) => sql.startsWith("INSERT OR IGNORE INTO document_facts")));
  assert.ok(calls.some(([sql]) => sql.startsWith("INSERT OR IGNORE INTO document_briefings")));
});
