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
  };
  await importReceipt("2026-10-12");
  assert.equal((await appendBoth({
    id: "f15-old-label", type: "classification", date: "2026-10-12", receiptId: "reuse-id", category: "dividend"
  })).status, 201);
  const [nodeDelete, workerDelete] = await callBoth("/api/mpesa/delete", { confirm: true });
  assert.deepEqual(workerDelete, nodeDelete);
  assert.equal(nodeDelete.status, 200);
  await importReceipt("2026-10-15");
  const [nodeStaleReport, workerStaleReport] = await Promise.all([
    nodeGet("/api/v1/ledger/performance?from=2026-10-10&to=2026-10-20"),
    workerGet("/api/v1/ledger/performance?from=2026-10-10&to=2026-10-20")
  ]);
  assert.deepEqual(workerStaleReport, nodeStaleReport);
  assert.equal(nodeStaleReport.status, 200);
  assert.equal(nodeStaleReport.body.dividendsMinor, 4000, "stale dividend classification follows the reused ID to its new date");
  assert.equal(nodeStaleReport.body.netExternalFlowMinor, 0, "the reimported deposit is not counted as an external flow");
  const newClassification = await appendBoth({
    id: "f15-new-label", type: "classification", date: "2026-10-15", receiptId: "reuse-id", category: "deposit"
  });
  assert.equal(newClassification.status, 409, "the stale classification blocks a corrected deposit classification");
  assert.deepEqual(newClassification.body, { error: "Receipt already classified." });
});
