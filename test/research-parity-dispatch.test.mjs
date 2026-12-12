/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/research-parity-dispatch.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import serverModule from "../server.js";
import worker from "../worker.mjs";

const { createServer } = serverModule;
const token = "research-parity-dispatch-session";
const origin = "https://portfolio.example";
const endpoint = "/api/v1/research/order-preview";
const positionSizeEndpoint = "/api/v1/research/position-size";
const invalidInput = {
  ticker: "SCOM",
  side: "buy",
  quantity: 10,
  price: 20,
  feePct: 1.6,
  accountId: "must-not-be-accepted"
};

function d1(sqlite, queries) {
  return {
    prepare(sql) {
      queries.push(sql);
      const statement = sqlite.prepare(sql);
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        first() { return statement.get(...values) ?? null; },
        all() { return { results: statement.all(...values) }; },
        run() { return { meta: { changes: Number(statement.run(...values).changes) } }; }
      };
    }
  };
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.setAllowedHosts(["127.0.0.1:" + port]);
      resolve(port);
    });
  });
}

function mockWebAuthn() {
  return {
    generateRegistrationOptions: async () => ({ challenge: "research-parity-dispatch-challenge" }),
    verifyRegistrationResponse: async ({ response }) => ({
      verified: true,
      registrationInfo: {
        credential: { id: response.id, publicKey: Buffer.from("synthetic-key"), counter: 0, transports: [] },
        userVerified: true, credentialDeviceType: "singleDevice", credentialBackedUp: false
      }
    })
  };
}

async function responseResult(response) {
  return { status: response.status, body: await response.json() };
}

