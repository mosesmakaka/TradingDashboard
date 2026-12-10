/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/market-data-dispatch.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const marketData = require("../scripts/market-data.js");
const apiKey = "test-only-rapidapi-key";
const asOf = "2026-10-13T10:30:00.000Z";

function d1(db) {
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        first() { return statement.get(...values) || null; },
        all() { return { results: statement.all(...values) }; },
        run() {
          const result = statement.run(...values);
          return { meta: { changes: Number(result.changes) } };
        }
      };
    }
  };
}

test("Worker quote refresh handles success and quota failure without persisting tenant prices", async t => {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  sqlite.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, status TEXT NOT NULL);
    CREATE TABLE credentials (id TEXT PRIMARY KEY, user_id TEXT NOT NULL);
    CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, credential_id TEXT NOT NULL, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE user_dashboard_data (user_id TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (user_id, key));
  `);

  const users = [
    { id: "refresh-user-one", token: "refresh-session-one", privateTag: "private-one" },
    { id: "refresh-user-two", token: "refresh-session-two", privateTag: "private-two" }
  ];
  const originalPrices = new Map();
  for (const user of users) {
    const credentialId = user.id + "-key";
    const sessionHash = createHash("sha256").update(user.token).digest("hex");
    const prices = {
      privateTag: user.privateTag,
      stocks: { SCOM: { name: "Synthetic issuer" } },
      watch: {},
      snapshots: [{ date: "2026-10-12", source: "Saved account history", quotes: { SCOM: { price: 37 } } }]
    };
    const portfolio = { account: { name: user.privateTag, currency: "KES" }, trades: [] };
    sqlite.prepare("INSERT INTO users VALUES (?, 'active')").run(user.id);
    sqlite.prepare("INSERT INTO credentials VALUES (?, ?)").run(credentialId, user.id);
    sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(sessionHash, credentialId, user.id, Date.now() + 60_000);
    sqlite.prepare("INSERT INTO user_dashboard_data VALUES (?, 'portfolio', ?)").run(user.id, JSON.stringify(portfolio));
    sqlite.prepare("INSERT INTO user_dashboard_data VALUES (?, 'prices', ?)").run(user.id, JSON.stringify(prices));
    originalPrices.set(user.id, JSON.stringify(prices));
  }

  const env = { DB: d1(sqlite), RAPIDAPI_NSE_KEY: apiKey, MANSA_API_KEY: "not-selected-test-key" };
  const originalFetch = globalThis.fetch;
  const providerCalls = [];
  globalThis.fetch = async (url, init) => {
    providerCalls.push({ url: String(url), headers: init.headers });
    return Response.json({
      success: true,
      data: [{ ticker: "SCOM", price: "37.50", change: "0.20" }],
      meta: { lastUpdated: asOf },
      timestamp: asOf
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const { default: worker } = await import("../worker.mjs");
  const callRefresh = (token, origin = "https://portfolio.example", body) => worker.fetch(
    new Request("https://portfolio.example/api/refresh", {
      method: "POST",
      headers: { cookie: "__Host-admin_session=" + token, origin, "content-type": "application/json" },
      body
    }), env
  );

  const anonymous = await worker.fetch(new Request("https://portfolio.example/api/refresh", { method: "POST" }), env);
  assert.equal(anonymous.status, 401);
  assert.equal(providerCalls.length, 0);

  const response = await callRefresh("refresh-session-one");
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.report.cacheHit, false);
  assert.deepEqual(result.report.updated, ["SCOM"]);
  assert.equal(providerCalls.length, 1);
  assert.equal(providerCalls[0].url, marketData.constants.RAPIDAPI_ENDPOINT);
  assert.equal(providerCalls[0].headers["X-RapidAPI-Key"], apiKey);
  assert.equal(providerCalls[0].headers["X-RapidAPI-Host"], marketData.constants.RAPIDAPI_HOST);
  assert.equal(new URL(providerCalls[0].url).searchParams.has("key"), false);
  assert.equal(result.prices.privateTag, "private-one");
  const returnedSnapshot = result.prices.snapshots.find(snapshot => snapshot.source === marketData.constants.RAPIDAPI_SOURCE);
  assert.ok(returnedSnapshot);
  assert.equal(returnedSnapshot.quotes.SCOM.price, 37.5);
  assert.equal(returnedSnapshot.asOf, asOf);

  for (const user of users) {
    const saved = sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get(user.id).value;
    assert.equal(saved, originalPrices.get(user.id), "refresh must not write shared quotes into an account-specific row");
  }
  const sharedCache = JSON.parse(sqlite.prepare("SELECT value FROM app_meta WHERE key = 'rapidapi_nse_quotes_v1'").get().value);
  assert.equal(sharedCache.provider, "RapidAPI");
  assert.equal(sharedCache.quotes.SCOM.price, 37.5);
  assert.doesNotMatch(JSON.stringify(sharedCache), /private-one|private-two|refresh-user|refresh-session|test-only-rapidapi-key/);
  const archive = JSON.parse(sqlite.prepare("SELECT value FROM app_meta WHERE key = 'nse-day/2026-10-13'").get().value);
  assert.equal(archive.quotes.SCOM.price, 37.5);

  const otherTenantPrices = await worker.fetch(new Request("https://portfolio.example/data/prices.json", {
    headers: { cookie: "__Host-admin_session=refresh-session-two" }
  }), env);
  assert.equal(otherTenantPrices.status, 200);
  const otherTenant = await otherTenantPrices.json();
  assert.equal(otherTenant.privateTag, "private-two");
  assert.equal(otherTenant.snapshots.find(snapshot => snapshot.source === marketData.constants.RAPIDAPI_SOURCE).quotes.SCOM.price, 37.5);

  const cacheBeforeRejected = sqlite.prepare("SELECT value FROM app_meta WHERE key = 'rapidapi_nse_quotes_v1'").get().value;
  const rejected = await callRefresh("refresh-session-two", "https://attacker.example", "{ malformed JSON");
  assert.equal(rejected.status, 403);
  assert.deepEqual(await rejected.json(), { error: "Request origin not allowed." });
  assert.equal(providerCalls.length, 1);
  assert.equal(sqlite.prepare("SELECT value FROM app_meta WHERE key = 'rapidapi_nse_quotes_v1'").get().value, cacheBeforeRejected);

  const cacheBeforeQuota = JSON.parse(cacheBeforeRejected);
  cacheBeforeQuota.fetchedAt = Date.now() - 31 * 60 * 1000;
  sqlite.prepare("UPDATE app_meta SET value = ? WHERE key = 'rapidapi_nse_quotes_v1'")
    .run(JSON.stringify(cacheBeforeQuota));
  const archiveBeforeQuota = sqlite.prepare("SELECT value FROM app_meta WHERE key = 'nse-day/2026-10-13'").get().value;
  globalThis.fetch = async (url, init) => {
    providerCalls.push({ url: String(url), headers: init.headers });
    return new Response("quota exceeded", { status: 429 });
  };

  const quotaFailure = await callRefresh("refresh-session-one");
  assert.equal(quotaFailure.status, 429);
  assert.match((await quotaFailure.json()).error, /request quota was reached/i);
  assert.equal(providerCalls.length, 2);

  const dataDir = mkdtempSync(join(tmpdir(), "td-refresh-parity-"));
  const setupToken = "market-parity-test-enrollment-token";
  const { createServer } = require("../server.js");
  const server = createServer({
    dataDir,
    env: { AUTH_SETUP_TOKEN: setupToken, RAPIDAPI_NSE_KEY: apiKey },
    fetchImpl: (...args) => globalThis.fetch(...args),
    webauthn: {
      generateRegistrationOptions: async () => ({ challenge: "market-parity-test" }),
      verifyRegistrationResponse: async ({ response }) => ({
        verified: true,
        registrationInfo: {
          credential: { id: response.id, publicKey: Buffer.from("test-key"), counter: 0 },
          userVerified: true, credentialDeviceType: "singleDevice", credentialBackedUp: false
        }
      })
    }
  });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    rmSync(dataDir, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const host = "127.0.0.1:" + server.address().port;
  const origin = "http://" + host;
  server.setAllowedHosts([host]);
  const post = (route, body, cookie) => originalFetch(origin + route, {
    method: "POST",
    headers: { origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body)
  });
  const options = await post("/auth/register/options", { setupToken });
  assert.equal(options.status, 200);
  const registered = await post("/auth/register/verify", {
    attemptId: (await options.json()).attemptId,
    response: { id: "market-parity-test", response: { transports: [] } }
  });
  assert.equal(registered.status, 200);
  const cookie = registered.headers.get("set-cookie").split(";")[0];
  const nodeInsights = await post("/api/insights", { question: "Test" }, cookie);
  const workerInsights = await worker.fetch(new Request("https://portfolio.example/api/insights", {
    method: "POST",
    headers: {
      origin: "https://portfolio.example",
      cookie: "__Host-admin_session=refresh-session-one",
      "content-type": "application/json"
    },
    body: JSON.stringify({ question: "Test" })
  }), env);
  assert.equal(nodeInsights.status, 410, "Node uses local assistance");
  assert.equal(workerInsights.status, 503, "Worker inference is unavailable without an enabled binding");
  assert.equal(providerCalls.length, 2, "disabled assistance does not call the quote provider");


  for (const [providerStatus, expectedStatus] of [[429, 429], [500, 502], [403, 503]]) {
    globalThis.fetch = async () => new Response("synthetic upstream failure", { status: providerStatus });
    const nodeResponse = await post("/api/refresh", {}, cookie);
    const workerResponse = await callRefresh("refresh-session-one");
    assert.equal(nodeResponse.status, expectedStatus);
    assert.equal(workerResponse.status, expectedStatus);
    assert.deepEqual(await nodeResponse.json(), await workerResponse.json());
  }

  assert.equal(sqlite.prepare("SELECT value FROM app_meta WHERE key = 'rapidapi_nse_quotes_v1'").get().value, JSON.stringify(cacheBeforeQuota));
  assert.equal(sqlite.prepare("SELECT value FROM app_meta WHERE key = 'nse-day/2026-10-13'").get().value, archiveBeforeQuota);
  for (const user of users) {
    const saved = sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get(user.id).value;
    assert.equal(saved, originalPrices.get(user.id), "quota failure must preserve every tenant's saved prices");
  }

  const nodeCache = require("../scripts/node-market-cache").createNodeMarketCache(dataDir);
  nodeCache.write(cacheBeforeQuota);
  const nodePricesBeforeResponse = await originalFetch(origin + "/data/prices.json", { headers: { cookie } });
  assert.equal(nodePricesBeforeResponse.status, 200);
  const nodePricesBefore = await nodePricesBeforeResponse.json();
  const workerCacheBeforeInvalid = sqlite.prepare("SELECT value FROM app_meta WHERE key = 'rapidapi_nse_quotes_v1'").get().value;
  const archiveBeforeInvalid = sqlite.prepare("SELECT value FROM app_meta WHERE key = 'nse-day/2026-10-13'").get().value;
  globalThis.fetch = async (url, init) => {
    providerCalls.push({ url: String(url), headers: init.headers });
    return Response.json({
      success: true,
      data: [{ ticker: "SCOM", price: null }],
      meta: { lastUpdated: asOf },
      timestamp: asOf
    });
  };
  const providerCallsBeforeInvalid = providerCalls.length;
  const nodeInvalidPayload = await post("/api/refresh", {}, cookie);
  const workerInvalidPayload = await callRefresh("refresh-session-one");
  assert.equal(providerCalls.length, providerCallsBeforeInvalid + 2, "both runtimes must request and validate the malformed upstream payload");
  assert.equal(nodeInvalidPayload.status, 502);
  assert.equal(workerInvalidPayload.status, 502);
  const nodeInvalidBody = await nodeInvalidPayload.json();
  const workerInvalidBody = await workerInvalidPayload.json();
  assert.deepEqual(nodeInvalidBody, workerInvalidBody);
  assert.match(nodeInvalidBody.error, /no usable NSE ticker and price pairs/i);
  assert.deepEqual(nodeCache.read(), cacheBeforeQuota, "malformed HTTP 200 must not replace the stale Node cache");
  assert.equal(sqlite.prepare("SELECT value FROM app_meta WHERE key = 'rapidapi_nse_quotes_v1'").get().value, workerCacheBeforeInvalid,
    "malformed HTTP 200 must not replace the stale Worker cache");
  assert.equal(sqlite.prepare("SELECT value FROM app_meta WHERE key = 'nse-day/2026-10-13'").get().value, archiveBeforeInvalid,
    "malformed HTTP 200 must not replace the last good Worker archive");
  for (const user of users) {
    const saved = sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get(user.id).value;
    assert.equal(saved, originalPrices.get(user.id), "malformed HTTP 200 must preserve every tenant's saved prices");
  }
  const nodePricesAfterResponse = await originalFetch(origin + "/data/prices.json", { headers: { cookie } });
  assert.equal(nodePricesAfterResponse.status, 200);
  assert.deepEqual(await nodePricesAfterResponse.json(), nodePricesBefore, "malformed HTTP 200 must preserve Node account prices");
});
