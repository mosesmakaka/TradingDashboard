/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/mpesa-parity-dispatch.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import serverModule from "../server.js";
import worker from "../worker.mjs";

const { createServer } = serverModule;
const originWorker = "https://portfolio.example";
const csv = [
  "transaction_id,date,description,amount,currency",
  "txn-cash,2026-10-12,Transfer in,50.00,KES",
  "txn-buy,2026-10-12,Share order,-100.00,KES"
].join("\n");
const portfolio = {
  account: { name: "Parity fixture", currency: "KES", cash: 0 },
  trades: [
    { id: "existing-buy", date: "2026-10-11", ticker: "PORT", side: "buy", qty: 1, price: 50, total: 50 },
    { id: "existing-sale", date: "2026-10-13", ticker: "PORT", side: "sell", qty: 2, price: 60, total: 120 }
  ]
};
const prices = { stocks: { PORT: { name: "Port" } }, snapshots: [] };

function webauthnMock() {
  return {
    generateRegistrationOptions: async () => ({ challenge: "parity-registration" }),
    verifyRegistrationResponse: async ({ response }) => ({
      verified: true,
      registrationInfo: {
        credential: { id: response.id, publicKey: Buffer.from("synthetic-key"), counter: 0, transports: [] },
        userVerified: true, credentialDeviceType: "singleDevice", credentialBackedUp: false
      }
    })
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

async function nodeRequest(port, path, body, cookie, requestOrigin) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
      ...(requestOrigin ? { origin: requestOrigin } : { origin: `http://127.0.0.1:${port}` })
    },
    body: JSON.stringify(body)
  });
  return { status: response.status, body: await response.json() };
}

function stablePortfolio(value) {
  return {
    cash: value.account.cash,
    trades: value.trades.map(({ id, date, ticker, side, qty, price, total }) => ({ id, date, ticker, side, qty, price, total })),
    imports: (value.mpesaImports || []).map(({ id, date, description, amountMinor, currency, reconciliation }) => ({
      id, date, description, amountMinor, currency, reconciliation
    }))
  };
}