test("Node and Worker preserve research validation and result contracts", async t => {
  const directory = mkdtempSync(join(tmpdir(), "research-parity-dispatch-"));
  let searchAdapter;
  const server = createServer({
    env: { AUTH_SETUP_TOKEN: "research-parity-setup-token-123456" },
    dataDir: directory,
    webauthn: mockWebAuthn(),
    vectorAdapter: { searchDocuments: (...args) => searchAdapter.searchDocuments(...args) }
  });
  const port = await listen(server);
  const nodeOrigin = "http://127.0.0.1:" + port;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });

  const setupOptions = await fetch(nodeOrigin + "/auth/register/options", {
    method: "POST",
    headers: { origin: nodeOrigin, "content-type": "application/json" },
    body: JSON.stringify({ setupToken: "research-parity-setup-token-123456" })
  }).then(response => response.json());
  const registration = await fetch(nodeOrigin + "/auth/register/verify", {
    method: "POST",
    headers: { origin: nodeOrigin, "content-type": "application/json" },
    body: JSON.stringify({ attemptId: setupOptions.attemptId, response: { id: "research-parity-key" } })
  });
  assert.equal(registration.status, 200);
  const nodeCookie = registration.headers.get("set-cookie").split(";")[0];

  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sqlite.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  }
  sqlite.prepare("INSERT INTO credentials VALUES (?, 'fixture', 0, '[]', 'Research fixture', '2026-12-10', 'singleDevice', 0, ?)")
    .run("research-parity-key", "legacy-owner");
  sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)")
    .run(createHash("sha256").update(token).digest("hex"), "research-parity-key", Date.now() + 60_000, "legacy-owner");
  const queries = [];
  const assetPaths = [];
  const env = {
    DB: d1(sqlite, queries),
    ASSETS: { async fetch(request) {
      const path = new URL(request.url).pathname;
      assetPaths.push(path);
      if (path === "/data/portfolio.json") { return Response.json({ account: { cash: 0, currency: "KES" }, trades: [] }); }
      if (path === "/data/prices.json") { return Response.json({ stocks: {}, snapshots: [] }); }
      assert.fail("Unexpected Worker asset request: " + path);
    } }
  };

  const tenantFileReads = [];
  const originalReadFileSync = fs.readFileSync;
  let nodeResponse;
  fs.readFileSync = function (file, ...args) {
    if (["portfolio.json", "prices.json"].includes(String(file).split(/[\\/]/).at(-1))) { tenantFileReads.push(String(file)); }
    return originalReadFileSync.call(this, file, ...args);
  };
  try {
    nodeResponse = await fetch(nodeOrigin + endpoint, {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(invalidInput)
    });
  } finally {
    fs.readFileSync = originalReadFileSync;
  }
  const workerResponse = await worker.fetch(new Request(origin + endpoint, {
    method: "POST",
    headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
    body: JSON.stringify(invalidInput)
  }), env);
  const nodeResult = await responseResult(nodeResponse);
  const workerResult = await responseResult(workerResponse);

  assert.deepEqual(workerResult, nodeResult);
  assert.deepEqual(nodeResult, { status: 400, body: { error: "Unexpected input field." } });
  assert.deepEqual(tenantFileReads, [], "Node must reject before reading tenant portfolio or price files");
  assert.deepEqual(queries, [
    "SELECT user_id, credential_id, expires_at FROM sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.status='active' AND c.id=sessions.credential_id AND c.user_id=sessions.user_id)"
  ], "validation must happen before tenant portfolio or price queries");

  queries.length = 0;
  assetPaths.length = 0;
  tenantFileReads.length = 0;
  let nodeCatalogResponse;
  fs.readFileSync = function (file, ...args) {
    if (["portfolio.json", "prices.json"].includes(String(file).split(/[\\/]/).at(-1))) { tenantFileReads.push(String(file)); }
    return originalReadFileSync.call(this, file, ...args);
  };
  try {
    nodeCatalogResponse = await fetch(nodeOrigin + "/api/v1/research", {
      headers: { cookie: nodeCookie }
    });
  } finally {
    fs.readFileSync = originalReadFileSync;
  }
  const workerCatalogResponse = await worker.fetch(new Request(origin + "/api/v1/research", {
    headers: { cookie: "__Host-admin_session=" + token }
  }), env);
  const nodeCatalog = await responseResult(nodeCatalogResponse);
  const workerCatalog = await responseResult(workerCatalogResponse);
  const expectedCatalogTools = [
    { tool: "breadth", fields: [] }, { tool: "movers", fields: [] },
    { tool: "momentum", fields: ["ticker", "periods"] }, { tool: "drawdown", fields: ["ticker", "periods"] },
    { tool: "breakout", fields: ["ticker", "periods"] },
    { tool: "relative-strength", fields: ["ticker", "benchmark", "periods"] },
    { tool: "correlation", fields: ["ticker", "benchmark", "periods"] }, { tool: "concentration", fields: [] },
    { tool: "stress", fields: ["shockPct", "ticker?"] }, { tool: "exit-targets", fields: ["feePct", "returnPct"] },
    { tool: "allocation-drift", fields: ["ticker", "targetPct"] },
    { tool: "position-size", fields: ["entry", "stop", "riskBudget", "feePct"] },
    { tool: "reward-risk", fields: ["entry", "stop", "target", "feePct"] },
    { tool: "book-fill", fields: ["ticker", "side", "quantity"] },
    { tool: "order-preview", fields: ["ticker", "side", "quantity", "price", "feePct"] }
  ];
  assert.deepEqual(nodeCatalog, workerCatalog, "authenticated Node and Worker catalogs must match exactly");
  assert.equal(nodeCatalog.status, 200);
  assert.equal(nodeCatalog.body.version, 1);
  assert.deepEqual(nodeCatalog.body.tools, expectedCatalogTools, "the iPhone-visible tool IDs and submitted fields are a pinned contract");
  assert.deepEqual(nodeCatalog.body.alpha.tools.map(tool => tool.tool), ["radar", "screener"]);
  assert.deepEqual(tenantFileReads, [], "catalog reads must not load tenant portfolio or quote files");
  assert.deepEqual(assetPaths, [], "catalog reads must not initialize Worker tenant assets");
  assert.deepEqual(queries, [
    "SELECT user_id, credential_id, expires_at FROM sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.status='active' AND c.id=sessions.credential_id AND c.user_id=sessions.user_id)"
  ], "catalog reads authenticate without tenant data queries");

  const portfolio = {
    account: { cash: 120, currency: "KES" },
    trades: [{ id: "synthetic-aaa-buy", ticker: "AAA", side: "buy", qty: 3, price: 10, total: 33, date: "2026-12-01" }],
    orderBook: { ticker: "AAA", capturedAt: "2026-12-10T10:00:00Z", bids: [[10, 2]], offers: [[11, 1], [10.5, 2]] }
  };
  const prices = {
    stocks: { AAA: { name: "Synthetic issuer" } },
    snapshots: [{ date: "2026-12-10", source: "synthetic-test", quotes: { AAA: { price: 10, source: "synthetic-test" } } }]
  };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(portfolio));
  writeFileSync(join(directory, "prices.json"), JSON.stringify(prices));
  sqlite.prepare("INSERT INTO user_dashboard_data (user_id, key, value) VALUES (?, ?, ?)")
    .run("legacy-owner", "portfolio", JSON.stringify(portfolio));
  sqlite.prepare("INSERT INTO user_dashboard_data (user_id, key, value) VALUES (?, ?, ?)")
    .run("legacy-owner", "prices", JSON.stringify(prices));
  const storePrices = value => {
    writeFileSync(join(directory, "prices.json"), JSON.stringify(value));
    sqlite.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'prices'")
      .run(JSON.stringify(value), "legacy-owner");
  };
  assert.deepEqual(sqlite.prepare("SELECT key FROM user_dashboard_data WHERE user_id = ? ORDER BY key").all("legacy-owner").map(row => row.key), ["portfolio", "prices"]);

  const validInput = { ticker: "AAA", side: "sell", quantity: 4, price: 10, feePct: 2 };
  const [nodePreviewResponse, workerPreviewResponse] = await Promise.all([
    fetch(nodeOrigin + endpoint, {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(validInput)
    }),
    worker.fetch(new Request(origin + endpoint, {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(validInput)
    }), env)
  ]);
  const nodePreview = await responseResult(nodePreviewResponse);
  const workerPreview = await responseResult(workerPreviewResponse);
  assert.deepEqual(workerPreview, nodePreview, JSON.stringify({ queries, nodePreview, workerPreview }));
  assert.equal(nodePreview.status, 200);
  assert.deepEqual(nodePreview.body.result, {
    gross: 40, fees: 0.8, cashAfter: 159.2, sharesAfter: -1, affordable: true, inventoryAvailable: false
  });
  assert.deepEqual(assetPaths, ["/data/portfolio.json", "/data/prices.json"], "owner bootstrap reads seed assets but INSERT OR IGNORE preserves the paired D1 fixture");

  const tenantPortfolioBeforeBuyPreview = readFileSync(join(directory, "portfolio.json"), "utf8");
  const workerPortfolioBeforeBuyPreview = sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value;
  const tenantPricesBeforeBuyPreview = readFileSync(join(directory, "prices.json"), "utf8");
  const workerPricesBeforeBuyPreview = sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value;
  const buyPreviewInput = { ticker: "AAA", side: "buy", quantity: 20, price: 10, feePct: 2 };
  const [nodeBuyPreviewResponse, workerBuyPreviewResponse] = await Promise.all([
    fetch(nodeOrigin + endpoint, {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(buyPreviewInput)
    }),
    worker.fetch(new Request(origin + endpoint, {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(buyPreviewInput)
    }), env)
  ]);
  const nodeBuyPreview = await responseResult(nodeBuyPreviewResponse);
  const workerBuyPreview = await responseResult(workerBuyPreviewResponse);
  assert.deepEqual(workerBuyPreview, nodeBuyPreview, JSON.stringify({ nodeBuyPreview, workerBuyPreview }));
  assert.equal(nodeBuyPreview.status, 200);
  assert.deepEqual(nodeBuyPreview.body, {
    version: 1, tool: "order-preview", inputs: buyPreviewInput, currency: "KES",
    quoteDate: "2026-12-10", sources: ["synthetic-test"], cashAsOf: null,
    result: { gross: 200, fees: 4, cashAfter: -84, sharesAfter: 23, affordable: false, inventoryAvailable: true }
  });
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), tenantPortfolioBeforeBuyPreview,
    "buy preview must not persist simulated cash or shares to Node tenant data");
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPortfolioBeforeBuyPreview, "buy preview must not persist simulated cash or shares to Worker tenant data");

  const outOfRangePreviewInput = { ticker: "AAA", side: "buy", quantity: 10_000_000, price: 100_000_000, feePct: 0 };
  const [nodeOutOfRangePreviewResponse, workerOutOfRangePreviewResponse] = await Promise.all([
    fetch(nodeOrigin + endpoint, {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(outOfRangePreviewInput)
    }),
    worker.fetch(new Request(origin + endpoint, {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(outOfRangePreviewInput)
    }), env)
  ]);
  const nodeOutOfRangePreview = await responseResult(nodeOutOfRangePreviewResponse);
  const workerOutOfRangePreview = await responseResult(workerOutOfRangePreviewResponse);
  assert.deepEqual(workerOutOfRangePreview, nodeOutOfRangePreview);
  assert.deepEqual(nodeOutOfRangePreview, {
    status: 200,
    body: {
      version: 1, tool: "order-preview", inputs: outOfRangePreviewInput, currency: "KES",
      quoteDate: "2026-12-10", sources: ["synthetic-test"], cashAsOf: null,
      result: { status: "amount_out_of_range" }
    }
  });
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), tenantPortfolioBeforeBuyPreview,
    "unrepresentable order preview must not persist simulated Node portfolio values");
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPortfolioBeforeBuyPreview, "unrepresentable order preview must not persist simulated Worker portfolio values");
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), tenantPricesBeforeBuyPreview,
    "unrepresentable order preview must not modify Node quote data");
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    workerPricesBeforeBuyPreview, "unrepresentable order preview must not modify Worker quote data");

  const positionSizeInput = { entry: 20, stop: 18, riskBudget: 10, feePct: 1 };
  const [nodeSizeResponse, workerSizeResponse] = await Promise.all([
    fetch(nodeOrigin + positionSizeEndpoint, {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(positionSizeInput)
    }),
    worker.fetch(new Request(origin + positionSizeEndpoint, {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(positionSizeInput)
    }), env)
  ]);
  const nodeSize = await responseResult(nodeSizeResponse);
  const workerSize = await responseResult(workerSizeResponse);
  assert.deepEqual(workerSize, nodeSize);
  assert.equal(nodeSize.status, 200);
  assert.deepEqual(nodeSize.body, {
    version: 1, tool: "position-size", inputs: positionSizeInput, currency: "KES",
    quoteDate: "2026-12-10", sources: ["synthetic-test"], cashAsOf: null,
    result: { shares: 4, byCash: 5, byRisk: 4, entryCost: 80.8, modeledStopLoss: 9.52 }
  });

  const unsafeSizeInput = { entry: 0.00010000000000000002, stop: 0.0001, riskBudget: 1e12, feePct: 0 };
  const [nodeUnsafeSizeResponse, workerUnsafeSizeResponse] = await Promise.all([
    fetch(nodeOrigin + positionSizeEndpoint, {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(unsafeSizeInput)
    }),
    worker.fetch(new Request(origin + positionSizeEndpoint, {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(unsafeSizeInput)
    }), env)
  ]);
  const nodeUnsafeSize = await responseResult(nodeUnsafeSizeResponse);
  const workerUnsafeSize = await responseResult(workerUnsafeSizeResponse);
  assert.deepEqual(workerUnsafeSize, nodeUnsafeSize);
  assert.equal(nodeUnsafeSize.status, 200);
  assert.deepEqual(nodeUnsafeSize.body.result, { status: "numeric_out_of_range" });

  const tenantReadsBeforeInvalidSize = tenantFileReads.length;
  const assetReadsBeforeInvalidSize = assetPaths.length;
  const workerQueriesBeforeInvalidSize = queries.length;
  const invalidSizeInput = { ...positionSizeInput, stop: positionSizeInput.entry };
  const [nodeInvalidSizeResponse, workerInvalidSizeResponse] = await Promise.all([
    fetch(nodeOrigin + positionSizeEndpoint, {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(invalidSizeInput)
    }),
    worker.fetch(new Request(origin + positionSizeEndpoint, {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(invalidSizeInput)
    }), env)
  ]);
  const nodeInvalidSize = await responseResult(nodeInvalidSizeResponse);
  const workerInvalidSize = await responseResult(workerInvalidSizeResponse);
  assert.deepEqual(workerInvalidSize, nodeInvalidSize);
  assert.deepEqual(nodeInvalidSize, { status: 400, body: { error: "Stop must be below entry for a long position." } });
  assert.equal(tenantFileReads.length, tenantReadsBeforeInvalidSize, "invalid sizing inputs must be rejected before Node reads tenant files");
  assert.equal(assetPaths.length, assetReadsBeforeInvalidSize, "invalid sizing inputs must be rejected before Worker asset reads");
  assert.ok(queries.slice(workerQueriesBeforeInvalidSize).every(query => query.includes("FROM sessions WHERE token_hash")), "invalid sizing inputs must be rejected before Worker tenant queries");

  const rewardRiskEndpoint = "/api/v1/research/reward-risk";
  const rewardRiskInput = { entry: 20, stop: 18, target: 23, feePct: 1 };
  const [nodeRewardRiskResponse, workerRewardRiskResponse] = await Promise.all([
    fetch(nodeOrigin + rewardRiskEndpoint, {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(rewardRiskInput)
    }),
    worker.fetch(new Request(origin + rewardRiskEndpoint, {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(rewardRiskInput)
    }), env)
  ]);
  const nodeRewardRisk = await responseResult(nodeRewardRiskResponse);
  const workerRewardRisk = await responseResult(workerRewardRiskResponse);
  assert.deepEqual(workerRewardRisk, nodeRewardRisk);
  assert.equal(nodeRewardRisk.status, 200);
  assert.deepEqual(nodeRewardRisk.body, {
    version: 1, tool: "reward-risk", inputs: rewardRiskInput, currency: "KES",
    quoteDate: "2026-12-10", sources: ["synthetic-test"], cashAsOf: null,
    result: { riskPerShare: 20 * 1.01 - 18 * 0.99, rewardPerShare: 23 * 0.99 - 20 * 1.01,
      rewardRisk: (23 * 0.99 - 20 * 1.01) / (20 * 1.01 - 18 * 0.99) }
  });

  const tenantReadsBeforeInvalidRewardRisk = tenantFileReads.length;
  const assetReadsBeforeInvalidRewardRisk = assetPaths.length;
  const workerQueriesBeforeInvalidRewardRisk = queries.length;
  const invalidRewardRiskInput = { ...rewardRiskInput, target: rewardRiskInput.entry };
  const [nodeInvalidRewardRiskResponse, workerInvalidRewardRiskResponse] = await Promise.all([
    fetch(nodeOrigin + rewardRiskEndpoint, {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(invalidRewardRiskInput)
    }),
    worker.fetch(new Request(origin + rewardRiskEndpoint, {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(invalidRewardRiskInput)
    }), env)
  ]);
  const nodeInvalidRewardRisk = await responseResult(nodeInvalidRewardRiskResponse);
  const workerInvalidRewardRisk = await responseResult(workerInvalidRewardRiskResponse);
  assert.deepEqual(workerInvalidRewardRisk, nodeInvalidRewardRisk);
  assert.deepEqual(nodeInvalidRewardRisk, { status: 400, body: { error: "Target must be above entry." } });
  assert.equal(tenantFileReads.length, tenantReadsBeforeInvalidRewardRisk, "invalid reward-risk inputs must be rejected before Node reads tenant files");
  assert.equal(assetPaths.length, assetReadsBeforeInvalidRewardRisk, "invalid reward-risk inputs must be rejected before Worker asset reads");
  assert.ok(queries.slice(workerQueriesBeforeInvalidRewardRisk).every(query => query.includes("FROM sessions WHERE token_hash")), "invalid reward-risk inputs must be rejected before Worker tenant queries");

  const bookFillEndpoint = "/api/v1/research/book-fill";
  const bookFillInput = { ticker: "AAA", side: "buy", quantity: 4 };
  const nodePortfolioBeforeBookFill = readFileSync(join(directory, "portfolio.json"), "utf8");
  const workerPortfolioBeforeBookFill = sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value;
  const [nodeBookFillResponse, workerBookFillResponse] = await Promise.all([
    fetch(nodeOrigin + bookFillEndpoint, {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(bookFillInput)
    }),
    worker.fetch(new Request(origin + bookFillEndpoint, {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(bookFillInput)
    }), env)
  ]);
  const nodeBookFill = await responseResult(nodeBookFillResponse);
  const workerBookFill = await responseResult(workerBookFillResponse);
  assert.deepEqual(workerBookFill, nodeBookFill);
  assert.equal(nodeBookFill.status, 200);
  assert.deepEqual(nodeBookFill.body, {
    version: 1, tool: "book-fill", inputs: bookFillInput, currency: "KES",
    quoteDate: "2026-12-10", sources: ["synthetic-test"], cashAsOf: null,
    result: { capturedAt: "2026-12-10T10:00:00Z", filled: 3, remaining: 1, gross: 32,
      averagePrice: 32 / 3, fills: [{ price: 10.5, quantity: 2 }, { price: 11, quantity: 1 }] }
  });

  const unavailableBookInput = { ticker: "ZZZ", side: "buy", quantity: 4 };
  const [nodeUnavailableBookResponse, workerUnavailableBookResponse] = await Promise.all([
    fetch(nodeOrigin + bookFillEndpoint, {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(unavailableBookInput)
    }),
    worker.fetch(new Request(origin + bookFillEndpoint, {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(unavailableBookInput)
    }), env)
  ]);
  const nodeUnavailableBook = await responseResult(nodeUnavailableBookResponse);
  const workerUnavailableBook = await responseResult(workerUnavailableBookResponse);
  assert.deepEqual(workerUnavailableBook, nodeUnavailableBook);
  assert.equal(nodeUnavailableBook.status, 200);
  assert.equal(nodeUnavailableBook.body.result.status, "book_unavailable");
  assert.deepEqual(readFileSync(join(directory, "portfolio.json"), "utf8"), nodePortfolioBeforeBookFill);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value, workerPortfolioBeforeBookFill);

  const extremePortfolio = JSON.parse(nodePortfolioBeforeBookFill);
  extremePortfolio.orderBook.offers = [[1e308, 2]];
  const extremePortfolioJson = JSON.stringify(extremePortfolio);
  writeFileSync(join(directory, "portfolio.json"), extremePortfolioJson);
  sqlite.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'portfolio'")
    .run(extremePortfolioJson, "legacy-owner");
  const extremeNodeBefore = readFileSync(join(directory, "portfolio.json"), "utf8");
  const extremeWorkerBefore = sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value;
  const [nodeExtremeBookResponse, workerExtremeBookResponse] = await Promise.all([
    fetch(nodeOrigin + bookFillEndpoint, {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(bookFillInput)
    }),
    worker.fetch(new Request(origin + bookFillEndpoint, {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(bookFillInput)
    }), env)
  ]);
  const nodeExtremeBook = await responseResult(nodeExtremeBookResponse);
  const workerExtremeBook = await responseResult(workerExtremeBookResponse);
  assert.deepEqual(workerExtremeBook, nodeExtremeBook);
  assert.equal(nodeExtremeBook.status, 200);
  assert.deepEqual(nodeExtremeBook.body.result, { status: "numeric_out_of_range" });
  assert.deepEqual(readFileSync(join(directory, "portfolio.json"), "utf8"), extremeNodeBefore);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value, extremeWorkerBefore);
  writeFileSync(join(directory, "portfolio.json"), nodePortfolioBeforeBookFill);
  sqlite.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'portfolio'")
    .run(workerPortfolioBeforeBookFill, "legacy-owner");

  const correlationInput = { ticker: "AAA", benchmark: "BBB", periods: 5 };
  const correlationPortfolioBefore = readFileSync(join(directory, "portfolio.json"), "utf8");
  const correlationD1PortfolioBefore = sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value;
  const snapshotsWithInsufficientPairs = Array.from({ length: 6 }, (_, index) => ({
    date: "2026-12-" + String(index + 5).padStart(2, "0"), source: "synthetic-correlation",
    quotes: {
      AAA: { price: 10 + index, source: "synthetic-correlation" },
      ...(index < 5 ? { BBB: { price: 5 + index, source: "synthetic-correlation" } } : {})
    }
  }));
  storePrices({ ...prices, snapshots: snapshotsWithInsufficientPairs });
  const [nodeInsufficientCorrelationResponse, workerInsufficientCorrelationResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/correlation", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(correlationInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/correlation", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(correlationInput)
    }), env)
  ]);
  const nodeInsufficientCorrelation = await responseResult(nodeInsufficientCorrelationResponse);
  const workerInsufficientCorrelation = await responseResult(workerInsufficientCorrelationResponse);
  assert.deepEqual(workerInsufficientCorrelation, nodeInsufficientCorrelation);
  assert.equal(nodeInsufficientCorrelation.status, 200);
  assert.deepEqual(nodeInsufficientCorrelation.body, {
    version: 1, tool: "correlation", inputs: correlationInput, currency: "KES",
    quoteDate: "2026-12-10", sources: ["synthetic-correlation"], cashAsOf: null,
    result: { from: "2026-12-05", requestedIntervals: 5, observedIntervals: 5,
      pricedObservations: 6, status: "insufficient_pairs", pairs: 4 }
  });
  assert.equal(Object.hasOwn(nodeInsufficientCorrelation.body.result, "correlation"), false, "insufficient pairs must not expose a coefficient");

  const constantSnapshots = Array.from({ length: 6 }, (_, index) => ({
    date: "2026-12-" + String(index + 5).padStart(2, "0"), source: "synthetic-correlation",
    quotes: {
      AAA: { price: 25, source: "synthetic-correlation" },
      BBB: { price: 10 + index, source: "synthetic-correlation" }
    }
  }));
  storePrices({ ...prices, snapshots: constantSnapshots });
  const [nodeConstantCorrelationResponse, workerConstantCorrelationResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/correlation", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(correlationInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/correlation", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(correlationInput)
    }), env)
  ]);
  const nodeConstantCorrelation = await responseResult(nodeConstantCorrelationResponse);
  const workerConstantCorrelation = await responseResult(workerConstantCorrelationResponse);
  assert.deepEqual(workerConstantCorrelation, nodeConstantCorrelation);
  assert.equal(nodeConstantCorrelation.status, 200);
  assert.equal(nodeConstantCorrelation.body.quoteDate, "2026-12-10");
  assert.deepEqual(nodeConstantCorrelation.body.sources, ["synthetic-correlation"]);
  assert.deepEqual(nodeConstantCorrelation.body.result, {
    from: "2026-12-05", requestedIntervals: 5, observedIntervals: 5, pricedObservations: 6,
    status: "constant_series", pairs: 5, correlation: null
  });
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), correlationPortfolioBefore);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value, correlationD1PortfolioBefore);

  const missingCorrelationSource = constantSnapshots.map((snapshot,index) => index === 2
    ? {...snapshot, source:null, quotes:{AAA:{price:25}, BBB:{price:10 + index}}}
    : snapshot);
  storePrices({...prices, snapshots:missingCorrelationSource});
  const correlationNoWriteBefore = {
    nodePortfolio: readFileSync(join(directory, "portfolio.json"), "utf8"),
    nodePrices: readFileSync(join(directory, "prices.json"), "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  const [nodeMissingCorrelationSourceResponse, workerMissingCorrelationSourceResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/correlation", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(correlationInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/correlation", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(correlationInput)
    }), env)
  ]);
  const nodeMissingCorrelationSource = await responseResult(nodeMissingCorrelationSourceResponse);
  const workerMissingCorrelationSource = await responseResult(workerMissingCorrelationSourceResponse);
  assert.deepEqual(workerMissingCorrelationSource, nodeMissingCorrelationSource);
  assert.deepEqual(nodeMissingCorrelationSource.body.result, {
    from:"2026-12-05", requestedIntervals:5, observedIntervals:5, pricedObservations:6,
    status:"source_unavailable", pairs:5,
    sourceCoverage:[
      {ticker:"AAA", sources:["synthetic-correlation"], unattributedObservations:1},
      {ticker:"BBB", sources:["synthetic-correlation"], unattributedObservations:1}
    ]
  });
  assert.deepEqual(nodeMissingCorrelationSource.body.sources,["synthetic-correlation"]);
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), correlationNoWriteBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), correlationNoWriteBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    correlationNoWriteBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    correlationNoWriteBefore.workerPrices);
  storePrices(prices);

  const drawdownInput = { ticker: "AAA", periods: 5 };
  const drawdownPrices = {
    ...prices,
    snapshots: [20, 18, 15, 16, 19, 17].map((price, index) => ({
      date: "2026-12-" + String(index + 5).padStart(2, "0"), source: "synthetic-drawdown",
      quotes: { AAA: { price, source: "synthetic-drawdown" } }
    }))
  };
  storePrices(drawdownPrices);
  const drawdownBefore = {
    nodePortfolio: readFileSync(join(directory, "portfolio.json"), "utf8"),
    nodePrices: readFileSync(join(directory, "prices.json"), "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  const [nodeDrawdownResponse, workerDrawdownResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/drawdown", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(drawdownInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/drawdown", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(drawdownInput)
    }), env)
  ]);
  const nodeDrawdown = await responseResult(nodeDrawdownResponse);
  const workerDrawdown = await responseResult(workerDrawdownResponse);
  assert.deepEqual(workerDrawdown, nodeDrawdown);
  assert.deepEqual(nodeDrawdown, {
    status: 200,
    body: {
      version: 1, tool: "drawdown", inputs: drawdownInput, currency: "KES",
      quoteDate: "2026-12-10", sources: ["synthetic-drawdown"], cashAsOf: null,
      result: {
        from: "2026-12-05", requestedIntervals: 5, observedIntervals: 5, pricedObservations: 6,
        status: "ok", maxDrawdownPct: 25, peakDate: "2026-12-05", troughDate: "2026-12-07",
        currentDrawdownPct: 15
      }
    }
  });
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), drawdownBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), drawdownBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    drawdownBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    drawdownBefore.workerPrices);
  const incompleteDrawdownPrices = {
    ...drawdownPrices,
    snapshots: drawdownPrices.snapshots.map((snapshot, index) => index === 2
      ? { ...snapshot, quotes: { BBB: { price: 9, source: "synthetic-drawdown" } } }
      : snapshot)
  };
  storePrices(incompleteDrawdownPrices);
  const missingDrawdownBefore = {
    nodePortfolio: readFileSync(join(directory, "portfolio.json"), "utf8"),
    nodePrices: readFileSync(join(directory, "prices.json"), "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  const [nodeMissingDrawdownResponse, workerMissingDrawdownResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/drawdown", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(drawdownInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/drawdown", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(drawdownInput)
    }), env)
  ]);
  const nodeMissingDrawdown = await responseResult(nodeMissingDrawdownResponse);
  const workerMissingDrawdown = await responseResult(workerMissingDrawdownResponse);
  assert.deepEqual(workerMissingDrawdown, nodeMissingDrawdown);
  assert.deepEqual(nodeMissingDrawdown, {
    status: 200,
    body: {
      version: 1, tool: "drawdown", inputs: drawdownInput, currency: "KES",
      quoteDate: "2026-12-10", sources: ["synthetic-drawdown"], cashAsOf: null,
      result: {
        from: "2026-12-05", requestedIntervals: 5, observedIntervals: 5, pricedObservations: 5,
        status: "missing_quotes"
      }
    }
  });
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), missingDrawdownBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), missingDrawdownBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    missingDrawdownBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    missingDrawdownBefore.workerPrices);
  storePrices(prices);

  const relativeStrengthInput = { ticker: "AAA", benchmark: "BBB", periods: 5 };
  const relativeStrengthPrices = {
    ...prices,
    snapshots: [10, 11, 12, 13, 14, 15].map((price, index) => ({
      date: "2026-12-" + String(index + 5).padStart(2, "0"), source: "synthetic-relative-strength",
      quotes: {
        AAA: { price, source: "synthetic-relative-strength" },
        BBB: { price: 5 + index * 0.6, source: "synthetic-relative-strength" }
      }
    }))
  };
  storePrices(relativeStrengthPrices);
  const relativeStrengthBefore = {
    nodePortfolio: readFileSync(join(directory, "portfolio.json"), "utf8"),
    nodePrices: readFileSync(join(directory, "prices.json"), "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  const [nodeRelativeStrengthResponse, workerRelativeStrengthResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/relative-strength", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(relativeStrengthInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/relative-strength", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(relativeStrengthInput)
    }), env)
  ]);
  const nodeRelativeStrength = await responseResult(nodeRelativeStrengthResponse);
  const workerRelativeStrength = await responseResult(workerRelativeStrengthResponse);
  assert.deepEqual(workerRelativeStrength, nodeRelativeStrength);
  const { benchmarkPct, excessPercentagePoints, ...relativeStrengthResult } = nodeRelativeStrength.body.result;
  assert.deepEqual({
    ...nodeRelativeStrength,
    body: { ...nodeRelativeStrength.body, result: relativeStrengthResult }
  }, {
    status: 200,
    body: {
      version: 1, tool: "relative-strength", inputs: relativeStrengthInput, currency: "KES",
      quoteDate: "2026-12-10", sources: ["synthetic-relative-strength"], cashAsOf: null,
      result: {
        from: "2026-12-05", requestedIntervals: 5, observedIntervals: 5, pricedObservations: 6,
        status: "ok", changePct: 50
      }
    }
  });
  assert.ok(Math.abs(benchmarkPct - 60) < 1e-12);
  assert.ok(Math.abs(excessPercentagePoints + 10) < 1e-12);
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), relativeStrengthBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), relativeStrengthBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    relativeStrengthBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    relativeStrengthBefore.workerPrices);

  const handoffPrices = {
    ...relativeStrengthPrices,
    snapshots: relativeStrengthPrices.snapshots.map((snapshot,index) => ({
      ...snapshot,
      quotes: {
        AAA: {...snapshot.quotes.AAA, source:index < 3 ? "source-a" : "source-b"},
        BBB: {...snapshot.quotes.BBB, source:"synthetic-relative-strength"}
      }
    }))
  };
  storePrices(handoffPrices);
  const handoffBefore = {
    nodePortfolio: readFileSync(join(directory, "portfolio.json"), "utf8"),
    nodePrices: readFileSync(join(directory, "prices.json"), "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  const [nodeHandoffResponse, workerHandoffResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/relative-strength", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(relativeStrengthInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/relative-strength", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(relativeStrengthInput)
    }), env)
  ]);
  const nodeHandoff = await responseResult(nodeHandoffResponse);
  const workerHandoff = await responseResult(workerHandoffResponse);
  assert.deepEqual(workerHandoff, nodeHandoff);
  assert.deepEqual(nodeHandoff, {
    status: 200,
    body: {
      version: 1, tool: "relative-strength", inputs: relativeStrengthInput, currency: "KES",
      quoteDate: "2026-12-10", sources: ["source-a", "source-b", "synthetic-relative-strength"], cashAsOf: null,
      result: {
        from: "2026-12-05", requestedIntervals: 5, observedIntervals: 5, pricedObservations: 6,
        status: "mixed_sources",
        sourceCoverage: [
          {ticker:"AAA", sources:["source-a","source-b"], unattributedObservations:0},
          {ticker:"BBB", sources:["synthetic-relative-strength"], unattributedObservations:0}
        ]
      }
    }
  });
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), handoffBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), handoffBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    handoffBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    handoffBefore.workerPrices);

  const crossSourcePrices = {
    ...relativeStrengthPrices,
    snapshots: relativeStrengthPrices.snapshots.map(snapshot => ({
      ...snapshot,
      quotes: {
        AAA: {...snapshot.quotes.AAA, source:"source-a"},
        BBB: {...snapshot.quotes.BBB, source:"source-b"}
      }
    }))
  };
  storePrices(crossSourcePrices);
  const crossSourceBefore = {
    nodePortfolio: readFileSync(join(directory, "portfolio.json"), "utf8"),
    nodePrices: readFileSync(join(directory, "prices.json"), "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  const [nodeCrossSourceResponse, workerCrossSourceResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/relative-strength", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(relativeStrengthInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/relative-strength", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(relativeStrengthInput)
    }), env)
  ]);
  const nodeCrossSource = await responseResult(nodeCrossSourceResponse);
  const workerCrossSource = await responseResult(workerCrossSourceResponse);
  assert.deepEqual(workerCrossSource, nodeCrossSource);
  assert.equal(nodeCrossSource.body.result.status, "mixed_sources");
  assert.deepEqual(nodeCrossSource.body.sources, ["source-a", "source-b"]);
  assert.deepEqual(nodeCrossSource.body.result.sourceCoverage, [
    {ticker:"AAA", sources:["source-a"], unattributedObservations:0},
    {ticker:"BBB", sources:["source-b"], unattributedObservations:0}
  ]);
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), crossSourceBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), crossSourceBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    crossSourceBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    crossSourceBefore.workerPrices);

  const missingSourcePrices = {
    ...relativeStrengthPrices,
    snapshots: relativeStrengthPrices.snapshots.map((snapshot,index) => index === 2
      ? {...snapshot, source:null, quotes:{AAA:{price:snapshot.quotes.AAA.price}, BBB:{price:snapshot.quotes.BBB.price}}}
      : snapshot)
  };
  storePrices(missingSourcePrices);
  const missingSourceBefore = {
    nodePortfolio: readFileSync(join(directory, "portfolio.json"), "utf8"),
    nodePrices: readFileSync(join(directory, "prices.json"), "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  const [nodeMissingSourceResponse, workerMissingSourceResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/relative-strength", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(relativeStrengthInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/relative-strength", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(relativeStrengthInput)
    }), env)
  ]);
  const nodeMissingSource = await responseResult(nodeMissingSourceResponse);
  const workerMissingSource = await responseResult(workerMissingSourceResponse);
  assert.deepEqual(workerMissingSource, nodeMissingSource);
  assert.equal(nodeMissingSource.body.result.status, "source_unavailable");
  assert.deepEqual(nodeMissingSource.body.result.sourceCoverage, [
    {ticker:"AAA", sources:["synthetic-relative-strength"], unattributedObservations:1},
    {ticker:"BBB", sources:["synthetic-relative-strength"], unattributedObservations:1}
  ]);
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), missingSourceBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), missingSourceBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    missingSourceBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    missingSourceBefore.workerPrices);

  const missingBenchmarkPrices = {
    ...relativeStrengthPrices,
    snapshots: relativeStrengthPrices.snapshots.map((snapshot, index) => index === 2
      ? { ...snapshot, quotes: { AAA: snapshot.quotes.AAA } }
      : snapshot)
  };
  storePrices(missingBenchmarkPrices);
  const missingBenchmarkBefore = {
    nodePortfolio: readFileSync(join(directory, "portfolio.json"), "utf8"),
    nodePrices: readFileSync(join(directory, "prices.json"), "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  const [nodeMissingBenchmarkResponse, workerMissingBenchmarkResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/relative-strength", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(relativeStrengthInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/relative-strength", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(relativeStrengthInput)
    }), env)
  ]);
  const nodeMissingBenchmark = await responseResult(nodeMissingBenchmarkResponse);
  const workerMissingBenchmark = await responseResult(workerMissingBenchmarkResponse);
  assert.deepEqual(workerMissingBenchmark, nodeMissingBenchmark);
  assert.deepEqual(nodeMissingBenchmark, {
    status: 200,
    body: {
      version: 1, tool: "relative-strength", inputs: relativeStrengthInput, currency: "KES",
      quoteDate: "2026-12-10", sources: ["synthetic-relative-strength"], cashAsOf: null,
      result: {
        from: "2026-12-05", requestedIntervals: 5, observedIntervals: 5, pricedObservations: 6,
        status: "missing_benchmark"
      }
    }
  });
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), missingBenchmarkBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), missingBenchmarkBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    missingBenchmarkBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    missingBenchmarkBefore.workerPrices);
  storePrices(prices);

  const breadthPrices = {
    ...prices,
    snapshots: [
      {
        date: "2026-12-09", source: "synthetic-breadth",
        quotes: Object.fromEntries(["AAA", "BBB", "CCC"].map(ticker => [
          ticker, { price: 10, source: "synthetic-breadth" }
        ]))
      },
      {
        date: "2026-12-10", source: "synthetic-breadth",
        quotes: {
          AAA: { price: 11, source: "synthetic-breadth" },
          BBB: { price: 9, source: "synthetic-breadth" },
          CCC: { price: 10, source: "synthetic-breadth" }
        }
      }
    ]
  };
  storePrices(breadthPrices);
  const breadthBefore = {
    nodePortfolio: readFileSync(join(directory, "portfolio.json"), "utf8"),
    nodePrices: readFileSync(join(directory, "prices.json"), "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  const [nodeBreadthResponse, workerBreadthResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/breadth", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: "{}"
    }),
    worker.fetch(new Request(origin + "/api/v1/research/breadth", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: "{}"
    }), env)
  ]);
  const nodeBreadth = await responseResult(nodeBreadthResponse);
  const workerBreadth = await responseResult(workerBreadthResponse);
  assert.deepEqual(workerBreadth, nodeBreadth);
  assert.deepEqual(nodeBreadth, {
    status: 200,
    body: {
      version: 1, tool: "breadth", inputs: {}, currency: "KES",
      quoteDate: "2026-12-10", sources: ["synthetic-breadth"], cashAsOf: null,
      result: {
        previousDate: "2026-12-09", paired: 3, observedSymbols: 3, invalidMoves: 0,
        advances: 1, declines: 1, unchanged: 1, advancingPct: 100 / 3
      }
    }
  });
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), breadthBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), breadthBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    breadthBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    breadthBefore.workerPrices);

  const mixedBreadthPrices = {
    ...breadthPrices,
    snapshots: breadthPrices.snapshots.map(snapshot => ({
      ...snapshot,
      quotes: Object.fromEntries(Object.entries(snapshot.quotes).map(([ticker,quote]) => [
        ticker,{...quote,source:ticker === "BBB" ? "source-b" : "source-a"}
      ]))
    }))
  };
  storePrices(mixedBreadthPrices);
  const multiSourceBreadthBefore = {
    nodePortfolio: readFileSync(join(directory, "portfolio.json"), "utf8"),
    nodePrices: readFileSync(join(directory, "prices.json"), "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  for (const tool of ["breadth","movers"]) {
    const [nodeResponse,workerResponse] = await Promise.all([
      fetch(nodeOrigin + "/api/v1/research/" + tool, {
        method:"POST", headers:{origin:nodeOrigin,cookie:nodeCookie,"content-type":"application/json"}, body:"{}"
      }),
      worker.fetch(new Request(origin + "/api/v1/research/" + tool, {
        method:"POST", headers:{origin,cookie:"__Host-admin_session=" + token,"content-type":"application/json"}, body:"{}"
      }),env)
    ]);
    const nodeResult = await responseResult(nodeResponse), workerResult = await responseResult(workerResponse);
    assert.deepEqual(workerResult,nodeResult);
    if (tool === "breadth") assert.deepEqual(nodeResult.body,{
      version:1, tool, inputs:{}, currency:"KES", quoteDate:"2026-12-10",
      sourceCoverage:[
        {ticker:"AAA",sources:["source-a"],unattributedObservations:0},
        {ticker:"BBB",sources:["source-b"],unattributedObservations:0},
        {ticker:"CCC",sources:["source-a"],unattributedObservations:0}
      ], sources:["source-a","source-b"], cashAsOf:null,
      result:{previousDate:"2026-12-09",paired:3,observedSymbols:3,invalidMoves:0,
        advances:1,declines:1,unchanged:1,advancingPct:100/3}
    });
    else {
      assert.deepEqual(nodeResult.body.sourceCoverage,[
        {ticker:"AAA",sources:["source-a"],unattributedObservations:0},
        {ticker:"BBB",sources:["source-b"],unattributedObservations:0},
        {ticker:"CCC",sources:["source-a"],unattributedObservations:0}
      ]);
      assert.deepEqual(nodeResult.body.sources,["source-a","source-b"]);
      assert.deepEqual(nodeResult.body.result,{previousDate:"2026-12-09",paired:3,observedSymbols:3,invalidMoves:0,rows:[
        {ticker:"AAA",price:11,changePct:nodeResult.body.result.rows[0].changePct},
        {ticker:"CCC",price:10,changePct:0},
        {ticker:"BBB",price:9,changePct:nodeResult.body.result.rows[2].changePct}
      ]});
      assert.ok(Math.abs(nodeResult.body.result.rows[0].changePct-10)<1e-10);
      assert.ok(Math.abs(nodeResult.body.result.rows[2].changePct+10)<1e-10);
    }
  }
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), multiSourceBreadthBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), multiSourceBreadthBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    multiSourceBreadthBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    multiSourceBreadthBefore.workerPrices);

  const breadthHandoffPrices = {
    ...breadthPrices,
    snapshots:breadthPrices.snapshots.map((snapshot,index) => ({
      ...snapshot,
      quotes:Object.fromEntries(Object.entries(snapshot.quotes).map(([ticker,quote]) => [ticker,{
        ...quote,source:ticker === "BBB" ? "source-b" : ticker === "AAA" && index === 1 ? "source-c" : "source-a"
      }]))
    }))
  };
  storePrices(breadthHandoffPrices);
  const breadthHandoffBefore = {
    nodePortfolio:readFileSync(join(directory,"portfolio.json"),"utf8"),
    nodePrices:readFileSync(join(directory,"prices.json"),"utf8"),
    workerPortfolio:sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices:sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  for (const tool of ["breadth","movers"]) {
    const [nodeResponse,workerResponse] = await Promise.all([
      fetch(nodeOrigin + "/api/v1/research/" + tool, {
        method:"POST",headers:{origin:nodeOrigin,cookie:nodeCookie,"content-type":"application/json"},body:"{}"
      }),
      worker.fetch(new Request(origin + "/api/v1/research/" + tool, {
        method:"POST",headers:{origin,cookie:"__Host-admin_session=" + token,"content-type":"application/json"},body:"{}"
      }),env)
    ]);
    const nodeResult=await responseResult(nodeResponse), workerResult=await responseResult(workerResponse);
    assert.deepEqual(workerResult,nodeResult);
    assert.deepEqual(nodeResult.body.sources,["source-a","source-b","source-c"]);
    assert.deepEqual(nodeResult.body.result,{
      previousDate:"2026-12-09",paired:3,observedSymbols:3,invalidMoves:0,status:"mixed_sources",
      sourceCoverage:[
        {ticker:"AAA",sources:["source-a","source-c"],unattributedObservations:0},
        {ticker:"BBB",sources:["source-b"],unattributedObservations:0},
        {ticker:"CCC",sources:["source-a"],unattributedObservations:0}
      ]
    });
  }
  assert.equal(readFileSync(join(directory,"portfolio.json"),"utf8"),breadthHandoffBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory,"prices.json"),"utf8"),breadthHandoffBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    breadthHandoffBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    breadthHandoffBefore.workerPrices);
  storePrices(prices);

  const moversPrices = {
    ...prices,
    snapshots: [
      {
        date: "2026-12-09", source: "synthetic-movers",
        quotes: Object.fromEntries(["AAA", "BBB", "CCC"].map(ticker => [
          ticker, { price: 10, source: "synthetic-movers" }
        ]))
      },
      {
        date: "2026-12-10", source: "synthetic-movers",
        quotes: {
          AAA: { price: 12, source: "synthetic-movers" },
          BBB: { price: 9, source: "synthetic-movers" },
          CCC: { price: 10, source: "synthetic-movers" }
        }
      }
    ]
  };
  storePrices(moversPrices);
  const moversBefore = {
    nodePortfolio: readFileSync(join(directory, "portfolio.json"), "utf8"),
    nodePrices: readFileSync(join(directory, "prices.json"), "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  const [nodeMoversResponse, workerMoversResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/movers", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: "{}"
    }),
    worker.fetch(new Request(origin + "/api/v1/research/movers", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: "{}"
    }), env)
  ]);
  const nodeMovers = await responseResult(nodeMoversResponse);
  const workerMovers = await responseResult(workerMoversResponse);
  assert.deepEqual(workerMovers, nodeMovers);
  assert.deepEqual(nodeMovers, {
    status: 200,
    body: {
      version: 1, tool: "movers", inputs: {}, currency: "KES",
      quoteDate: "2026-12-10", sources: ["synthetic-movers"], cashAsOf: null,
      result: {
        previousDate: "2026-12-09", paired: 3, observedSymbols: 3, invalidMoves: 0,
        rows: [
          { ticker: "AAA", price: 12, changePct: (12 / 10 - 1) * 100 },
          { ticker: "CCC", price: 10, changePct: 0 },
          { ticker: "BBB", price: 9, changePct: (9 / 10 - 1) * 100 }
        ]
      }
    }
  });
  assert.ok(Math.abs(nodeMovers.body.result.rows[0].changePct - 20) < 1e-12);
  assert.ok(Math.abs(nodeMovers.body.result.rows[2].changePct + 10) < 1e-12);
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), moversBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), moversBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    moversBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    moversBefore.workerPrices);
  storePrices(prices);

  const breakoutInput = { ticker: "AAA", periods: 5 };
  const breakoutPrices = {
    ...prices,
    snapshots: [10, 12, 11, 13, 12, 14].map((price, index) => ({
      date: "2026-12-" + String(index + 5).padStart(2, "0"), source: "synthetic-breakout",
      quotes: { AAA: { price, source: "synthetic-breakout" } }
    }))
  };
  storePrices(breakoutPrices);
  const breakoutBefore = {
    nodePortfolio: readFileSync(join(directory, "portfolio.json"), "utf8"),
    nodePrices: readFileSync(join(directory, "prices.json"), "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  const [nodeBreakoutResponse, workerBreakoutResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/breakout", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(breakoutInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/breakout", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(breakoutInput)
    }), env)
  ]);
  const nodeBreakout = await responseResult(nodeBreakoutResponse);
  const workerBreakout = await responseResult(workerBreakoutResponse);
  assert.deepEqual(workerBreakout, nodeBreakout);
  assert.deepEqual(nodeBreakout, {
    status: 200,
    body: {
      version: 1, tool: "breakout", inputs: breakoutInput, currency: "KES",
      quoteDate: "2026-12-10", sources: ["synthetic-breakout"], cashAsOf: null,
      result: {
        from: "2026-12-05", requestedIntervals: 5, observedIntervals: 5, pricedObservations: 6,
        status: "ok", priorHigh: 13, priorLow: 10, price: 14, signal: "above"
      }
    }
  });
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), breakoutBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), breakoutBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    breakoutBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    breakoutBefore.workerPrices);
  storePrices(prices);

  storePrices(relativeStrengthPrices);
  const momentumInput = { ticker: "AAA", periods: 5 };
  const momentumBefore = {
    nodePortfolio: readFileSync(join(directory, "portfolio.json"), "utf8"),
    nodePrices: readFileSync(join(directory, "prices.json"), "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  const [nodeMomentumResponse, workerMomentumResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/momentum", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(momentumInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/momentum", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(momentumInput)
    }), env)
  ]);
  const nodeMomentum = await responseResult(nodeMomentumResponse);
  const workerMomentum = await responseResult(workerMomentumResponse);
  assert.deepEqual(workerMomentum, nodeMomentum);
  assert.deepEqual(nodeMomentum, {
    status: 200,
    body: {
      version: 1, tool: "momentum", inputs: momentumInput, currency: "KES",
      quoteDate: "2026-12-10", sources: ["synthetic-relative-strength"], cashAsOf: null,
      result: {
        from: "2026-12-05", requestedIntervals: 5, observedIntervals: 5, pricedObservations: 6,
        status: "ok", startPrice: 10, endPrice: 15, changePct: 50
      }
    }
  });
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), momentumBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), momentumBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    momentumBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    momentumBefore.workerPrices);

  const insufficientMomentumInput = { ticker: "AAA", periods: 10 };
  const [nodeInsufficientMomentumResponse, workerInsufficientMomentumResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/momentum", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(insufficientMomentumInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/momentum", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(insufficientMomentumInput)
    }), env)
  ]);
  const nodeInsufficientMomentum = await responseResult(nodeInsufficientMomentumResponse);
  const workerInsufficientMomentum = await responseResult(workerInsufficientMomentumResponse);
  assert.deepEqual(workerInsufficientMomentum, nodeInsufficientMomentum);
  assert.deepEqual(nodeInsufficientMomentum, {
    status: 200,
    body: {
      version: 1, tool: "momentum", inputs: insufficientMomentumInput, currency: "KES",
      quoteDate: "2026-12-10", sources: ["synthetic-relative-strength"], cashAsOf: null,
      result: {
        from: "2026-12-05", requestedIntervals: 10, observedIntervals: 5, pricedObservations: 6,
        status: "insufficient_history"
      }
    }
  });
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), momentumBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), momentumBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    momentumBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    momentumBefore.workerPrices);
  storePrices(prices);

  const screenerInput = { query: 'gain above 2% and sector "Banking"' };
  const screenerPrices = {
    stocks: {
      AAA: { sector: "Banking" }, BBB: { sector: "Technology" },
      DDD: { sector: "Technology" }, EEE: { sector: "Banking" }
    },
    snapshots: [
      {
        date: "2026-12-09", source: "synthetic-screener",
        quotes: Object.fromEntries(["AAA", "BBB", "DDD", "EEE"].map(ticker => [
          ticker, { price: 100, source: "synthetic-screener" }
        ]))
      },
      {
        date: "2026-12-10", source: "synthetic-screener",
        quotes: {
          AAA: { price: 103, source: "synthetic-screener" },
          BBB: { price: 99, source: "synthetic-screener" },
          DDD: { price: 103, source: "synthetic-screener" },
          EEE: { price: 100, source: "synthetic-screener" }
        }
      }
    ]
  };
  storePrices(screenerPrices);
  const screenerBefore = {
    nodePortfolio: readFileSync(join(directory, "portfolio.json"), "utf8"),
    nodePrices: readFileSync(join(directory, "prices.json"), "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value
  };
  const [nodeScreenerResponse, workerScreenerResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/screener", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(screenerInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/screener", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(screenerInput)
    }), env)
  ]);
  const nodeScreener = await responseResult(nodeScreenerResponse);
  const workerScreener = await responseResult(workerScreenerResponse);
  assert.deepEqual(workerScreener, nodeScreener);
  assert.equal(nodeScreener.status, 200);
  assert.equal(nodeScreener.body.tool, "screener");
  assert.equal(nodeScreener.body.quoteDate, "2026-12-10");
  assert.deepEqual(nodeScreener.body.sources, ["synthetic-screener"]);
  assert.equal(nodeScreener.body.result.status, "available");
  assert.deepEqual(nodeScreener.body.result.filters, [
    { field: "gain", operator: "above", value: 2 },
    { field: "sector", operator: "is", value: "Banking" }
  ]);
  assert.equal(nodeScreener.body.result.observedSymbols, 4);
  assert.equal(nodeScreener.body.result.paired, 4);
  assert.deepEqual(nodeScreener.body.result.rows.map(row => row.ticker), ["AAA"]);
  assert.equal(nodeScreener.body.result.rows[0].price, 103);
  assert.equal(nodeScreener.body.result.rows[0].anomalyStatus, "insufficient_baseline");
  assert.equal(nodeScreener.body.result.rows[0].anomalyScore, null);
  assert.equal(nodeScreener.body.result.rows[0].unusual, false);
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), screenerBefore.nodePortfolio);
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), screenerBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get("legacy-owner").value,
    screenerBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get("legacy-owner").value,
    screenerBefore.workerPrices);
  storePrices(prices);

  const searchCalls = [];
  let filteredSearch = false;
  searchAdapter = { async searchDocuments(query, userId, limit) {
    searchCalls.push({ query, userId, limit });
    const rows = filteredSearch ? [
      { documentId: "higher-ranked-other-source", score: 0.95, snippet: "other evidence", metadata: { documentId: "higher-ranked-other-source", userId: null, title: "Market observation", sourceType: "nse_announcement", publishedAt: "2026-12-10" } },
      { documentId: "matching-source", score: 0.8, snippet: "KNBS evidence", metadata: { documentId: "matching-source", userId: null, title: "KNBS consumer prices", sourceType: "statistics_release", sourceKey: "KNBS", publishedAt: "2026-12-09" } },
      { documentId: "private-matching-source", score: 0.7, snippet: "private", metadata: { documentId: "private-matching-source", userId: "legacy-owner", title: "KNBS private upload", sourceType: "statistics_release", sourceKey: "KNBS", publishedAt: "2026-12-09" } }
    ] : [
      { documentId: "public-document", score: 0.9, snippet: "public evidence", metadata: { documentId: "public-document", userId: null, title: "Public evidence", sourceType: "nse_announcement", publishedAt: "2026-12-10", sourceUrl: "https://example.test/public", authority: "official-primary", licenseStatus: "public-page" } },
      { documentId: "owner-private", score: 0.8, snippet: "owner evidence", metadata: { documentId: "owner-private", userId: "legacy-owner", title: "Owner evidence", sourceType: "user-upload", status: "curated" } },
      { documentId: "other-private", score: 0.7, snippet: "other evidence", metadata: { documentId: "other-private", userId: "other-user", title: "Other evidence", sourceType: "user-upload", status: "curated" } }
    ];
    return rows.slice(0, limit);
  } };
  const searchUrl = "/api/v1/search/documents?q=Kenya%20market&limit=5";
  const [nodeSearch, workerSearch] = await Promise.all([
    fetch(nodeOrigin + searchUrl, { headers: { cookie: nodeCookie } }),
    worker.fetch(new Request(origin + searchUrl, { headers: { cookie: "__Host-admin_session=" + token } }), { ...env, VECTOR_ADAPTER: searchAdapter })
  ]);
  const [nodeSearchBody, workerSearchBody] = await Promise.all([nodeSearch.json(), workerSearch.json()]);
  assert.equal(nodeSearch.status, 200);
  assert.equal(workerSearch.status, 200);
  assert.equal(nodeSearch.headers.get("cache-control"), "no-store");
  assert.equal(workerSearch.headers.get("cache-control"), "no-store");
  assert.deepEqual(workerSearchBody, nodeSearchBody);
  assert.deepEqual(nodeSearchBody.map(row => row.documentId), ["public-document"], "public search must omit private rows, including the signed-in user's own rows");
  assert.ok(nodeSearchBody.every(row => row.metadata.userId == null));
  assert.deepEqual(searchCalls, [{ query: "Kenya market", userId: null, limit: 5 }, { query: "Kenya market", userId: null, limit: 5 }]);
  filteredSearch = true;
  const filteredSearchUrl = "/api/v1/search/documents?q=Kenya%20market&source=KNBS&limit=1";
  const [nodeFilteredSearch, workerFilteredSearch] = await Promise.all([
    fetch(nodeOrigin + filteredSearchUrl, { headers: { cookie: nodeCookie } }),
    worker.fetch(new Request(origin + filteredSearchUrl, { headers: { cookie: "__Host-admin_session=" + token } }), { ...env, VECTOR_ADAPTER: searchAdapter })
  ]);
  const [nodeFilteredBody, workerFilteredBody] = await Promise.all([nodeFilteredSearch.json(), workerFilteredSearch.json()]);
  assert.equal(nodeFilteredSearch.status, 200);
  assert.equal(workerFilteredSearch.status, 200);
  assert.deepEqual(workerFilteredBody, nodeFilteredBody);
  assert.deepEqual(nodeFilteredBody.map(row => row.documentId), ["matching-source"], "metadata filters must search beyond higher-ranked nonmatches and omit private documents");
  assert.deepEqual(searchCalls.slice(-2), [{ query: "Kenya market", userId: null, limit: 100 }, { query: "Kenya market", userId: null, limit: 100 }]);
  filteredSearch = false;
  const invalidRangeUrl = "/api/v1/search/documents?q=Kenya%20market&from=not-a-date&to=2026-12-10";
  const [nodeInvalidRange, workerInvalidRange] = await Promise.all([
    fetch(nodeOrigin + invalidRangeUrl, { headers: { cookie: nodeCookie } }),
    worker.fetch(new Request(origin + invalidRangeUrl, { headers: { cookie: "__Host-admin_session=" + token } }), { ...env, VECTOR_ADAPTER: searchAdapter })
  ]);
  assert.equal(nodeInvalidRange.status, 400);
  assert.equal(workerInvalidRange.status, 400);
  assert.deepEqual(await nodeInvalidRange.json(), await workerInvalidRange.json());
  assert.deepEqual(searchCalls.length, 4, "invalid date filters must be rejected before either vector adapter is called");
  const [nodeReadOnlyMethod, workerReadOnlyMethod] = await Promise.all([
    fetch(nodeOrigin + searchUrl, { method: "POST", headers: { cookie: nodeCookie } }),
    worker.fetch(new Request(origin + searchUrl, { method: "POST", headers: { cookie: "__Host-admin_session=" + token } }), { ...env, VECTOR_ADAPTER: searchAdapter })
  ]);
  assert.equal(nodeReadOnlyMethod.status, 405);
  assert.equal(workerReadOnlyMethod.status, 405);
  assert.deepEqual(await nodeReadOnlyMethod.json(), await workerReadOnlyMethod.json());
  assert.deepEqual(searchCalls.length, 4, "unsupported methods must not reach either vector adapter");
  const [nodeAnonymous, workerAnonymous] = await Promise.all([
    fetch(nodeOrigin + searchUrl),
    worker.fetch(new Request(origin + searchUrl), env)
  ]);
  assert.equal(nodeAnonymous.status, 401);
  assert.equal(workerAnonymous.status, 401);
  assert.deepEqual(await nodeAnonymous.json(), await workerAnonymous.json());
});

