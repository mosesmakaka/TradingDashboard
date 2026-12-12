/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/ledger-parity-dispatch.test.mjs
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
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import serverModule from "../server.js";
import worker from "../worker.mjs";

const { createServer } = serverModule;
const appOrigin = "https://portfolio.example";
const sessionToken = "ledger-parity-worker-session";
const initialPortfolio = { account: { name: "Ledger parity", currency: "KES", cash: 0 }, trades: [] };
const quote = (date, absa, kcb) => ({
  date,
  source: "Synthetic ledger parity fixture",
  quotes: {
    ABSA: { price: absa, asOf: date },
    KCB: { price: kcb, asOf: date }
  }
});
const initialPrices = {
  stocks: {},
  snapshots: [
    quote("2026-10-01", 10, 20),
    quote("2026-10-06", 11, 21),
    quote("2026-10-11", 12, 19)
  ]
};
const migrationDir = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");
const opening = {
  id: "opening-ledger-parity", type: "opening", date: "2026-10-01",
  cashMinor: 125000, holdings: { ABSA: 12, KCB: 5 }
};

function listen(server) {
  return new Promise((resolve, reject) => {
    server.keepAliveTimeout = 0;
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.setAllowedHosts(["127.0.0.1:" + port]);
      resolve(port);
    });
  });
}

function createWorkerDB(t) {
  const sql = new DatabaseSync(":memory:");
  let failPortfolioWrite = false;
  t.after(() => sql.close());
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sql.exec(readFileSync(join(migrationDir, migration + ".sql"), "utf8"));
  }
  const hash = value => createHash("sha256").update(value).digest("hex");
  sql.prepare("INSERT INTO credentials (id, public_key, counter, transports, label, created_at, device_type, backed_up, user_id) VALUES (?, ?, 0, '[]', 'Ledger parity', 'today', 'singleDevice', 0, 'legacy-owner')")
    .run("ledger-parity-credential", "synthetic-key");
  sql.prepare("INSERT INTO sessions (token_hash, credential_id, expires_at, user_id) VALUES (?, ?, ?, 'legacy-owner')")
    .run(hash(sessionToken), "ledger-parity-credential", Date.now() + 60_000);
  return {
    prepare(query) {
      return {
        all: () => ({ results: sql.prepare(query).all() }),
        bind(...values) {
          const statement = sql.prepare(query);
          return {
            first: () => statement.get(...values) ?? null,
            all: () => ({ results: statement.all(...values) }),
            run: () => {
              if (failPortfolioWrite && query.startsWith("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = ? AND value = ?")) {
                throw new Error("Injected portfolio write failure");
              }
              const result = statement.run(...values);
              return { meta: { changes: result.changes } };
            }
          };
        }
      };
    },
    archiveSnapshot(snapshot) {
      sql.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?)").run("nse-day/" + snapshot.date, JSON.stringify(snapshot));
    },
    setPortfolio(portfolio) {
      sql.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'portfolio'")
        .run(JSON.stringify(portfolio), "legacy-owner");
    },
    setPrices(prices) {
      sql.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'prices'")
        .run(JSON.stringify(prices), "legacy-owner");
    },
    readPortfolio() {
      return JSON.parse(sql.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'")
        .get("legacy-owner").value);
    },
    readPrices() {
      return JSON.parse(sql.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'")
        .get("legacy-owner").value);
    },
    setPortfolioWriteFailure(value) { failPortfolioWrite = value; }
  };
}

async function responseResult(response) {
  return { status: response.status, body: await response.json() };
}

