/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/document-desk-dispatch.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { createServer } = require("../server.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixture = JSON.parse(fs.readFileSync(path.join(root, "public/data/document-desk.json"), "utf8"));
const comparisonPath = "/api/v1/comparisons?base=sample-nse-result-2025&compare=sample-nse-result-2024";
const workerSessionToken = "worker-document-desk-session";

const SQL = {
  session: "SELECT user_id, credential_id, expires_at FROM sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.status='active' AND c.id=sessions.credential_id AND c.user_id=sessions.user_id)",
  meta: "SELECT value FROM app_meta WHERE key = ?",
  sources: "SELECT key, name, url, authority, license_status, status FROM document_sources",
  documents: "SELECT id, source_key, body_json FROM investor_documents ORDER BY published_at DESC",
  facts: "SELECT document_id, metric, value, unit, period_from, period_to, status, citation FROM document_facts",
  briefings: "SELECT body_json FROM document_briefings ORDER BY as_of DESC",
  insertMeta: "INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)",
  insertSource: "INSERT OR IGNORE INTO document_sources (key, name, url, authority, license_status, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  insertDocument: "INSERT OR IGNORE INTO investor_documents (id, source_key, ticker, issuer, title, type, published_at, period_from, period_to, currency, unit, denominator, status, source_url, body_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  insertFact: "INSERT OR IGNORE INTO document_facts (document_id, metric, value, unit, denominator, period_from, period_to, status, citation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  insertBriefing: "INSERT OR IGNORE INTO document_briefings (id, scope, as_of, body_json, created_at) VALUES (?, ?, ?, ?, ?)"
};

function createWorkerD1() {
  const tables = {
    app_meta: new Map(),
    document_sources: new Map(),
    investor_documents: new Map(),
    document_facts: [],
    document_briefings: new Map()
  };
  const sessionHash = createHash("sha256").update(workerSessionToken).digest("hex");
  const sessions = new Map([[sessionHash, {
    user_id: "document-desk-user",
    credential_id: "document-desk-credential",
    expires_at: Date.now() + 60_000
  }]]);

  return {
    prepare(sql) {
      assert.ok(Object.values(SQL).includes(sql), `Unexpected Worker D1 SQL: ${sql}`);
      let values = [];
      const statement = {
        bind(...boundValues) { values = boundValues; return statement; },
        async first() {
          if (sql === SQL.session) {
            assert.equal(values.length, 1);
            return sessions.get(values[0]) || null;
          }
          if (sql === SQL.meta) {
            assert.equal(values.length, 1);
            return tables.app_meta.get(values[0]) || null;
          }
          assert.fail(`Unexpected Worker D1 first(): ${sql}`);
        },
        async all() {
          const rowsByQuery = new Map([
            [SQL.sources, [...tables.document_sources.values()]],
            [SQL.documents, [...tables.investor_documents.values()]],
            [SQL.facts, tables.document_facts],
            [SQL.briefings, [...tables.document_briefings.values()]]
          ]);
          assert.ok(rowsByQuery.has(sql), `Unexpected Worker D1 all(): ${sql}`);
          assert.equal(values.length, 0);
          return { results: rowsByQuery.get(sql) };
        },
        async run() {
          if (sql === SQL.insertMeta) {
            assert.equal(values.length, 2);
            if (!tables.app_meta.has(values[0])) { tables.app_meta.set(values[0], { value: values[1] }); }
          } else if (sql === SQL.insertSource) {
            assert.equal(values.length, 7);
            const [key, name, url, authority, license_status, status] = values;
            if (!tables.document_sources.has(key)) {
              tables.document_sources.set(key, { key, name, url, authority, license_status, status });
            }
          } else if (sql === SQL.insertDocument) {
            assert.equal(values.length, 16);
            const [id, source_key, , , , , , , , , , , , , body_json] = values;
            if (!tables.investor_documents.has(id)) { tables.investor_documents.set(id, { id, source_key, body_json }); }
          } else if (sql === SQL.insertFact) {
            assert.equal(values.length, 9);
            const [document_id, metric, value, unit, denominator, period_from, period_to, status, citation] = values;
            tables.document_facts.push({ document_id, metric, value, unit, denominator, period_from, period_to, status, citation });
          } else if (sql === SQL.insertBriefing) {
            assert.equal(values.length, 5);
            const [id, , , body_json] = values;
            if (!tables.document_briefings.has(id)) { tables.document_briefings.set(id, { body_json }); }
          } else {
            assert.fail(`Unexpected Worker D1 run(): ${sql}`);
          }
          return { success: true };
        }
      };
      return statement;
    }
  };
}

function mockWebAuthn() {
  return {
    generateRegistrationOptions: async () => ({ challenge: "document-desk-registration" }),
    verifyRegistrationResponse: async ({ response }) => ({
      verified: true,
      registrationInfo: {
        credential: { id: response.id, publicKey: Buffer.from("test-key"), counter: 0, transports: [] },
        userVerified: true,
        credentialDeviceType: "singleDevice",
        credentialBackedUp: false
      }
    })
  };
}

function request(port, method, urlPath, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: "127.0.0.1", port, method, path: urlPath,
      headers: { "content-type": "application/json", ...headers }
    }, (res) => {
      let responseBody = "";
      res.on("data", (chunk) => { responseBody += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(responseBody), headers: res.headers }));
    });
    req.on("error", reject);
    if (body) { req.write(JSON.stringify(body)); }
    req.end();
  });
}