test("paired Node and Worker M-Pesa dispatches preserve response and mutation contracts", async t => {
  const directory = mkdtempSync(join(tmpdir(), "mpesa-parity-"));
  const server = createServer({
    env: { AUTH_SETUP_TOKEN: "parity-setup-token-long-enough-123456" },
    dataDir: directory,
    webauthn: webauthnMock()
  });
  const port = await listen(server);
  t.after(() => {
    server.close();
    rmSync(directory, { recursive: true, force: true });
  });
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(portfolio));
  writeFileSync(join(directory, "prices.json"), JSON.stringify(prices));

  const setupOrigin = `http://127.0.0.1:${port}`;
  const registrationOptions = await fetch(setupOrigin + "/auth/register/options", {
    method: "POST", headers: { origin: setupOrigin, "content-type": "application/json" },
    body: JSON.stringify({ setupToken: "parity-setup-token-long-enough-123456" })
  }).then(response => response.json());
  const registration = await fetch(setupOrigin + "/auth/register/verify", {
    method: "POST", headers: { origin: setupOrigin, "content-type": "application/json" },
    body: JSON.stringify({ attemptId: registrationOptions.attemptId, response: { id: "mpesa-parity-key" } })
  });
  assert.equal(registration.status, 200);
  const nodeCookie = registration.headers.get("set-cookie").split(";")[0];

  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sql.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  }
  const workerSession = "mpesa-worker-session";
  const hash = value => createHash("sha256").update(value).digest("hex");
  sql.prepare("INSERT INTO credentials (id, public_key, counter, transports, label, created_at, device_type, backed_up, user_id) VALUES (?, ?, 0, '[]', 'Parity fixture', 'today', 'singleDevice', 0, 'legacy-owner')")
    .run("mpesa-parity-key", "synthetic-key");
  sql.prepare("INSERT INTO sessions (token_hash, credential_id, expires_at, user_id) VALUES (?, ?, ?, 'legacy-owner')")
    .run(hash(workerSession), "mpesa-parity-key", Date.now() + 60_000);
  const DB = {
    prepare(query) {
      return {
        all: () => ({ results: sql.prepare(query).all() }),
        bind(...values) {
        const statement = sql.prepare(query);
        return {
          first: () => statement.get(...values) ?? null,
          all: () => ({ results: statement.all(...values) }),
          run: () => {
            const result = statement.run(...values);
            return { meta: { changes: result.changes } };
          }
        };
      } };
    }
  };
  const env = {
    DB,
    ASSETS: { fetch: async request => {
      const pathname = new URL(request.url).pathname;
      if (pathname === "/data/portfolio.json") return Response.json(portfolio);
      if (pathname === "/data/prices.json") return Response.json(prices);
      return new Response("Not found", { status: 404 });
    } }
  };
  const workerRequest = async (path, body, requestOrigin = originWorker) => {
    const response = await worker.fetch(new Request(originWorker + path, {
      method: "POST",
      headers: {
        origin: requestOrigin,
        "content-type": "application/json",
        cookie: "__Host-admin_session=" + workerSession
      },
      body: JSON.stringify(body)
    }), env);
    return { status: response.status, body: await response.json() };
  };
  const nodePortfolio = () => fetch(setupOrigin + "/data/portfolio.json", { headers: { cookie: nodeCookie } }).then(r => r.json());
  const workerPortfolio = async () => worker.fetch(new Request(originWorker + "/data/portfolio.json", {
    headers: { cookie: "__Host-admin_session=" + workerSession }
  }), env).then(r => r.json());
  const nodeGet = async path => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { headers: { cookie: nodeCookie } });
    return { status: response.status, body: await response.json() };
  };
  const workerGet = async path => {
    const response = await worker.fetch(new Request(originWorker + path, {
      headers: { cookie: "__Host-admin_session=" + workerSession }
    }), env);
    return { status: response.status, body: await response.json() };
  };
  const callBoth = async (path, body) => Promise.all([
    nodeRequest(port, path, body, nodeCookie),
    workerRequest(path, body)
  ]);

  const [nodePreview, workerPreview] = await callBoth("/api/mpesa/preview", { csv });
  assert.equal(nodePreview.status, 200);
  assert.deepEqual(workerPreview, nodePreview);
  assert.equal(nodePreview.body.transactions.length, 2);

  const beforeConsent = stablePortfolio(await nodePortfolio());
  assert.deepEqual(stablePortfolio(await workerPortfolio()), beforeConsent);
  const overCsvByteLimit = [
    "transaction_id,date,description,amount,currency",
    ...Array.from({ length: 500 }, (_, index) => `byte-${index + 1},2026-10-12,${"x".repeat(200)},1.00,KES`)
  ].join("\n");
  assert.ok(Buffer.byteLength(overCsvByteLimit) > 100 * 1024, "fixture exceeds the 100 KiB CSV cap");
  assert.ok(Buffer.byteLength(JSON.stringify({ csv: overCsvByteLimit, consent: true })) < 256 * 1024,
    "fixture stays below the JSON request-body limit");
  const [nodeCsvBytesLimit, workerCsvBytesLimit] = await callBoth("/api/mpesa/import", {
    csv: overCsvByteLimit, consent: true
  });
  assert.deepEqual(nodeCsvBytesLimit, {
    status: 413, body: { error: "CSV statements must be 100 KB or smaller." }
  });
  assert.deepEqual(workerCsvBytesLimit, nodeCsvBytesLimit);
  assert.deepEqual(stablePortfolio(await nodePortfolio()), beforeConsent);
  assert.deepEqual(stablePortfolio(await workerPortfolio()), beforeConsent);

  const overRowLimitCsv = [
    "transaction_id,date,description,amount,currency",
    ...Array.from({ length: 501 }, (_, index) => `row-${index + 1},2026-10-12,Transfer in,1.00,KES`)
  ].join("\n");
  assert.ok(Buffer.byteLength(overRowLimitCsv) < 100 * 1024, "fixture stays below the separate CSV byte limit");
  assert.ok(Buffer.byteLength(JSON.stringify({ csv: overRowLimitCsv, consent: true })) < 256 * 1024,
    "fixture stays below the JSON request-body limit");
  const [nodeCsvLimit, workerCsvLimit] = await callBoth("/api/mpesa/import", {
    csv: overRowLimitCsv, consent: true
  });
  assert.deepEqual(nodeCsvLimit, {
    status: 413, body: { error: "A CSV can contain at most 500 transactions." }
  });
  assert.deepEqual(workerCsvLimit, nodeCsvLimit);
  assert.deepEqual(stablePortfolio(await nodePortfolio()), beforeConsent);
  assert.deepEqual(stablePortfolio(await workerPortfolio()), beforeConsent);

  const [nodeConsent, workerConsent] = await callBoth("/api/mpesa/import", { csv });
  assert.equal(nodeConsent.status, 400);
  assert.deepEqual(workerConsent, nodeConsent);
  assert.deepEqual(stablePortfolio(await nodePortfolio()), beforeConsent);
  assert.deepEqual(stablePortfolio(await workerPortfolio()), beforeConsent);

  const [nodeImport, workerImport] = await callBoth("/api/mpesa/import", { csv, consent: true });
  assert.equal(nodeImport.status, 200);
  assert.deepEqual({ imported: nodeImport.body.imported, duplicates: nodeImport.body.duplicates }, { imported: 2, duplicates: 0 });
  assert.deepEqual({ imported: workerImport.body.imported, duplicates: workerImport.body.duplicates }, { imported: 2, duplicates: 0 });
  assert.deepEqual(workerImport.body.imported, nodeImport.body.imported);
  assert.deepEqual(workerImport.body.duplicates, nodeImport.body.duplicates);
  assert.deepEqual(stablePortfolio(workerImport.body.portfolio), stablePortfolio(nodeImport.body.portfolio));

  const [nodeRetry, workerRetry] = await callBoth("/api/mpesa/import", { csv, consent: true });
  assert.equal(nodeRetry.status, 200);
  assert.equal(workerRetry.status, nodeRetry.status);
  assert.deepEqual({ imported: workerRetry.body.imported, duplicates: workerRetry.body.duplicates }, {
    imported: nodeRetry.body.imported, duplicates: nodeRetry.body.duplicates
  });
  assert.deepEqual(stablePortfolio(workerRetry.body.portfolio), stablePortfolio(nodeRetry.body.portfolio));
  assert.deepEqual({ imported: nodeRetry.body.imported, duplicates: nodeRetry.body.duplicates }, { imported: 0, duplicates: 2 });

  const conflictingCsv = csv.replace("Transfer in,50.00", "Transfer in,51.00");
  const beforeConflict = stablePortfolio(nodeImport.body.portfolio);
  const [nodeConflict, workerConflict] = await callBoth("/api/mpesa/import", { csv: conflictingCsv, consent: true });
  assert.equal(nodeConflict.status, 409);
  assert.deepEqual(workerConflict, nodeConflict);
  assert.deepEqual(stablePortfolio(await nodePortfolio()), beforeConflict);
  assert.deepEqual(stablePortfolio(await workerPortfolio()), beforeConflict);

  const [nodeNoConfirm, workerNoConfirm] = await callBoth("/api/mpesa/reconcile", {
    confirm: false, decisions: [{ id: "txn-cash", action: "cash" }]
  });
  assert.equal(nodeNoConfirm.status, 400);
  assert.deepEqual(workerNoConfirm, nodeNoConfirm);

  const [nodeMissing, workerMissing] = await callBoth("/api/mpesa/reconcile", {
    confirm: true, decisions: [{ id: "missing-transaction", action: "cash" }]
  });
  assert.equal(nodeMissing.status, 404);
  assert.deepEqual(workerMissing, nodeMissing);
  assert.deepEqual(stablePortfolio(JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"))), beforeConflict);
  assert.deepEqual(stablePortfolio(JSON.parse(sql.prepare("SELECT value FROM user_dashboard_data WHERE user_id='legacy-owner' AND key='portfolio'").get().value)), beforeConflict);

  const nodeBeforeLateMappingFailure = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const workerBeforeLateMappingFailure = JSON.parse(sql.prepare(
    "SELECT value FROM user_dashboard_data WHERE user_id='legacy-owner' AND key='portfolio'"
  ).get().value);
  const [nodeLateMappingFailure, workerLateMappingFailure] = await callBoth("/api/mpesa/reconcile", {
    confirm: true,
    decisions: [
      { id: "txn-cash", action: "cash" },
      { id: "txn-buy", action: "trade", ticker: "UNKNOWN", side: "buy", qty: 1, price: 100 }
    ]
  });
  assert.deepEqual(nodeLateMappingFailure, {
    status: 400, body: { error: "Choose a ticker from this account's market reference data." }
  });
  assert.deepEqual(workerLateMappingFailure, nodeLateMappingFailure);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8")), nodeBeforeLateMappingFailure,
    "later invalid trade mapping must not persist the earlier cash decision in Node");
  assert.deepEqual(JSON.parse(sql.prepare(
    "SELECT value FROM user_dashboard_data WHERE user_id='legacy-owner' AND key='portfolio'"
  ).get().value), workerBeforeLateMappingFailure,
  "later invalid trade mapping must not persist the earlier cash decision in Worker");

  const decisions = [
    { id: "txn-cash", action: "cash" },
    { id: "txn-buy", action: "trade", ticker: "PORT", side: "buy", qty: 1, price: 100 }
  ];
  const [nodeMapped, workerMapped] = await callBoth("/api/mpesa/reconcile", { confirm: true, decisions });
  assert.equal(nodeMapped.status, 200);
  assert.equal(workerMapped.status, 200);
  assert.deepEqual({ reconciled: workerMapped.body.reconciled, portfolio: stablePortfolio(workerMapped.body.portfolio) }, {
    reconciled: nodeMapped.body.reconciled, portfolio: stablePortfolio(nodeMapped.body.portfolio)
  });

  const [nodeDeleteConflict, workerDeleteConflict] = await callBoth("/api/mpesa/delete", { confirm: true });
  assert.equal(nodeDeleteConflict.status, 409);
  assert.deepEqual(workerDeleteConflict, nodeDeleteConflict);
  assert.deepEqual(stablePortfolio(JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"))), stablePortfolio(nodeMapped.body.portfolio));
  assert.deepEqual(stablePortfolio(JSON.parse(sql.prepare("SELECT value FROM user_dashboard_data WHERE user_id='legacy-owner' AND key='portfolio'").get().value)), stablePortfolio(workerMapped.body.portfolio));

  const nodeOriginError = await nodeRequest(port, "/api/mpesa/preview", { csv }, nodeCookie, "https://evil.example");
  const workerOriginError = await workerRequest("/api/mpesa/preview", { csv }, "https://evil.example");
  assert.equal(nodeOriginError.status, 403);
  assert.equal(workerOriginError.status, 403);
  assert.notDeepEqual(nodeOriginError.body, workerOriginError.body, "documented origin-error wording is runtime-specific");

  // Isolate F-15 from the earlier fixture: a deleted receipt's journal classification survives
  // and is attached to a later import that reuses the same provider transaction ID.
  const clean = { account: { name: "F-15 fixture", currency: "KES", cash: 100 }, trades: [], performanceLedger: [] };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(clean));
  sql.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = 'legacy-owner' AND key = 'portfolio'").run(JSON.stringify(clean));
  const appendBoth = async entry => {
    const [nodeResult, workerResult] = await callBoth("/api/v1/ledger/entries", entry);
    assert.deepEqual(workerResult, nodeResult);
    return nodeResult;
  };
  const classifyBoth = async (entry, nodeGenerationId, workerGenerationId) => {
    const [nodeResult, workerResult] = await Promise.all([
      nodeRequest(port, "/api/v1/ledger/entries", { ...entry, receiptGenerationId: nodeGenerationId }, nodeCookie),
      workerRequest("/api/v1/ledger/entries", { ...entry, receiptGenerationId: workerGenerationId })
    ]);
    assert.equal(workerResult.status, nodeResult.status);
    if (nodeResult.status >= 400) {
      assert.deepEqual(workerResult.body, nodeResult.body);
      return nodeResult;
    }
    assert.equal(workerResult.body.created, nodeResult.body.created);
    assert.deepEqual({ ...workerResult.body.entry, receiptGenerationId: undefined }, {
      ...nodeResult.body.entry, receiptGenerationId: undefined
    });
    return nodeResult;
  };
  const openingEntry = { id: "f15-opening", type: "opening", date: "2026-10-10", cashMinor: 10000, holdings: {} };
  assert.equal((await appendBoth(openingEntry)).status, 201);
  const receipt = date => [
    "transaction_id,date,description,amount,currency",
    `reuse-id,${date},Transfer in,40.00,KES`
  ].join("\n");
  const importReceipt = async date => {
    const [nodeResult, workerResult] = await callBoth("/api/mpesa/import", { csv: receipt(date), consent: true });
    assert.equal(nodeResult.status, 200);
    assert.equal(workerResult.status, nodeResult.status);
    assert.deepEqual({ imported: workerResult.body.imported, duplicates: workerResult.body.duplicates }, {
      imported: nodeResult.body.imported, duplicates: nodeResult.body.duplicates
    });
    assert.deepEqual(stablePortfolio(workerResult.body.portfolio), stablePortfolio(nodeResult.body.portfolio));
    const [nodeReconcile, workerReconcile] = await callBoth("/api/mpesa/reconcile", {
      confirm: true, decisions: [{ id: "reuse-id", action: "cash" }]
    });
    assert.equal(nodeReconcile.status, 200);
    assert.equal(workerReconcile.status, nodeReconcile.status);
    assert.deepEqual({ reconciled: workerReconcile.body.reconciled, portfolio: stablePortfolio(workerReconcile.body.portfolio) }, {
      reconciled: nodeReconcile.body.reconciled, portfolio: stablePortfolio(nodeReconcile.body.portfolio)
    });
    const nodeGenerationId = nodeReconcile.body.portfolio.mpesaImports.find(item => item.id === "reuse-id").importGenerationId;
    const workerGenerationId = workerReconcile.body.portfolio.mpesaImports.find(item => item.id === "reuse-id").importGenerationId;
    assert.match(nodeGenerationId, /^[0-9a-f-]{36}$/i);
    assert.match(workerGenerationId, /^[0-9a-f-]{36}$/i);
    return { nodeGenerationId, workerGenerationId };
  };
  const oldGeneration = await importReceipt("2026-10-12");
  assert.equal((await classifyBoth({
    id: "f15-old-label", type: "classification", date: "2026-10-12", receiptId: "reuse-id", category: "dividend"
  }, oldGeneration.nodeGenerationId, oldGeneration.workerGenerationId)).status, 201);
  const [nodeOldReport, workerOldReport] = await Promise.all([
    nodeGet("/api/v1/ledger/performance?from=2026-10-10&to=2026-10-20"),
    workerGet("/api/v1/ledger/performance?from=2026-10-10&to=2026-10-20")
  ]);
  assert.deepEqual(workerOldReport, nodeOldReport);
  assert.equal(nodeOldReport.body.dividendsMinor, 4000);
  const [nodeDelete, workerDelete] = await callBoth("/api/mpesa/delete", { confirm: true });
  assert.equal(workerDelete.status, nodeDelete.status);
  assert.deepEqual({ deleted: workerDelete.body.deleted, reversedCashMinor: workerDelete.body.reversedCashMinor,
    removedTrades: workerDelete.body.removedTrades, portfolio: stablePortfolio(workerDelete.body.portfolio) }, {
    deleted: nodeDelete.body.deleted, reversedCashMinor: nodeDelete.body.reversedCashMinor,
    removedTrades: nodeDelete.body.removedTrades, portfolio: stablePortfolio(nodeDelete.body.portfolio)
  });
  assert.equal(nodeDelete.status, 200);
  const newGeneration = await importReceipt("2026-10-15");
  assert.notEqual(newGeneration.nodeGenerationId, oldGeneration.nodeGenerationId);
  assert.notEqual(newGeneration.workerGenerationId, oldGeneration.workerGenerationId);
  const staleClientClassification = await classifyBoth({
    id: "f15-stale-label", type: "classification", date: "2026-10-15", receiptId: "reuse-id", category: "deposit"
  }, oldGeneration.nodeGenerationId, oldGeneration.workerGenerationId);
  assert.equal(staleClientClassification.status, 409, "an old client generation cannot be rebound to the reimport");
  const generationlessClassification = await callBoth("/api/v1/ledger/entries", {
    id: "f15-generationless-label", type: "classification", date: "2026-10-15", receiptId: "reuse-id", category: "deposit"
  });
  assert.equal(generationlessClassification[0].status, 409, "clients that omit generation IDs fail closed after upgrade");
  assert.deepEqual(generationlessClassification[1], generationlessClassification[0]);
  const ledgerBeforeMalformedGeneration = await nodeGet("/api/v1/ledger/entries");
  const workerLedgerBeforeMalformedGeneration = await workerGet("/api/v1/ledger/entries");
  for (const [label, invalidGeneration] of [["numeric", 7], ["overlong", "x".repeat(81)]]) {
    const malformed = await callBoth("/api/v1/ledger/entries", {
      id: "f15-malformed-" + label, type: "classification", date: "2026-10-15", receiptId: "reuse-id",
      receiptGenerationId: invalidGeneration, category: "deposit"
    });
    assert.equal(malformed[0].status, 400);
    assert.deepEqual(malformed[1], malformed[0]);
    assert.deepEqual(malformed[0].body, { error: "Invalid receipt generation." });
  }
  const ledgerAfterMalformedGeneration = await nodeGet("/api/v1/ledger/entries");
  const workerLedgerAfterMalformedGeneration = await workerGet("/api/v1/ledger/entries");
  assert.deepEqual(ledgerAfterMalformedGeneration, ledgerBeforeMalformedGeneration,
    "invalid generation payloads must not mutate the Node journal");
  assert.deepEqual(workerLedgerAfterMalformedGeneration, workerLedgerBeforeMalformedGeneration,
    "invalid generation payloads must not mutate the Worker journal");
  const [nodeStaleReport, workerStaleReport] = await Promise.all([
    nodeGet("/api/v1/ledger/performance?from=2026-10-10&to=2026-10-20"),
    workerGet("/api/v1/ledger/performance?from=2026-10-10&to=2026-10-20")
  ]);
  assert.deepEqual(workerStaleReport, nodeStaleReport);
  assert.equal(nodeStaleReport.status, 200);
  assert.equal(nodeStaleReport.body.status, "receipt_classification_required", "a reimport requires a current-generation category");
  assert.equal((await classifyBoth({
    id: "f15-new-label", type: "classification", date: "2026-10-15", receiptId: "reuse-id", category: "deposit"
  }, newGeneration.nodeGenerationId, newGeneration.workerGenerationId)).status, 201);
  const [nodeCorrectedReport, workerCorrectedReport] = await Promise.all([
    nodeGet("/api/v1/ledger/performance?from=2026-10-10&to=2026-10-20"),
    workerGet("/api/v1/ledger/performance?from=2026-10-10&to=2026-10-20")
  ]);
  assert.deepEqual(workerCorrectedReport, nodeCorrectedReport);
  assert.equal(nodeCorrectedReport.body.status, "ok");
  assert.equal(nodeCorrectedReport.body.dividendsMinor, 0);
  assert.equal(nodeCorrectedReport.body.netExternalFlowMinor, 4000);
  assert.equal(nodeCorrectedReport.body.gainMinor, 0);

  const legacy = {
    account: { name: "Legacy F-15 fixture", currency: "KES", cash: 140 },
    trades: [],
    mpesaImports: [{ id: "legacy-reuse", date: "2026-10-15", description: "Transfer in", amountMinor: 4000,
      currency: "KES", importedAt: "2026-10-16T00:00:00.000Z", reconciliation: { status: "cash", appliedMinor: 4000 } }],
    performanceLedger: [openingEntry, { id: "legacy-old-label", type: "classification", date: "2026-10-12",
      receiptId: "legacy-reuse", category: "dividend" }]
  };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(legacy));
  sql.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = 'legacy-owner' AND key = 'portfolio'").run(JSON.stringify(legacy));
  const [nodeMigrated, workerMigrated] = await Promise.all([nodePortfolio(), workerPortfolio()]);
  const nodeLegacyGeneration = nodeMigrated.mpesaImports[0].importGenerationId;
  const workerLegacyGeneration = workerMigrated.mpesaImports[0].importGenerationId;
  assert.match(nodeLegacyGeneration, /^[0-9a-f-]{36}$/i);
  assert.match(workerLegacyGeneration, /^[0-9a-f-]{36}$/i);
  assert.equal(nodeMigrated.performanceLedger[1].receiptGenerationId, undefined, "legacy journal records remain immutable");
  assert.equal(workerMigrated.performanceLedger[1].receiptGenerationId, undefined, "legacy journal records remain immutable");
  const [nodeLegacyReport, workerLegacyReport] = await Promise.all([
    nodeGet("/api/v1/ledger/performance?from=2026-10-10&to=2026-10-20"),
    workerGet("/api/v1/ledger/performance?from=2026-10-10&to=2026-10-20")
  ]);
  assert.deepEqual(workerLegacyReport, nodeLegacyReport);
  assert.equal(nodeLegacyReport.body.status, "receipt_classification_required", "ambiguous legacy labels require explicit confirmation");

  const atImportLimit = {
    account: { name: "M-Pesa limit parity", currency: "KES", cash: 0 }, trades: [],
    mpesaImports: Array.from({ length: 2000 }, (_, index) => ({
      id: `stored-${String(index).padStart(4, "0")}`, date: "2026-10-12",
      description: `Stored statement row ${index}`, amountMinor: 100, currency: "KES",
      importedAt: "2026-10-12T00:00:00.000Z",
      importGenerationId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      reconciliation: { status: "pending" }
    }))
  };
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(atImportLimit));
  sql.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = 'legacy-owner' AND key = 'portfolio'")
    .run(JSON.stringify(atImportLimit));
  const overLimitCsv = [
    "transaction_id,date,description,amount,currency",
    "new-at-limit,2026-10-12,New statement row,1.00,KES"
  ].join("\n");
  const [nodeAtImportLimit, workerAtImportLimit] = await callBoth("/api/mpesa/import", {
    csv: overLimitCsv, consent: true
  });
  assert.deepEqual(nodeAtImportLimit, {
    status: 413, body: { error: "This account has reached the 2,000 imported-transaction limit." }
  });
  assert.deepEqual(workerAtImportLimit, nodeAtImportLimit);
  const nodeImportState = JSON.parse(readFileSync(join(directory, "portfolio.json"), "utf8"));
  const workerImportState = JSON.parse(sql.prepare(
    "SELECT value FROM user_dashboard_data WHERE user_id='legacy-owner' AND key='portfolio'"
  ).get().value);
  assert.deepEqual(workerImportState, atImportLimit);
  assert.deepEqual(nodeImportState, atImportLimit);
});