test("paired Node and Worker ledger writes preserve response and persistence contracts", async t => {
  const directory = mkdtempSync(join(tmpdir(), "ledger-parity-"));
  const server = createServer({
    env: { AUTH_SETUP_TOKEN: "ledger-parity-setup-token-long-enough-123" },
    dataDir: directory,
    webauthn: {
      generateRegistrationOptions: async () => ({ challenge: "ledger-parity" }),
      verifyRegistrationResponse: async ({ response }) => ({
        verified: true,
        registrationInfo: {
          credential: { id: response.id, publicKey: Buffer.from("synthetic-key"), counter: 0, transports: [] },
          userVerified: true, credentialDeviceType: "singleDevice", credentialBackedUp: false
        }
      })
    }
  });
  const port = await listen(server);
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(initialPortfolio));
  writeFileSync(join(directory, "prices.json"), JSON.stringify(initialPrices));

  const workerDB = createWorkerDB(t);
  let workerPrices = initialPrices;
  const env = {
    DB: workerDB,
    ASSETS: { fetch: async request => {
      const pathname = new URL(request.url).pathname;
      if (pathname === "/data/portfolio.json") return Response.json(initialPortfolio);
      if (pathname === "/data/prices.json") return Response.json(workerPrices);
      return new Response("Not found", { status: 404 });
    } }
  };
  const workerCookie = "__Host-admin_session=" + sessionToken;
  const workerCall = async (path, method = "GET", body, requestOrigin = appOrigin) => {
    const response = await worker.fetch(new Request(appOrigin + path, {
      method,
      headers: {
        origin: requestOrigin,
        cookie: workerCookie,
        ...(body !== undefined ? { "content-type": "application/json" } : {})
      },
      ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {})
    }), env);
    return responseResult(response);
  };

  const nodeOrigin = `http://127.0.0.1:${port}`;
  const options = await fetch(nodeOrigin + "/auth/register/options", {
    method: "POST",
    headers: { origin: nodeOrigin, "content-type": "application/json" },
    body: JSON.stringify({ setupToken: "ledger-parity-setup-token-long-enough-123" })
  }).then(response => response.json());
  const registered = await fetch(nodeOrigin + "/auth/register/verify", {
    method: "POST", headers: { origin: nodeOrigin, "content-type": "application/json" },
    body: JSON.stringify({ attemptId: options.attemptId, response: { id: "ledger-parity-key" } })
  });
  assert.equal(registered.status, 200);
  const nodeCookie = registered.headers.get("set-cookie").split(";")[0];

  const nodeCall = async (path, method = "GET", body, requestOrigin = nodeOrigin) => {
    let response;
    try {
      response = await fetch(`${nodeOrigin}${path}`, {
        method,
        headers: {
          origin: requestOrigin,
          cookie: nodeCookie,
          ...(body !== undefined ? { "content-type": "application/json" } : {})
        },
        ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {})
      });
    } catch (error) {
      throw new Error(`Node ${method} ${path} failed: ${error.message}`, { cause: error });
    }
    return responseResult(response);
  };

  const path = "/api/v1/ledger/entries";
  const performancePath = "/api/v1/ledger/performance?from=2026-10-01&to=2026-10-11";
  const [nodeEmpty, workerEmpty] = await Promise.all([nodeCall(path), workerCall(path)]);
  assert.equal(nodeEmpty.status, 200);
  assert.deepEqual(workerEmpty, nodeEmpty);
  assert.deepEqual(nodeEmpty.body.entries, []);
  const [nodeNoOpening, workerNoOpening] = await Promise.all([
    nodeCall(performancePath), workerCall(performancePath)
  ]);
  assert.equal(nodeNoOpening.status, 200);
  assert.deepEqual(workerNoOpening, nodeNoOpening);
  assert.equal(nodeNoOpening.body.status, "opening_statement_required");

  const [nodeCreate, workerCreate] = await Promise.all([
    nodeCall(path, "POST", opening), workerCall(path, "POST", opening)
  ]);
  assert.equal(nodeCreate.status, 201);
  assert.deepEqual(workerCreate, nodeCreate);
  assert.deepEqual(nodeCreate.body, { created: true, entry: opening });

  const [nodeRetry, workerRetry] = await Promise.all([
    nodeCall(path, "POST", opening), workerCall(path, "POST", opening)
  ]);
  assert.equal(nodeRetry.status, 200);
  assert.deepEqual(workerRetry, nodeRetry);
  assert.deepEqual(nodeRetry.body, { created: false, entry: opening });

  const changed = { ...opening, cashMinor: opening.cashMinor + 1 };
  const [nodeConflict, workerConflict] = await Promise.all([
    nodeCall(path, "POST", changed), workerCall(path, "POST", changed)
  ]);
  assert.equal(nodeConflict.status, 409);
  assert.deepEqual(workerConflict, nodeConflict);
  const [nodeFinal, workerFinal] = await Promise.all([nodeCall(path), workerCall(path)]);
  assert.deepEqual(nodeFinal, workerFinal);
  assert.deepEqual(nodeFinal.body.entries, [opening], "conflicting retries must not mutate the ledger");

  const [nodeDenied, workerDenied] = await Promise.all([
    nodeCall(path, "POST", "{", "https://attacker.example"),
    workerCall(path, "POST", "{", "https://attacker.example")
  ]);
  assert.equal(nodeDenied.status, 403);
  assert.deepEqual(workerDenied, nodeDenied);
  assert.deepEqual((await nodeCall(path)).body.entries, [opening]);
  assert.deepEqual((await workerCall(path)).body.entries, [opening]);

  const deposit = { id: "mid-period-deposit", type: "deposit", date: "2026-10-06", amountMinor: 5000 };
  const originalWriteFileSync = fs.writeFileSync;
  let failNodePortfolioWrite = true;
  fs.writeFileSync = function(file, ...args) {
    const filename = String(file);
    if (failNodePortfolioWrite && filename.includes("portfolio.json.") && filename.endsWith(".tmp")) {
      throw new Error("Injected portfolio write failure");
    }
    return originalWriteFileSync.call(this, file, ...args);
  };
  workerDB.setPortfolioWriteFailure(true);
  let nodeWriteFailure, workerWriteFailure;
  try {
    [nodeWriteFailure, workerWriteFailure] = await Promise.all([
      nodeCall(path, "POST", deposit), workerCall(path, "POST", deposit)
    ]);
  } finally {
    failNodePortfolioWrite = false;
    fs.writeFileSync = originalWriteFileSync;
    workerDB.setPortfolioWriteFailure(false);
  }
  assert.equal(nodeWriteFailure.status, 500);
  assert.deepEqual(workerWriteFailure, nodeWriteFailure);
  assert.deepEqual((await nodeCall(path)).body.entries, [opening], "failed Node temp write must leave the persisted journal unchanged");
  assert.deepEqual((await workerCall(path)).body.entries, [opening], "failed Worker D1 update must leave the persisted journal unchanged");

  const [nodeDeposit, workerDeposit] = await Promise.all([
    nodeCall(path, "POST", deposit), workerCall(path, "POST", deposit)
  ]);
  assert.equal(nodeDeposit.status, 201);
  assert.deepEqual(workerDeposit, nodeDeposit);
  const [nodeReport, workerReport] = await Promise.all([
    nodeCall(performancePath), workerCall(performancePath)
  ]);
  assert.equal(nodeReport.status, 200);
  assert.deepEqual(workerReport, nodeReport);
  assert.equal(nodeReport.body.status, "ok");
  assert.equal(nodeReport.body.gainMinor, 1900);
  assert.equal(nodeReport.body.netExternalFlowMinor, 5000);
  assert.equal(nodeReport.body.returnPct, 100 * 1900 / 149500);
  assert.deepEqual(nodeReport.body.points.map(point => [point.date, point.cashMinor, point.equityMinor]), [
    ["2026-10-01", 125000, 147000],
    ["2026-10-06", 130000, 153700],
    ["2026-10-11", 130000, 153900]
  ]);

  const validPortfolioBeforeInvalidAmount = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const invalidPersistedAmountPortfolio = {
    ...validPortfolioBeforeInvalidAmount,
    performanceLedger: [...validPortfolioBeforeInvalidAmount.performanceLedger, {
      id: "malformed-fractional-deposit", type: "deposit", date: "2026-10-08", amountMinor: 1.5
    }]
  };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(invalidPersistedAmountPortfolio));
  workerDB.setPortfolio(invalidPersistedAmountPortfolio);
  const nodePortfolioBeforeInvalidAmount = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const workerPortfolioBeforeInvalidAmount = workerDB.readPortfolio();
  const nodePricesBeforeInvalidAmount = JSON.parse(readFileSync(join(directory, "prices.json"), "utf8"));
  const workerPricesBeforeInvalidAmount = workerDB.readPrices();
  const [nodeInvalidAmount, workerInvalidAmount] = await Promise.all([
    nodeCall(performancePath), workerCall(performancePath)
  ]);
  assert.equal(nodeInvalidAmount.status, 200);
  assert.deepEqual(workerInvalidAmount, nodeInvalidAmount);
  assert.equal(nodeInvalidAmount.body.status, "invalid_amount");
  assert.equal(nodeInvalidAmount.body.date, "2026-10-08");
  assert.equal(nodeInvalidAmount.body.gainMinor, null);
  assert.equal(nodeInvalidAmount.body.returnPct, null);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8")), nodePortfolioBeforeInvalidAmount,
    "an invalid persisted amount report must not change the Node journal");
  assert.deepEqual(workerDB.readPortfolio(), workerPortfolioBeforeInvalidAmount,
    "an invalid persisted amount report must not change the Worker journal");
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "prices.json"), "utf8")), nodePricesBeforeInvalidAmount,
    "an invalid persisted amount report must not change Node prices");
  assert.deepEqual(workerDB.readPrices(), workerPricesBeforeInvalidAmount,
    "an invalid persisted amount report must not change Worker prices");
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(validPortfolioBeforeInvalidAmount));
  workerDB.setPortfolio(validPortfolioBeforeInvalidAmount);

  const portfolioBeforeClassificationGate = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const unclassifiedReceiptPortfolio = {
    ...portfolioBeforeClassificationGate,
    mpesaImports: [{
      id: "unclassified-performance-receipt", importGenerationId: "receipt-generation-1",
      date: "2026-10-08", amountMinor: 5000, currency: "KES",
      reconciliation: { status: "cash", appliedMinor: 5000 }
    }]
  };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(unclassifiedReceiptPortfolio));
  workerDB.setPortfolio(unclassifiedReceiptPortfolio);
  const [nodeNeedsClassification, workerNeedsClassification] = await Promise.all([
    nodeCall("/api/v1/ledger/performance?from=2026-10-06&to=2026-10-11"),
    workerCall("/api/v1/ledger/performance?from=2026-10-06&to=2026-10-11")
  ]);
  assert.equal(nodeNeedsClassification.status, 200);
  assert.deepEqual(workerNeedsClassification, nodeNeedsClassification);
  assert.equal(nodeNeedsClassification.body.status, "receipt_classification_required");
  assert.equal(nodeNeedsClassification.body.date, "2026-10-08");
  assert.equal(nodeNeedsClassification.body.receiptId, "unclassified-performance-receipt");
  assert.equal(nodeNeedsClassification.body.gainMinor, null);
  assert.equal(nodeNeedsClassification.body.returnPct, null);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8")), unclassifiedReceiptPortfolio);
  assert.deepEqual(workerDB.readPortfolio(), unclassifiedReceiptPortfolio);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "prices.json"), "utf8")), initialPrices);
  assert.deepEqual(workerPrices, initialPrices);
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(portfolioBeforeClassificationGate));
  workerDB.setPortfolio(portfolioBeforeClassificationGate);

  const voidDeposit = { id: "void-mid-period-deposit", type: "void", date: deposit.date, targetId: deposit.id };
  const [nodeVoid, workerVoid] = await Promise.all([
    nodeCall(path, "POST", voidDeposit), workerCall(path, "POST", voidDeposit)
  ]);
  assert.equal(nodeVoid.status, 201);
  assert.deepEqual(workerVoid, nodeVoid);
  assert.deepEqual(nodeVoid.body, { created: true, entry: voidDeposit });
  const [nodeAfterVoid, workerAfterVoid] = await Promise.all([
    nodeCall(performancePath), workerCall(performancePath)
  ]);
  assert.deepEqual(workerAfterVoid, nodeAfterVoid);
  assert.equal(nodeAfterVoid.body.status, "ok");
  assert.equal(nodeAfterVoid.body.gainMinor, 1900, "voiding the external deposit restores the investment-only gain");
  assert.equal(nodeAfterVoid.body.netExternalFlowMinor, 0);
  const [nodeJournalWithVoid, workerJournalWithVoid] = await Promise.all([nodeCall(path), workerCall(path)]);
  assert.deepEqual(workerJournalWithVoid, nodeJournalWithVoid);
  assert.deepEqual(nodeJournalWithVoid.body.entries.slice(-2), [deposit, voidDeposit], "the original event stays in history beside its void event");
  for (const [id, targetId] of [["void-missing-target", "missing-entry"], ["void-already-voided-target", deposit.id]]) {
    const invalidVoid = { id, type: "void", date: "2026-10-11", targetId };
    const [nodeRejectedVoid, workerRejectedVoid] = await Promise.all([
      nodeCall(path, "POST", invalidVoid), workerCall(path, "POST", invalidVoid)
    ]);
    assert.equal(nodeRejectedVoid.status, 409);
    assert.deepEqual(workerRejectedVoid, nodeRejectedVoid);
    const [nodeJournalAfterReject, workerJournalAfterReject] = await Promise.all([nodeCall(path), workerCall(path)]);
    assert.deepEqual(nodeJournalAfterReject, nodeJournalWithVoid, "rejected corrections leave Node history unchanged");
    assert.deepEqual(workerJournalAfterReject, workerJournalWithVoid, "rejected corrections leave Worker history unchanged");
  }

  const [nodeMissingMark, workerMissingMark] = await Promise.all([
    nodeCall("/api/v1/ledger/performance?from=2026-10-02&to=2026-10-11"),
    workerCall("/api/v1/ledger/performance?from=2026-10-02&to=2026-10-11")
  ]);
  assert.equal(nodeMissingMark.status, 200);
  assert.deepEqual(workerMissingMark, nodeMissingMark);
  assert.equal(nodeMissingMark.body.status, "missing_endpoint_quotes");
  assert.equal(nodeMissingMark.body.gainMinor, null);
  assert.equal(nodeMissingMark.body.returnPct, null);

  const tenantPricesWithoutClosingMark = { ...initialPrices, snapshots: initialPrices.snapshots.slice(0, -1) };
  writeFileSync(join(directory, "prices.json"), JSON.stringify(tenantPricesWithoutClosingMark));
  workerPrices = tenantPricesWithoutClosingMark;
  const archiveOnlyClosingMark = quote("2026-10-11", 12, 19);
  workerDB.archiveSnapshot(archiveOnlyClosingMark);
  const [nodeArchiveGap, workerArchiveBackfill] = await Promise.all([
    nodeCall(performancePath), workerCall(performancePath)
  ]);
  assert.equal(nodeArchiveGap.status, 200);
  assert.equal(nodeArchiveGap.body.status, "missing_endpoint_quotes", "Node uses the tenant snapshot without a closing mark");
  assert.deepEqual(workerArchiveBackfill.body.points.at(-1), {
    date: "2026-10-11", cashMinor: 125000, equityMinor: 148900, missing: []
  }, "Worker fills the endpoint from the shared public archive");
  assert.equal(workerArchiveBackfill.body.status, "ok");
  assert.equal(workerArchiveBackfill.body.gainMinor, 1900);
  assert.equal(workerArchiveBackfill.body.returnPct, 100 * 1900 / 147000);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "prices.json"), "utf8")), tenantPricesWithoutClosingMark,
    "using shared history must not write it into the Node tenant price file");
  assert.deepEqual(workerPrices, tenantPricesWithoutClosingMark,
    "using shared history must not mutate the Worker tenant price object");

  for (const invalidPath of [
    "/api/v1/ledger/performance?from=2026-02-30&to=2026-10-11",
    "/api/v1/ledger/performance?from=2026-10-11&to=2026-10-01"
  ]) {
    const [nodeInvalid, workerInvalid] = await Promise.all([
      nodeCall(invalidPath), workerCall(invalidPath)
    ]);
    assert.equal(nodeInvalid.status, 400);
    assert.deepEqual(workerInvalid, nodeInvalid);
  }

  const handoffPrices = structuredClone(initialPrices);
  handoffPrices.snapshots[0].source = "Synthetic source A";
  handoffPrices.snapshots[1].source = "Synthetic source A";
  writeFileSync(join(directory, "prices.json"), JSON.stringify(handoffPrices));
  workerPrices = handoffPrices;
  workerDB.setPrices(handoffPrices);
  const [nodeHandoff, workerHandoff] = await Promise.all([nodeCall(performancePath), workerCall(performancePath)]);
  assert.deepEqual(workerHandoff, nodeHandoff);
  assert.equal(nodeHandoff.body.status, "mixed_sources");
  assert.equal(nodeHandoff.body.gainMinor, null);
  assert.equal(nodeHandoff.body.returnPct, null);
  assert.deepEqual(nodeHandoff.body.sourceCoverage, [
    { ticker: "ABSA", sources: ["Synthetic ledger parity fixture", "Synthetic source A"], unattributedObservations: 0 },
    { ticker: "KCB", sources: ["Synthetic ledger parity fixture", "Synthetic source A"], unattributedObservations: 0 }
  ]);

  const unattributedPrices = structuredClone(initialPrices);
  for (const snapshot of unattributedPrices.snapshots.slice(0, 2)) delete snapshot.source;
  writeFileSync(join(directory, "prices.json"), JSON.stringify(unattributedPrices));
  workerPrices = unattributedPrices;
  workerDB.setPrices(unattributedPrices);
  const [nodeUnattributed, workerUnattributed] = await Promise.all([nodeCall(performancePath), workerCall(performancePath)]);
  assert.deepEqual(workerUnattributed, nodeUnattributed);
  assert.equal(nodeUnattributed.body.status, "source_unavailable");
  assert.equal(nodeUnattributed.body.gainMinor, null);
  assert.equal(nodeUnattributed.body.returnPct, null);
  assert.deepEqual(nodeUnattributed.body.sourceCoverage, [
    { ticker: "ABSA", sources: ["Synthetic ledger parity fixture"], unattributedObservations: 2 },
    { ticker: "KCB", sources: ["Synthetic ledger parity fixture"], unattributedObservations: 2 }
  ]);

  const amount = 9_999_999_999_999;
  const unsafeIntermediatePortfolio = {
    ...initialPortfolio,
    performanceLedger: [{ id: "opening-large-cash", type: "opening", date: "2026-10-01", cashMinor: 5_000_000_000_000, holdings: {} },
      ...Array.from({ length: 1000 }, (_, index) => ({ id: `large-deposit-${index}`, type: "deposit", date: "2026-10-02", amountMinor: amount })),
      ...Array.from({ length: 1000 }, (_, index) => ({ id: `large-withdrawal-${index}`, type: "withdrawal", date: "2026-10-02", amountMinor: amount }))]
  };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(unsafeIntermediatePortfolio));
  workerDB.setPortfolio(unsafeIntermediatePortfolio);
  const [nodeUnsafeBalance, workerUnsafeBalance] = await Promise.all([
    nodeCall(performancePath), workerCall(performancePath)
  ]);
  assert.deepEqual(workerUnsafeBalance, nodeUnsafeBalance);
  assert.equal(nodeUnsafeBalance.status, 200);
  assert.equal(nodeUnsafeBalance.body.status, "invalid_cash_balance");

  const capEntries = Array.from({ length: 5000 }, (_, index) => ({
    id: `cap-${index}`, type: "deposit", date: "2026-10-01", amountMinor: 1
  }));
  const cappedPortfolio = { ...initialPortfolio, performanceLedger: capEntries };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(cappedPortfolio));
  workerDB.setPortfolio(cappedPortfolio);
  const [nodeAtLimit, workerAtLimit] = await Promise.all([
    nodeCall(path, "POST", { id: "cap-overflow", type: "deposit", date: "2026-10-11", amountMinor: 1 }),
    workerCall(path, "POST", { id: "cap-overflow", type: "deposit", date: "2026-10-11", amountMinor: 1 })
  ]);
  assert.deepEqual(nodeAtLimit, { status: 413, body: { error: "Ledger entry limit reached." } });
  assert.deepEqual(workerAtLimit, nodeAtLimit);
  const nodeCappedPortfolio = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const workerCappedPortfolio = workerDB.readPortfolio();
  assert.deepEqual(workerCappedPortfolio, nodeCappedPortfolio);
  assert.deepEqual(nodeCappedPortfolio.performanceLedger, capEntries, "rejected append must preserve the ledger");

  const storageOverflow = { id: "storage-overflow", type: "deposit", date: "2026-10-11", amountMinor: 1 };
  const sizeEntries = [];
  for (let index = 0; index < 5000; index += 1) {
    sizeEntries.push({
      id: `size-${String(index).padStart(4, "0")}-${"x".repeat(65)}`,
      type: "deposit", date: "2026-10-01", amountMinor: 1
    });
    if (Buffer.byteLength(JSON.stringify([...sizeEntries, storageOverflow])) > 512 * 1024) break;
  }
  assert.ok(sizeEntries.length < 5000, "fixture must reach the byte cap before the entry-count cap");
  assert.ok(Buffer.byteLength(JSON.stringify(sizeEntries)) <= 512 * 1024);
  assert.ok(Buffer.byteLength(JSON.stringify([...sizeEntries, storageOverflow])) > 512 * 1024);
  const sizeLimitedPortfolio = { ...initialPortfolio, performanceLedger: sizeEntries };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(sizeLimitedPortfolio));
  workerDB.setPortfolio(sizeLimitedPortfolio);
  const [nodeAtSizeLimit, workerAtSizeLimit] = await Promise.all([
    nodeCall(path, "POST", storageOverflow), workerCall(path, "POST", storageOverflow)
  ]);
  assert.deepEqual(nodeAtSizeLimit, { status: 413, body: { error: "Historical ledger storage limit reached." } });
  assert.deepEqual(workerAtSizeLimit, nodeAtSizeLimit);
  const nodeSizeLimitedPortfolio = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const workerSizeLimitedPortfolio = workerDB.readPortfolio();
  assert.deepEqual(workerSizeLimitedPortfolio, nodeSizeLimitedPortfolio);
  assert.deepEqual(nodeSizeLimitedPortfolio.performanceLedger, sizeEntries,
    "rejected append must preserve the byte-limited ledger");

  const oversizedLedgerBody = JSON.stringify({
    id: "oversized-ledger-body", type: "deposit", date: "2026-10-11", amountMinor: 1
  }) + " ".repeat(32 * 1024);
  assert.ok(Buffer.byteLength(oversizedLedgerBody) > 32768);
  const [nodeBodyTooLarge, workerBodyTooLarge] = await Promise.all([
    nodeCall(path, "POST", oversizedLedgerBody), workerCall(path, "POST", oversizedLedgerBody)
  ]);
  assert.deepEqual(nodeBodyTooLarge, { status: 413, body: { error: "Request is too large." } });
  assert.deepEqual(workerBodyTooLarge, nodeBodyTooLarge);
  const nodeAfterOversize = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const workerAfterOversize = workerDB.readPortfolio();
  assert.deepEqual(workerAfterOversize, nodeAfterOversize);
  assert.deepEqual(nodeAfterOversize.performanceLedger, sizeEntries,
    "oversized request must not mutate either ledger");

  const zeroCapitalPortfolio = {
    ...initialPortfolio,
    performanceLedger: [{
      id: "zero-weighted-capital-opening", type: "opening", date: "2026-10-01",
      cashMinor: 0, holdings: {}
    }]
  };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(zeroCapitalPortfolio));
  workerDB.setPortfolio(zeroCapitalPortfolio);
  const nodePortfolioBeforeZeroCapital = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const workerPortfolioBeforeZeroCapital = workerDB.readPortfolio();
  const nodePricesBeforeZeroCapital = JSON.parse(readFileSync(join(directory, "prices.json"), "utf8"));
  const workerPricesBeforeZeroCapital = workerDB.readPrices();
  const [nodeZeroCapital, workerZeroCapital] = await Promise.all([
    nodeCall(performancePath), workerCall(performancePath)
  ]);
  assert.equal(nodeZeroCapital.status, 200);
  assert.deepEqual(workerZeroCapital, nodeZeroCapital);
  assert.equal(nodeZeroCapital.body.status, "nonpositive_weighted_capital");
  assert.equal(nodeZeroCapital.body.gainMinor, 0);
  assert.equal(nodeZeroCapital.body.returnPct, null);
  assert.deepEqual(nodeZeroCapital.body.sourceCoverage, []);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8")), nodePortfolioBeforeZeroCapital,
    "calculating the zero-capital report must not change the Node journal");
  assert.deepEqual(workerDB.readPortfolio(), workerPortfolioBeforeZeroCapital,
    "calculating the zero-capital report must not change the Worker journal");
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "prices.json"), "utf8")), nodePricesBeforeZeroCapital,
    "calculating the zero-capital report must not change Node prices");
  assert.deepEqual(workerDB.readPrices(), workerPricesBeforeZeroCapital,
    "calculating the zero-capital report must not change Worker prices");

  const invalidInventoryPortfolio = {
    ...initialPortfolio,
    performanceLedger: [{
      id: "inventory-opening", type: "opening", date: "2026-10-01",
      cashMinor: 125000, holdings: { ABSA: 1 }
    }],
    trades: [{ id: "oversell-absa", ticker: "ABSA", date: "2026-10-06", side: "sell", qty: 2, total: 15 }]
  };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(invalidInventoryPortfolio));
  workerDB.setPortfolio(invalidInventoryPortfolio);
  const nodePortfolioBeforeInvalidInventory = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const workerPortfolioBeforeInvalidInventory = workerDB.readPortfolio();
  const nodePricesBeforeInvalidInventory = JSON.parse(readFileSync(join(directory, "prices.json"), "utf8"));
  const workerPricesBeforeInvalidInventory = workerDB.readPrices();
  const [nodeInvalidInventory, workerInvalidInventory] = await Promise.all([
    nodeCall(performancePath), workerCall(performancePath)
  ]);
  assert.equal(nodeInvalidInventory.status, 200);
  assert.deepEqual(workerInvalidInventory, nodeInvalidInventory);
  assert.equal(nodeInvalidInventory.body.status, "invalid_inventory");
  assert.equal(nodeInvalidInventory.body.date, "2026-10-06");
  assert.equal(nodeInvalidInventory.body.ticker, "ABSA");
  assert.equal(nodeInvalidInventory.body.gainMinor, null);
  assert.equal(nodeInvalidInventory.body.returnPct, null);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8")), nodePortfolioBeforeInvalidInventory,
    "calculating the invalid-inventory report must not change the Node journal");
  assert.deepEqual(workerDB.readPortfolio(), workerPortfolioBeforeInvalidInventory,
    "calculating the invalid-inventory report must not change the Worker journal");
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "prices.json"), "utf8")), nodePricesBeforeInvalidInventory,
    "calculating the invalid-inventory report must not change Node prices");
  assert.deepEqual(workerDB.readPrices(), workerPricesBeforeInvalidInventory,
    "calculating the invalid-inventory report must not change Worker prices");

  const outOfRangePortfolio = {
    ...initialPortfolio,
    performanceLedger: [{
      id: "out-of-range-opening", type: "opening", date: "2026-10-01",
      cashMinor: 0, holdings: { ABSA: 1000000000 }
    }]
  };
  const outOfRangePrices = structuredClone(initialPrices);
  for (const snapshot of outOfRangePrices.snapshots) {
    snapshot.quotes.ABSA = { price: 100000000, asOf: snapshot.date };
  }
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(outOfRangePortfolio));
  workerDB.setPortfolio(outOfRangePortfolio);
  writeFileSync(join(directory, "prices.json"), JSON.stringify(outOfRangePrices));
  workerPrices = outOfRangePrices;
  workerDB.setPrices(outOfRangePrices);
  const nodePortfolioBeforeOutOfRange = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const workerPortfolioBeforeOutOfRange = workerDB.readPortfolio();
  const nodePricesBeforeOutOfRange = JSON.parse(readFileSync(join(directory, "prices.json"), "utf8"));
  const workerPricesBeforeOutOfRange = workerDB.readPrices();
  const [nodeOutOfRange, workerOutOfRange] = await Promise.all([
    nodeCall(performancePath), workerCall(performancePath)
  ]);
  assert.equal(nodeOutOfRange.status, 200);
  assert.deepEqual(workerOutOfRange, nodeOutOfRange);
  assert.equal(nodeOutOfRange.body.status, "valuation_out_of_range");
  assert.equal(nodeOutOfRange.body.date, "2026-10-01");
  assert.equal(nodeOutOfRange.body.gainMinor, null);
  assert.equal(nodeOutOfRange.body.returnPct, null);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8")), nodePortfolioBeforeOutOfRange,
    "an out-of-range valuation must not change the Node journal");
  assert.deepEqual(workerDB.readPortfolio(), workerPortfolioBeforeOutOfRange,
    "an out-of-range valuation must not change the Worker journal");
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "prices.json"), "utf8")), nodePricesBeforeOutOfRange,
    "an out-of-range valuation must not change Node prices");
  assert.deepEqual(workerDB.readPrices(), workerPricesBeforeOutOfRange,
    "an out-of-range valuation must not change Worker prices");

  const aggregateOutOfRangePortfolio = {
    ...initialPortfolio,
    performanceLedger: [{
      id: "aggregate-out-of-range-opening", type: "opening", date: "2026-10-01",
      cashMinor: 0, holdings: { ABSA: 1000000000, KCB: 1000000000 }
    }]
  };
  const singleHoldingMinor = 45100 * 100 * 1000000000;
  assert.equal(Number.isSafeInteger(singleHoldingMinor), true);
  assert.equal(Number.isSafeInteger(singleHoldingMinor * 2), false,
    "the fixture must overflow only when the two individually safe holding values are combined");
  const aggregateOutOfRangePrices = structuredClone(initialPrices);
  for (const snapshot of aggregateOutOfRangePrices.snapshots) {
    snapshot.quotes.ABSA = { price: 45100, asOf: snapshot.date };
    snapshot.quotes.KCB = { price: 45100, asOf: snapshot.date };
  }
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(aggregateOutOfRangePortfolio));
  workerDB.setPortfolio(aggregateOutOfRangePortfolio);
  writeFileSync(join(directory, "prices.json"), JSON.stringify(aggregateOutOfRangePrices));
  workerPrices = aggregateOutOfRangePrices;
  workerDB.setPrices(aggregateOutOfRangePrices);
  const nodePortfolioBeforeAggregateOutOfRange = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const workerPortfolioBeforeAggregateOutOfRange = workerDB.readPortfolio();
  const nodePricesBeforeAggregateOutOfRange = JSON.parse(readFileSync(join(directory, "prices.json"), "utf8"));
  const workerPricesBeforeAggregateOutOfRange = workerDB.readPrices();
  const [nodeAggregateOutOfRange, workerAggregateOutOfRange] = await Promise.all([
    nodeCall(performancePath), workerCall(performancePath)
  ]);
  assert.equal(nodeAggregateOutOfRange.status, 200);
  assert.deepEqual(workerAggregateOutOfRange, nodeAggregateOutOfRange);
  assert.equal(nodeAggregateOutOfRange.body.status, "valuation_out_of_range");
  assert.equal(nodeAggregateOutOfRange.body.date, "2026-10-01");
  assert.equal(nodeAggregateOutOfRange.body.gainMinor, null);
  assert.equal(nodeAggregateOutOfRange.body.returnPct, null);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8")), nodePortfolioBeforeAggregateOutOfRange,
    "an aggregate out-of-range valuation must not change the Node journal");
  assert.deepEqual(workerDB.readPortfolio(), workerPortfolioBeforeAggregateOutOfRange,
    "an aggregate out-of-range valuation must not change the Worker journal");
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "prices.json"), "utf8")), nodePricesBeforeAggregateOutOfRange,
    "an aggregate out-of-range valuation must not change Node prices");
  assert.deepEqual(workerDB.readPrices(), workerPricesBeforeAggregateOutOfRange,
    "an aggregate out-of-range valuation must not change Worker prices");

  const offsettingTotals = Array.from({ length: 1000 }, (_, index) => [
    { id: `large-dividend-${index}`, type: "dividend", date: "2026-10-06", ticker: "ABSA", amountMinor: 10000000000000 },
    { id: `large-fee-${index}`, type: "fee", date: "2026-10-06", amountMinor: 10000000000000 }
  ]).flat();
  const periodTotalsPortfolio = {
    ...initialPortfolio,
    performanceLedger: [{
      id: "period-totals-opening", type: "opening", date: "2026-10-01",
      cashMinor: 0, holdings: {}
    }, ...offsettingTotals]
  };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(periodTotalsPortfolio));
  workerDB.setPortfolio(periodTotalsPortfolio);
  const nodePortfolioBeforePeriodTotals = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const workerPortfolioBeforePeriodTotals = workerDB.readPortfolio();
  const nodePricesBeforePeriodTotals = JSON.parse(readFileSync(join(directory, "prices.json"), "utf8"));
  const workerPricesBeforePeriodTotals = workerDB.readPrices();
  const [nodePeriodTotals, workerPeriodTotals] = await Promise.all([
    nodeCall(performancePath), workerCall(performancePath)
  ]);
  assert.equal(nodePeriodTotals.status, 200);
  assert.deepEqual(workerPeriodTotals, nodePeriodTotals);
  assert.equal(nodePeriodTotals.body.status, "period_totals_out_of_range");
  assert.equal(nodePeriodTotals.body.gainMinor, null);
  assert.equal(nodePeriodTotals.body.returnPct, null);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8")), nodePortfolioBeforePeriodTotals,
    "out-of-range period totals must not change the Node journal");
  assert.deepEqual(workerDB.readPortfolio(), workerPortfolioBeforePeriodTotals,
    "out-of-range period totals must not change the Worker journal");
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "prices.json"), "utf8")), nodePricesBeforePeriodTotals,
    "out-of-range period totals must not change Node prices");
  assert.deepEqual(workerDB.readPrices(), workerPricesBeforePeriodTotals,
    "out-of-range period totals must not change Worker prices");

  const reconciliationPortfolio = { ...initialPortfolio, performanceLedger: [opening] };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(reconciliationPortfolio));
  workerDB.setPortfolio(reconciliationPortfolio);
  writeFileSync(join(directory, "prices.json"), JSON.stringify(initialPrices));
  workerPrices = initialPrices;
  workerDB.setPrices(initialPrices);
  const mismatchedCheckpoint = {
    id: "one-minor-unit-checkpoint", type: "checkpoint", date: "2026-10-06",
    cashMinor: opening.cashMinor + 1, holdings: opening.holdings
  };
  const [nodeCheckpointWrite, workerCheckpointWrite] = await Promise.all([
    nodeCall(path, "POST", mismatchedCheckpoint), workerCall(path, "POST", mismatchedCheckpoint)
  ]);
  assert.equal(nodeCheckpointWrite.status, 201);
  assert.deepEqual(workerCheckpointWrite, nodeCheckpointWrite);
  const [nodeCheckpointJournal, workerCheckpointJournal] = await Promise.all([
    nodeCall(path), workerCall(path)
  ]);
  assert.deepEqual(workerCheckpointJournal, nodeCheckpointJournal);
  assert.deepEqual(nodeCheckpointJournal.body.entries, [opening, mismatchedCheckpoint]);
  const nodePortfolioBeforeMismatchReport = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const workerPortfolioBeforeMismatchReport = workerDB.readPortfolio();
  const nodePricesBeforeMismatchReport = JSON.parse(readFileSync(join(directory, "prices.json"), "utf8"));
  const workerPricesBeforeMismatchReport = workerDB.readPrices();
  const [nodeMismatchReport, workerMismatchReport] = await Promise.all([
    nodeCall(performancePath), workerCall(performancePath)
  ]);
  assert.equal(nodeMismatchReport.status, 200);
  assert.deepEqual(workerMismatchReport, nodeMismatchReport);
  assert.equal(nodeMismatchReport.body.status, "statement_mismatch");
  assert.equal(nodeMismatchReport.body.date, mismatchedCheckpoint.date);
  assert.deepEqual(nodeMismatchReport.body.checkpoints, [{ date: mismatchedCheckpoint.date, matches: false }]);
  assert.equal(nodeMismatchReport.body.gainMinor, null);
  assert.equal(nodeMismatchReport.body.returnPct, null);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8")), nodePortfolioBeforeMismatchReport,
    "a mismatched report read must not change the Node journal");
  assert.deepEqual(workerDB.readPortfolio(), workerPortfolioBeforeMismatchReport,
    "a mismatched report read must not change the Worker journal");
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "prices.json"), "utf8")), nodePricesBeforeMismatchReport,
    "a mismatched report read must not change Node prices");
  assert.deepEqual(workerDB.readPrices(), workerPricesBeforeMismatchReport,
    "a mismatched report read must not change Worker prices");

  const splitOpening = {
    id: "fractional-split-opening", type: "opening", date: "2026-10-01",
    cashMinor: 100000, holdings: { ABSA: 1 }
  };
  const splitPortfolio = { ...initialPortfolio, performanceLedger: [splitOpening] };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(splitPortfolio));
  workerDB.setPortfolio(splitPortfolio);
  writeFileSync(join(directory, "prices.json"), JSON.stringify(initialPrices));
  workerPrices = initialPrices;
  workerDB.setPrices(initialPrices);
  const splitEntry = {
    id: "fractional-three-for-two", type: "split", date: "2026-10-06",
    ticker: "ABSA", numerator: 3, denominator: 2
  };
  const [nodeSplitWrite, workerSplitWrite] = await Promise.all([
    nodeCall(path, "POST", splitEntry), workerCall(path, "POST", splitEntry)
  ]);
  assert.equal(nodeSplitWrite.status, 201);
  assert.deepEqual(workerSplitWrite, nodeSplitWrite);
  const [nodeSplitJournal, workerSplitJournal] = await Promise.all([nodeCall(path), workerCall(path)]);
  assert.deepEqual(workerSplitJournal, nodeSplitJournal);
  assert.deepEqual(nodeSplitJournal.body.entries, [splitOpening, splitEntry]);
  const nodePortfolioBeforeSplitReport = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const workerPortfolioBeforeSplitReport = workerDB.readPortfolio();
  const nodePricesBeforeSplitReport = JSON.parse(readFileSync(join(directory, "prices.json"), "utf8"));
  const workerPricesBeforeSplitReport = workerDB.readPrices();
  const [nodeSplitReport, workerSplitReport] = await Promise.all([
    nodeCall(performancePath), workerCall(performancePath)
  ]);
  assert.equal(nodeSplitReport.status, 200);
  assert.deepEqual(workerSplitReport, nodeSplitReport);
  assert.equal(nodeSplitReport.body.status, "fractional_or_unsupported_split");
  assert.equal(nodeSplitReport.body.date, splitEntry.date);
  assert.equal(nodeSplitReport.body.ticker, splitEntry.ticker);
  assert.equal(nodeSplitReport.body.gainMinor, null);
  assert.equal(nodeSplitReport.body.returnPct, null);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8")), nodePortfolioBeforeSplitReport,
    "an unsupported fractional split report must not change the Node journal");
  assert.deepEqual(workerDB.readPortfolio(), workerPortfolioBeforeSplitReport,
    "an unsupported fractional split report must not change the Worker journal");
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "prices.json"), "utf8")), nodePricesBeforeSplitReport,
    "an unsupported fractional split report must not change Node prices");
  assert.deepEqual(workerDB.readPrices(), workerPricesBeforeSplitReport,
    "an unsupported fractional split report must not change Worker prices");

  const malformedLegacyTrade = {
    id: "malformed-legacy-side",
    ticker: "ABSA",
    date: "2026-10-06",
    side: "transfer",
    qty: 1,
    total: 10
  };
  const malformedTradePortfolio = {
    ...initialPortfolio,
    performanceLedger: [{
      id: "malformed-trade-opening", type: "opening", date: "2026-10-01",
      cashMinor: 100000, holdings: { ABSA: 1 }
    }],
    trades: [malformedLegacyTrade]
  };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(malformedTradePortfolio));
  workerDB.setPortfolio(malformedTradePortfolio);
  writeFileSync(join(directory, "prices.json"), JSON.stringify(initialPrices));
  workerPrices = initialPrices;
  workerDB.setPrices(initialPrices);
  const nodePortfolioBeforeMalformedTrade = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const workerPortfolioBeforeMalformedTrade = workerDB.readPortfolio();
  const nodePricesBeforeMalformedTrade = JSON.parse(readFileSync(join(directory, "prices.json"), "utf8"));
  const workerPricesBeforeMalformedTrade = workerDB.readPrices();
  const [nodeMalformedTradeReport, workerMalformedTradeReport] = await Promise.all([
    nodeCall(performancePath), workerCall(performancePath)
  ]);
  assert.equal(nodeMalformedTradeReport.status, 200);
  assert.deepEqual(workerMalformedTradeReport, nodeMalformedTradeReport);
  assert.equal(nodeMalformedTradeReport.body.status, "invalid_trade");
  assert.equal(nodeMalformedTradeReport.body.date, malformedLegacyTrade.date);
  assert.equal(nodeMalformedTradeReport.body.id, malformedLegacyTrade.id);
  assert.equal(nodeMalformedTradeReport.body.gainMinor, null);
  assert.equal(nodeMalformedTradeReport.body.returnPct, null);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8")), nodePortfolioBeforeMalformedTrade,
    "an invalid legacy trade report must not change the Node journal");
  assert.deepEqual(workerDB.readPortfolio(), workerPortfolioBeforeMalformedTrade,
    "an invalid legacy trade report must not change the Worker journal");
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "prices.json"), "utf8")), nodePricesBeforeMalformedTrade,
    "an invalid legacy trade report must not change Node prices");
  assert.deepEqual(workerDB.readPrices(), workerPricesBeforeMalformedTrade,
    "an invalid legacy trade report must not change Worker prices");
});