function stableComparison(body) {
  const stable = { ...body };
  delete stable.createdAt;
  return stable;
}

test("session-gated Node and Worker document desk branches return matching responses", async () => {
  const dispatchFixture = structuredClone(fixture);

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "document-desk-dispatch-"));
  const setupToken = "document-desk-dispatch-setup-token-123456";
  const server = createServer({
    env: { AUTH_SETUP_TOKEN: setupToken },
    dataDir,
    documentDeskFixture: dispatchFixture,
    webauthn: mockWebAuthn()
  });

  const cases = [
    ["GET", "/api/v1/documents", 200],
    ["GET", "/api/v1/documents/sample-nse-result-2025", 200],
    ["GET", "/api/v1/documents/sample-nse-result-2025/facts", 200],
    ["GET", "/api/v1/documents/unknown-document", 404],
    ["GET", "/api/v1/documents/sample-nse-result-2025/unknown", 404],
    ["GET", "/api/v1/briefings?scope=today", 200],
    ["GET", "/api/v1/briefings?scope=unknown", 404],
    ["POST", "/api/v1/documents", 405]
  ];
  const nodeCases = [];
  let nodeComparison;
  let nodeCrossCurrencyComparison;
  let nodeFactPeriodMismatchComparison;
  let nodeDuplicateMetricComparison;
  let workerComparison;
  try {
    const port = await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        server.off("error", reject);
        const listeningPort = server.address().port;
        server.setAllowedHosts(["127.0.0.1:" + listeningPort]);
        resolve(listeningPort);
      });
    });
    const origin = "http://127.0.0.1:" + port;
    const options = await request(port, "POST", "/auth/register/options", { setupToken }, { origin });
    assert.equal(options.status, 200);
    const registered = await request(port, "POST", "/auth/register/verify", {
      attemptId: options.body.attemptId,
      label: "Test passkey",
      response: { id: "document-desk-test-passkey", response: { transports: [] } }
    }, { origin });
    assert.equal(registered.status, 200);
    const nodeResponse = await request(port, "GET", comparisonPath, undefined, {
      cookie: registered.headers["set-cookie"][0].split(";")[0]
    });
    nodeComparison = nodeResponse.body;
    for (const [method, route, expected] of cases) {
      const result = await request(port, method, route, undefined, {
        cookie: registered.headers["set-cookie"][0].split(";")[0]
      });
      assert.equal(result.status, expected, route);
      assert.equal(result.headers["cache-control"], "no-store", route);
      nodeCases.push(result.body);
    }
    dispatchFixture.documents.find((document) => document.id === "sample-nse-result-2024").currency = "USD";
    const nodeCrossCurrencyResponse = await request(port, "GET", comparisonPath, undefined, {
      cookie: registered.headers["set-cookie"][0].split(";")[0]
    });
    nodeCrossCurrencyComparison = nodeCrossCurrencyResponse.body;
    assert.equal(nodeCrossCurrencyResponse.status, 200);
    dispatchFixture.documents.find((document) => document.id === "sample-nse-result-2024").currency = "KES";
    const nodeCompareDocument = dispatchFixture.documents.find((document) => document.id === "sample-nse-result-2024");
    nodeCompareDocument.facts[0].periodFrom = "2024-10-01";
    nodeCompareDocument.facts[0].periodTo = "2024-12-31";
    const nodeFactPeriodResponse = await request(port, "GET", comparisonPath, undefined, {
      cookie: registered.headers["set-cookie"][0].split(";")[0]
    });
    nodeFactPeriodMismatchComparison = nodeFactPeriodResponse.body;
    assert.equal(nodeFactPeriodResponse.status, 200);
    nodeCompareDocument.facts[0].periodFrom = "2024-01-01";
    nodeCompareDocument.facts[0].periodTo = "2024-12-31";
    const nodeBaseDocument = dispatchFixture.documents.find((document) => document.id === "sample-nse-result-2025");
    nodeBaseDocument.facts.push({ ...nodeBaseDocument.facts[0], value: nodeBaseDocument.facts[0].value + 1 });
    const nodeDuplicateMetricResponse = await request(port, "GET", comparisonPath, undefined, {
      cookie: registered.headers["set-cookie"][0].split(";")[0]
    });
    nodeDuplicateMetricComparison = nodeDuplicateMetricResponse.body;
    assert.equal(nodeDuplicateMetricResponse.status, 200);
    nodeBaseDocument.facts.pop();
    assert.equal(nodeResponse.status, 200);
  } finally {
    if (server.listening) {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
  }

  const DB = createWorkerD1();
  let assetFetches = 0;
  const worker = (await import("../worker.mjs")).default;
  const workerResponse = await worker.fetch(new Request("https://portfolio.example" + comparisonPath, {
    headers: { cookie: "__Host-admin_session=" + workerSessionToken }
  }), {
    DB,
    ASSETS: {
      async fetch(request) {
        assert.equal(new URL(request.url).pathname, "/data/document-desk.json");
        assetFetches++;
        return Response.json(dispatchFixture);
      }
    }
  });
  workerComparison = await workerResponse.json();

  assert.equal(workerResponse.status, 200);
  assert.equal(assetFetches, 1, "Worker cold-start route should seed D1 from the fixture asset.");
  for (const [index, [method, route, expected]] of cases.entries()) {
    const result = await worker.fetch(new Request("https://portfolio.example" + route, {
      method,
      headers: { cookie: "__Host-admin_session=" + workerSessionToken }
    }), { DB });
    assert.equal(result.status, expected, route);
    assert.equal(result.headers.get("cache-control"), "no-store", route);
    assert.deepEqual(await result.json(), nodeCases[index], route);
  }
  assert.deepEqual(stableComparison(nodeComparison), stableComparison(workerComparison));
  assert.equal(nodeComparison.status, "sample");
  assert.equal(nodeComparison.currency, "KES");
  assert.equal(nodeComparison.periodsAligned, true);
  assert.deepEqual(nodeComparison.rows.map(({ metric, unit, denominator, basePeriodFrom, basePeriodTo, comparePeriodFrom, comparePeriodTo, base, compare, absolute, changePct, status }) => ({
    metric, unit, denominator, basePeriodFrom, basePeriodTo, comparePeriodFrom, comparePeriodTo, base, compare, absolute, changePct, status
  })), [
    { metric: "revenue", unit: "KES million", denominator: "per filing period", basePeriodFrom: "2025-01-01", basePeriodTo: "2025-12-31", comparePeriodFrom: "2024-01-01", comparePeriodTo: "2024-12-31", base: 1320, compare: 1200, absolute: -120, changePct: -9.09, status: "sample" },
    { metric: "dividend_per_share", unit: "KES per share", denominator: "per filing period", basePeriodFrom: "2025-01-01", basePeriodTo: "2025-12-31", comparePeriodFrom: "2024-01-01", comparePeriodTo: "2024-12-31", base: 0.55, compare: 0.5, absolute: -0.05, changePct: -9.09, status: "sample" }
  ]);

  const crossCurrencyFixture = structuredClone(fixture);
  crossCurrencyFixture.documents.find((document) => document.id === "sample-nse-result-2024").currency = "USD";
  const crossCurrencyDB = createWorkerD1();
  let crossCurrencyAssetFetches = 0;
  const workerCrossCurrencyResponse = await worker.fetch(new Request("https://portfolio.example" + comparisonPath, {
    headers: { cookie: "__Host-admin_session=" + workerSessionToken }
  }), {
    DB: crossCurrencyDB,
    ASSETS: {
      async fetch(request) {
        assert.equal(new URL(request.url).pathname, "/data/document-desk.json");
        crossCurrencyAssetFetches++;
        return Response.json(crossCurrencyFixture);
      }
    }
  });
  const workerCrossCurrencyComparison = await workerCrossCurrencyResponse.json();
  assert.equal(workerCrossCurrencyResponse.status, 200);
  assert.equal(crossCurrencyAssetFetches, 1, "cross-currency cold-start route should seed the isolated D1 fixture.");
  assert.deepEqual(stableComparison(nodeCrossCurrencyComparison), stableComparison(workerCrossCurrencyComparison));
  for (const comparison of [nodeCrossCurrencyComparison, workerCrossCurrencyComparison]) {
    assert.equal(comparison.status, "unavailable");
    assert.equal(comparison.currency, null);
    assert.equal(comparison.periodsAligned, true);
    assert.deepEqual(comparison.rows, []);
    assert.deepEqual(comparison.reasons, [
      "Currencies differ; comparison was not run.",
      "No comparable facts with matching units, evidence states and denominators."
    ]);
  }

  const factPeriodFixture = structuredClone(fixture);
  const factPeriodCompareDocument = factPeriodFixture.documents.find((document) => document.id === "sample-nse-result-2024");
  factPeriodCompareDocument.facts[0].periodFrom = "2024-10-01";
  factPeriodCompareDocument.facts[0].periodTo = "2024-12-31";
  const factPeriodDB = createWorkerD1();
  let factPeriodAssetFetches = 0;
  const workerFactPeriodResponse = await worker.fetch(new Request("https://portfolio.example" + comparisonPath, {
    headers: { cookie: "__Host-admin_session=" + workerSessionToken }
  }), {
    DB: factPeriodDB,
    ASSETS: {
      async fetch(request) {
        assert.equal(new URL(request.url).pathname, "/data/document-desk.json");
        factPeriodAssetFetches++;
        return Response.json(factPeriodFixture);
      }
    }
  });
  const workerFactPeriodMismatchComparison = await workerFactPeriodResponse.json();
  assert.equal(workerFactPeriodResponse.status, 200);
  assert.equal(factPeriodAssetFetches, 1, "fact-period cold-start route should seed the isolated D1 fixture.");
  assert.deepEqual(stableComparison(nodeFactPeriodMismatchComparison), stableComparison(workerFactPeriodMismatchComparison));
  for (const comparison of [nodeFactPeriodMismatchComparison, workerFactPeriodMismatchComparison]) {
    assert.equal(comparison.status, "unavailable");
    assert.equal(comparison.periodsAligned, false);
    assert.deepEqual(comparison.rows, []);
    assert.deepEqual(comparison.reasons, [
      "revenue: fact periods differ or are invalid; comparison was not run.",
      "No comparable facts with matching units, evidence states and denominators."
    ]);
  }

  const duplicateMetricFixture = structuredClone(fixture);
  const duplicateBaseDocument = duplicateMetricFixture.documents.find((document) => document.id === "sample-nse-result-2025");
  duplicateBaseDocument.facts.push({ ...duplicateBaseDocument.facts[0], value: duplicateBaseDocument.facts[0].value + 1 });
  const duplicateMetricDB = createWorkerD1();
  const workerDuplicateMetricResponse = await worker.fetch(new Request("https://portfolio.example" + comparisonPath, {
    headers: { cookie: "__Host-admin_session=" + workerSessionToken }
  }), {
    DB: duplicateMetricDB,
    ASSETS: { async fetch() { return Response.json(duplicateMetricFixture); } }
  });
  const workerDuplicateMetricComparison = await workerDuplicateMetricResponse.json();
  assert.equal(workerDuplicateMetricResponse.status, 200);
  assert.deepEqual(stableComparison(nodeDuplicateMetricComparison), stableComparison(workerDuplicateMetricComparison));
  for (const comparison of [nodeDuplicateMetricComparison, workerDuplicateMetricComparison]) {
    assert.equal(comparison.status, "unavailable");
    assert.equal(comparison.periodsAligned, true);
    assert.deepEqual(comparison.rows, []);
    assert.deepEqual(comparison.reasons, [
      "Duplicate fact metrics (revenue) make the comparison ambiguous; no rows were calculated.",
      "No comparable facts with matching units, evidence states and denominators."
    ]);
  }
});