test("Node and Worker research risk, allocation and exit routes preserve result contracts", async t => {
  const directory = mkdtempSync(join(tmpdir(), "research-stress-parity-"));
  const server = createServer({
    env: { AUTH_SETUP_TOKEN: "research-stress-setup-token-123456" },
    dataDir: directory,
    webauthn: mockWebAuthn()
  });
  const port = await listen(server);
  const nodeOrigin = "http://127.0.0.1:" + port;
  const origin = "https://portfolio.example";
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });

  const setupOptions = await fetch(nodeOrigin + "/auth/register/options", {
    method: "POST",
    headers: { origin: nodeOrigin, "content-type": "application/json" },
    body: JSON.stringify({ setupToken: "research-stress-setup-token-123456" })
  }).then(response => response.json());
  const nodeRegistration = await fetch(nodeOrigin + "/auth/register/verify", {
    method: "POST",
    headers: { origin: nodeOrigin, "content-type": "application/json" },
    body: JSON.stringify({ attemptId: setupOptions.attemptId, response: { id: "research-stress-key" } })
  });
  assert.equal(nodeRegistration.status, 200);
  const nodeCookie = nodeRegistration.headers.get("set-cookie").split(";")[0];

  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user", "0003_order_monitor", "0004_investor_documents", "0005_research_alerts", "0006_private_documents"]) {
    sqlite.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  }
  const token = "research-stress-worker-session";
  const userId = "legacy-owner";
  sqlite.prepare(`INSERT INTO credentials
    (id, public_key, counter, transports, label, created_at, device_type, backed_up, user_id)
    VALUES (?, 'fixture', 0, '[]', 'Stress fixture', '2026-12-11', 'singleDevice', 0, ?)`)
    .run("research-stress-key", userId);
  sqlite.prepare("INSERT INTO sessions (token_hash, credential_id, expires_at, user_id) VALUES (?, ?, ?, ?)")
    .run(createHash("sha256").update(token).digest("hex"), "research-stress-key", Date.now() + 60_000, userId);

  const portfolio = {
    account: { cash: 100, currency: "KES" },
    trades: [
      { id: "stress-aaa-buy", ticker: "AAA", side: "buy", qty: 3, price: 10, total: 33, date: "2026-12-01" },
      { id: "stress-bbb-buy", ticker: "BBB", side: "buy", qty: 2, price: 20, total: 42, date: "2026-12-02" }
    ]
  };
  const prices = {
    stocks: { AAA: { name: "Fixture issuer A" }, BBB: { name: "Fixture issuer B" } },
    snapshots: [{ date: "2026-12-10", source: "synthetic-stress-fixture", quotes: {
      AAA: { price: 12, source: "synthetic-stress-fixture" },
      BBB: { price: 8, source: "synthetic-stress-fixture" }
    } }]
  };
  const portfolioPath = join(directory, "portfolio.json");
  const pricesPath = join(directory, "prices.json");
  writeFileSync(portfolioPath, JSON.stringify(portfolio));
  writeFileSync(pricesPath, JSON.stringify(prices));
  for (const [key, value] of [["portfolio", portfolio], ["prices", prices]]) {
    sqlite.prepare("INSERT INTO user_dashboard_data (user_id, key, value) VALUES (?, ?, ?)")
      .run(userId, key, JSON.stringify(value));
  }
  const queries = [];
  const env = {
    DB: d1(sqlite, queries),
    ASSETS: { async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/data/portfolio.json") { return Response.json(portfolio); }
      if (path === "/data/prices.json") { return Response.json(prices); }
      assert.fail("Unexpected Worker asset request: " + path);
    } }
  };
  const dataBefore = {
    nodePortfolio: readFileSync(portfolioPath, "utf8"),
    nodePrices: readFileSync(pricesPath, "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get(userId).value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get(userId).value
  };

  const scenarios = [
    {
      input: { shockPct: -15 },
      expected: { equity: 152, change: -7.8, stressedEquity: 144.2 }
    },
    {
      input: { ticker: "AAA", shockPct: 20 },
      expected: { equity: 152, change: 7.2, stressedEquity: 159.2 }
    },
    {
      input: { ticker: "CCC", shockPct: 10 },
      expected: { status: "no_position" }
    }
  ];
  for (const { input, expected } of scenarios) {
    const [nodeResponse, workerResponse] = await Promise.all([
      fetch(nodeOrigin + "/api/v1/research/stress", {
        method: "POST",
        headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
        body: JSON.stringify(input)
      }),
      worker.fetch(new Request(origin + "/api/v1/research/stress", {
        method: "POST",
        headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
        body: JSON.stringify(input)
      }), env)
    ]);
    const nodeResult = await responseResult(nodeResponse);
    const workerResult = await responseResult(workerResponse);
    assert.deepEqual(workerResult, nodeResult);
    assert.deepEqual(nodeResult, {
      status: 200,
      body: {
        version: 1, tool: "stress", inputs: input, currency: "KES",
        quoteDate: "2026-12-10", sources: ["synthetic-stress-fixture"], cashAsOf: null,
        result: expected
      }
    });
  }
  const emptyPortfolio = { account: { cash: 0, currency: "KES" }, trades: [] };
  const emptyPortfolioJson = JSON.stringify(emptyPortfolio);
  const nodePricesBeforeEmptyAccount = readFileSync(pricesPath, "utf8");
  const workerPricesBeforeEmptyAccount = sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get(userId).value;
  writeFileSync(portfolioPath, emptyPortfolioJson);
  sqlite.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'portfolio'")
    .run(emptyPortfolioJson, userId);
  const emptyAccountInput = { ticker: "AAA", targetPct: 50 };
  try {
    const [nodeEmptyAccountResponse, workerEmptyAccountResponse] = await Promise.all([
      fetch(nodeOrigin + "/api/v1/research/allocation-drift", {
        method: "POST",
        headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
        body: JSON.stringify(emptyAccountInput)
      }),
      worker.fetch(new Request(origin + "/api/v1/research/allocation-drift", {
        method: "POST",
        headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
        body: JSON.stringify(emptyAccountInput)
      }), env)
    ]);
    const nodeEmptyAccount = await responseResult(nodeEmptyAccountResponse);
    const workerEmptyAccount = await responseResult(workerEmptyAccountResponse);
    assert.deepEqual(workerEmptyAccount, nodeEmptyAccount);
    assert.deepEqual(nodeEmptyAccount, {
      status: 200,
      body: {
        version: 1, tool: "allocation-drift", inputs: emptyAccountInput, currency: "KES",
        quoteDate: "2026-12-10", sources: ["synthetic-stress-fixture"], cashAsOf: null,
        result: { status: "empty_account" }
      }
    });
    assert.equal(readFileSync(portfolioPath, "utf8"), emptyPortfolioJson,
      "allocation drift must leave the empty Node portfolio unchanged");
    assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get(userId).value,
      emptyPortfolioJson, "allocation drift must leave the empty Worker portfolio unchanged");
    assert.equal(readFileSync(pricesPath, "utf8"), nodePricesBeforeEmptyAccount,
      "allocation drift must leave Node quote data unchanged");
    assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get(userId).value,
      workerPricesBeforeEmptyAccount, "allocation drift must leave Worker quote data unchanged");
  } finally {
    writeFileSync(portfolioPath, dataBefore.nodePortfolio);
    sqlite.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'portfolio'")
      .run(dataBefore.workerPortfolio, userId);
  }
  const allocationScenarios = [
    {
      input: { ticker: "AAA", targetPct: 40 },
      result: {
        targetPct: 40, currentPct: 100 * 36 / 152, valueGap: 24.8,
        wholeShareGap: 2, price: 12
      }
    },
    {
      input: { ticker: "CCC", targetPct: 10 },
      result: { status: "missing_quote" }
    }
  ];
  for (const { input, result } of allocationScenarios) {
    const [nodeResponse, workerResponse] = await Promise.all([
      fetch(nodeOrigin + "/api/v1/research/allocation-drift", {
        method: "POST",
        headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
        body: JSON.stringify(input)
      }),
      worker.fetch(new Request(origin + "/api/v1/research/allocation-drift", {
        method: "POST",
        headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
        body: JSON.stringify(input)
      }), env)
    ]);
    const nodeResult = await responseResult(nodeResponse);
    const workerResult = await responseResult(workerResponse);
    assert.deepEqual(workerResult, nodeResult);
    assert.deepEqual(nodeResult, {
      status: 200,
      body: {
        version: 1, tool: "allocation-drift", inputs: input, currency: "KES",
        quoteDate: "2026-12-10", sources: ["synthetic-stress-fixture"], cashAsOf: null,
        result
      }
    });
  }
  const concentrationInput = {};
  const concentrationResult = {
    holdingsValue: 52, cash: 100, equity: 152,
    holdingsHHI: (36 / 52) ** 2 + (16 / 52) ** 2,
    effectiveHoldings: 1 / ((36 / 52) ** 2 + (16 / 52) ** 2),
    rows: [
      { ticker: "AAA", weightOfEquityPct: 100 * 36 / 152 },
      { ticker: "BBB", weightOfEquityPct: 100 * 16 / 152 }
    ]
  };
  const [nodeConcentrationResponse, workerConcentrationResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/concentration", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(concentrationInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/concentration", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(concentrationInput)
    }), env)
  ]);
  const nodeConcentration = await responseResult(nodeConcentrationResponse);
  const workerConcentration = await responseResult(workerConcentrationResponse);
  assert.deepEqual(workerConcentration, nodeConcentration);
  assert.deepEqual(nodeConcentration, {
    status: 200,
    body: {
      version: 1, tool: "concentration", inputs: concentrationInput, currency: "KES",
      quoteDate: "2026-12-10", sources: ["synthetic-stress-fixture"], cashAsOf: null,
      result: concentrationResult
    }
  });
  const exitTargetInput = { feePct: 1, returnPct: 10 };
  const [nodeExitTargetsResponse, workerExitTargetsResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/exit-targets", {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(exitTargetInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/exit-targets", {
      method: "POST",
      headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(exitTargetInput)
    }), env)
  ]);
  const nodeExitTargets = await responseResult(nodeExitTargetsResponse);
  const workerExitTargets = await responseResult(workerExitTargetsResponse);
  assert.deepEqual(workerExitTargets, nodeExitTargets);
  assert.deepEqual(nodeExitTargets, {
    status: 200,
    body: {
      version: 1, tool: "exit-targets", inputs: exitTargetInput, currency: "KES",
      quoteDate: "2026-12-10", sources: ["synthetic-stress-fixture"], cashAsOf: null,
      result: { rows: [
        { ticker: "AAA", shares: 3, breakEvenPrice: 11 / 0.99, targetPrice: 11 * 1.1 / 0.99 },
        { ticker: "BBB", shares: 2, breakEvenPrice: 21 / 0.99, targetPrice: 21 * 1.1 / 0.99 }
      ] }
    }
  });
  assert.equal(readFileSync(portfolioPath, "utf8"), dataBefore.nodePortfolio,
    "valid stress, allocation, concentration and exit previews must not mutate the Node portfolio");
  assert.equal(readFileSync(pricesPath, "utf8"), dataBefore.nodePrices,
    "valid stress, allocation, concentration and exit previews must not mutate Node prices");
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get(userId).value,
    dataBefore.workerPortfolio, "valid stress, allocation, concentration and exit previews must not mutate the Worker portfolio");
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get(userId).value,
    dataBefore.workerPrices, "valid stress, allocation, concentration and exit previews must not mutate Worker prices");

  const extremePortfolio = {
    account: { cash: 0, currency: "KES" },
    trades: [{ id: "extreme-buy", ticker: "AAA", side: "buy", qty: 1, price: 1, total: 1, date: "2026-12-01" }]
  };
  const extremePrices = {
    stocks: { AAA: { name: "Synthetic issuer A" } },
    snapshots: [{ date: "2026-12-10", source: "synthetic-extreme", quotes: {
      AAA: { price: 1e308, source: "synthetic-extreme" }
    } }]
  };
  const extremePortfolioJson = JSON.stringify(extremePortfolio);
  const extremePricesJson = JSON.stringify(extremePrices);
  writeFileSync(portfolioPath, extremePortfolioJson);
  writeFileSync(pricesPath, extremePricesJson);
  sqlite.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'portfolio'")
    .run(extremePortfolioJson, userId);
  sqlite.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'prices'")
    .run(extremePricesJson, userId);
  const extremeStateBefore = {
    nodePortfolio: readFileSync(portfolioPath, "utf8"),
    nodePrices: readFileSync(pricesPath, "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get(userId).value,
    workerPrices: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get(userId).value
  };
  for (const [tool, input] of [
    ["concentration", {}],
    ["stress", { shockPct: 20 }],
    ["allocation-drift", { ticker: "AAA", targetPct: 50 }]
  ]) {
    const route = "/api/v1/research/" + tool;
    const [nodeResponse, workerResponse] = await Promise.all([
      fetch(nodeOrigin + route, {
        method: "POST",
        headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
        body: JSON.stringify(input)
      }),
      worker.fetch(new Request(origin + route, {
        method: "POST",
        headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
        body: JSON.stringify(input)
      }), env)
    ]);
    const nodeResult = await responseResult(nodeResponse);
    const workerResult = await responseResult(workerResponse);
    assert.deepEqual(workerResult, nodeResult, tool);
    assert.equal(nodeResult.status, 200, tool);
    assert.deepEqual(nodeResult.body.result, { status: "numeric_out_of_range" }, tool);
    assert.doesNotMatch(JSON.stringify(nodeResult.body.result), /:null/, tool);
  }
  assert.equal(readFileSync(portfolioPath, "utf8"), extremeStateBefore.nodePortfolio);
  assert.equal(readFileSync(pricesPath, "utf8"), extremeStateBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get(userId).value,
    extremeStateBefore.workerPortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get(userId).value,
    extremeStateBefore.workerPrices);
  writeFileSync(portfolioPath, dataBefore.nodePortfolio);
  writeFileSync(pricesPath, dataBefore.nodePrices);
  sqlite.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'portfolio'")
    .run(dataBefore.workerPortfolio, userId);
  sqlite.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'prices'")
    .run(dataBefore.workerPrices, userId);

  const missingPortfolio = {
    ...portfolio,
    trades: [...portfolio.trades, {
      id: "stress-unpriced-buy", ticker: "CCC", side: "buy", qty: 1, price: 5, total: 6, date: "2026-12-03"
    }]
  };
  writeFileSync(portfolioPath, JSON.stringify(missingPortfolio));
  sqlite.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'portfolio'")
    .run(JSON.stringify(missingPortfolio), userId);
  const missingBefore = {
    nodePortfolio: readFileSync(portfolioPath, "utf8"),
    workerPortfolio: sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get(userId).value
  };
  const missingInput = { shockPct: -10 };
  const [nodeMissingResponse, workerMissingResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/stress", {
      method: "POST", headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(missingInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/stress", {
      method: "POST", headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(missingInput)
    }), env)
  ]);
  const nodeMissing = await responseResult(nodeMissingResponse);
  const workerMissing = await responseResult(workerMissingResponse);
  assert.deepEqual(workerMissing, nodeMissing);
  assert.deepEqual(nodeMissing, {
    status: 200,
    body: {
      version: 1, tool: "stress", inputs: missingInput, currency: "KES",
      quoteDate: "2026-12-10", sources: ["synthetic-stress-fixture"], cashAsOf: null,
      result: { status: "missing_valuation", missing: ["CCC"] }
    }
  });
  const [nodeMissingConcentrationResponse, workerMissingConcentrationResponse] = await Promise.all([
    fetch(nodeOrigin + "/api/v1/research/concentration", {
      method: "POST", headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(concentrationInput)
    }),
    worker.fetch(new Request(origin + "/api/v1/research/concentration", {
      method: "POST", headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
      body: JSON.stringify(concentrationInput)
    }), env)
  ]);
  const nodeMissingConcentration = await responseResult(nodeMissingConcentrationResponse);
  const workerMissingConcentration = await responseResult(workerMissingConcentrationResponse);
  assert.deepEqual(workerMissingConcentration, nodeMissingConcentration);
  assert.deepEqual(nodeMissingConcentration, {
    status: 200,
    body: {
      version: 1, tool: "concentration", inputs: concentrationInput, currency: "KES",
      quoteDate: "2026-12-10", sources: ["synthetic-stress-fixture"], cashAsOf: null,
      result: { status: "missing_valuation", missing: ["CCC"] }
    }
  });
  assert.equal(readFileSync(portfolioPath, "utf8"), missingBefore.nodePortfolio);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get(userId).value,
    missingBefore.workerPortfolio);
  assert.equal(readFileSync(pricesPath, "utf8"), dataBefore.nodePrices);
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get(userId).value,
    dataBefore.workerPrices);
});
