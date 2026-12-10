/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/mpesa-import.test.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const mpesa = require("../scripts/mpesa-import.js");
const { createServer } = require("../server.js");

const csv = [
  "transaction_id,date,description,amount,currency",
  "txn-cash,2026-10-12,Transfer in,50.00,KES",
  "txn-buy,2026-10-12,Share order,-100.00,KES"
].join("\n");

test("CSV parser validates the documented schema, values and duplicate IDs", () => {
  const rows = mpesa.parseCsv('\uFEFFcurrency,description,transaction_id,amount,date\r\nKES,"Transfer, ""in""",cash.1,100.25,2026-10-12\r\n');
  assert.deepEqual(rows, [{
    id: "cash.1", date: "2026-10-12", description: 'Transfer, "in"', amountMinor: 10025, currency: "KES"
  }]);
  for (const invalid of [
    "date,description,amount,currency\n2026-10-12,test,1,KES",
    "transaction_id,date,description,amount,currency\nx,2026-02-30,test,1,KES",
    "transaction_id,date,description,amount,currency\nx,2026-10-12,test,1e3,KES",
    "transaction_id,date,description,amount,currency\nx,2026-10-12,test,0,KES",
    "transaction_id,date,description,amount,currency\nx,2026-10-12,test,1,USD",
    'transaction_id,date,description,amount,currency\nx,2026-10-12,"broken,1,KES',
    "transaction_id,date,description,amount,currency\nx,2026-10-12,test,1,KES\nx,2026-10-12,test,1,KES"
  ]) { assert.throws(() => mpesa.parseCsv(invalid), { status: 400 }); }
});

test("reconciliation is explicit and deleting imports reverses their ledger effects", () => {
  const portfolio = { account: { cash: 0 }, trades: [] };
  mpesa.importTransactions(portfolio, mpesa.parseCsv(csv), "2026-10-13T00:00:00.000Z");
  const firstCashGeneration = portfolio.mpesaImports.find(item => item.id === "txn-cash").importGenerationId;
  const firstTradeGeneration = portfolio.mpesaImports.find(item => item.id === "txn-buy").importGenerationId;
  assert.match(firstCashGeneration, /^[0-9a-f-]{36}$/i);
  assert.match(firstTradeGeneration, /^[0-9a-f-]{36}$/i);
  assert.notEqual(firstCashGeneration, firstTradeGeneration);
  assert.equal(portfolio.account.cash, 0);
  assert.equal(portfolio.trades.length, 0);
  assert.deepEqual(portfolio.mpesaImports.map((item) => item.reconciliation.status), ["pending", "pending"]);
  mpesa.reconcile(portfolio, [
    { id: "txn-cash", action: "cash" },
    { id: "txn-buy", action: "trade", ticker: "PORT", side: "buy", qty: 1, price: 100 }
  ], { PORT: { name: "Port" } });
  assert.equal(portfolio.account.cash, 50);
  assert.deepEqual(portfolio.trades, [{
    id: "mpesa-txn-buy", date: "2026-10-12", ticker: "PORT", side: "buy", qty: 1, price: 100, total: 100
  }]);
  assert.throws(() => mpesa.reconcile(portfolio, [{ id: "txn-cash", action: "cash" }], {}), { status: 409 });
  assert.deepEqual(mpesa.importTransactions(portfolio, mpesa.parseCsv(csv), "2026-10-14T00:00:00.000Z"), { imported: 0, duplicates: 2 });
  assert.equal(portfolio.mpesaImports.find(item => item.id === "txn-cash").importGenerationId, firstCashGeneration,
    "an exact duplicate retry keeps the original import generation");
  assert.deepEqual(mpesa.deleteImports(portfolio), { deleted: 2, reversedCashMinor: 5000, removedTrades: 1 });
  assert.equal(portfolio.account.cash, 0);
  assert.deepEqual(portfolio.trades, []);
  assert.equal(portfolio.mpesaImports, undefined);
  mpesa.importTransactions(portfolio, mpesa.parseCsv(csv), "2026-10-15T00:00:00.000Z");
  assert.notEqual(portfolio.mpesaImports.find(item => item.id === "txn-cash").importGenerationId, firstCashGeneration,
    "a deletion followed by reimport creates a new generation");
});

test("trade reconciliation rejects sells above held shares and accepts cent-priced shares", () => {
  const sellOnly = { account: { cash: 0 }, trades: [] };
  mpesa.importTransactions(sellOnly, mpesa.parseCsv([
    "transaction_id,date,description,amount,currency",
    "txn-sell,2026-10-12,Share sale,50.00,KES"
  ].join("\n")), "2026-10-13T00:00:00.000Z");
  assert.throws(() => mpesa.reconcile(sellOnly, [
    { id: "txn-sell", action: "trade", ticker: "PORT", side: "sell", qty: 1, price: 50 }
  ], { PORT: {} }), /greater than the shares held/);

  const buy = { account: { cash: 0 }, trades: [] };
  mpesa.importTransactions(buy, mpesa.parseCsv([
    "transaction_id,date,description,amount,currency",
    "txn-buy,2026-10-12,Share order,-0.58,KES"
  ].join("\n")), "2026-10-13T00:00:00.000Z");
  mpesa.reconcile(buy, [
    { id: "txn-buy", action: "trade", ticker: "PORT", side: "buy", qty: 2, price: 0.29 }
  ], { PORT: {} });
  assert.equal(buy.trades[0].total, 0.58);
});

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => {
    const port = server.address().port;
    server.setAllowedHosts(["127.0.0.1:" + port, "localhost:" + port]);
    resolve(port);
  }));
}

function request(port, method, url, body, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: "127.0.0.1", port, method, path: url,
      headers: Object.assign({ "content-type": "application/json" }, headers || {})
    }, (res) => {
      let data = "";
      res.on("data", (chunk) => { data += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, body: data, headers: res.headers }));
    });
    req.on("error", reject);
    if (body) { req.write(body); }
    req.end();
  });
}

function mockWebAuthn() {
  let sequence = 0;
  return {
    generateRegistrationOptions: async () => ({ challenge: "registration-" + (++sequence) }),
    verifyRegistrationResponse: async ({ response }) => ({
      verified: true,
      registrationInfo: {
        credential: { id: response.id, publicKey: Buffer.from("test-key"), counter: 0, transports: [] },
        userVerified: true, credentialDeviceType: "singleDevice", credentialBackedUp: false
      }
    }),
    generateAuthenticationOptions: async () => ({ challenge: "authentication-" + (++sequence) }),
    verifyAuthenticationResponse: async ({ response }) => ({
      verified: true, authenticationInfo: { credentialID: response.id, newCounter: 1, userVerified: true }
    })
  };
}

test("Node import routes require consent, isolate tenants, reconcile and reverse mapped data", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "mpesa-node-"));
  const setupToken = "setup-token-for-mpesa-tests-123456789";
  const sent = [];
  const server = createServer({
    env: { AUTH_SETUP_TOKEN: setupToken }, dataDir: temp, webauthn: mockWebAuthn(),
    emailSender: async (message) => { sent.push(message); }
  });
  const port = await listen(server), origin = "http://127.0.0.1:" + port, originHeaders = { origin };
  async function registerOwner() {
    const options = JSON.parse((await request(port, "POST", "/auth/register/options", JSON.stringify({ setupToken }), originHeaders)).body);
    const response = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: options.attemptId, response: { id: "mpesa-owner-key", response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(response.status, 200);
    return response.headers["set-cookie"][0].split(";")[0];
  }
  async function registerUser() {
    assert.equal((await request(port, "POST", "/auth/signup", JSON.stringify({
      email: "mpesa@example.test", displayName: "M-Pesa test"
    }), originHeaders)).status, 200);
    const verifyToken = decodeURIComponent(sent.at(-1).text.match(/#verify=([^\s]+)/)[1]);
    const verified = JSON.parse((await request(port, "POST", "/auth/signup/verify", JSON.stringify({ token: verifyToken }), originHeaders)).body);
    const options = JSON.parse((await request(port, "POST", "/auth/register/options", JSON.stringify({
      enrollmentToken: verified.enrollmentToken
    }), originHeaders)).body);
    const response = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: options.attemptId, response: { id: "mpesa-user-key", response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(response.status, 200);
    return response.headers["set-cookie"][0].split(";")[0];
  }
  try {
    const ownerCookie = await registerOwner();
    const userCookie = await registerUser();
    const badOrigin = await request(port, "POST", "/api/mpesa/preview", JSON.stringify({ csv }), {
      cookie: userCookie, origin: "https://evil.example"
    });
    assert.equal(badOrigin.status, 403);
    const preview = await request(port, "POST", "/api/mpesa/preview", JSON.stringify({ csv }), Object.assign({ cookie: userCookie }, originHeaders));
    assert.equal(preview.status, 200);
    assert.equal(JSON.parse(preview.body).transactions.length, 2);
    assert.equal(JSON.parse((await request(port, "GET", "/data/portfolio.json", undefined, { cookie: userCookie })).body).mpesaImports, undefined);

    const noConsent = await request(port, "POST", "/api/mpesa/import", JSON.stringify({ csv }), Object.assign({ cookie: userCookie }, originHeaders));
    assert.equal(noConsent.status, 400);
    const imported = await request(port, "POST", "/api/mpesa/import", JSON.stringify({ csv, consent: true }), Object.assign({ cookie: userCookie }, originHeaders));
    assert.equal(imported.status, 200);
    assert.equal(JSON.parse(imported.body).imported, 2);
    const mode = fs.statSync(path.join(temp, "users", JSON.parse(fs.readFileSync(path.join(temp, "auth.json"), "utf8")).credentials.find((item) => item.id === "mpesa-user-key").userId, "portfolio.json")).mode & 0o777;
    if (process.platform !== "win32") { assert.equal(mode, 0o600); }
    const repeated = JSON.parse((await request(port, "POST", "/api/mpesa/import", JSON.stringify({ csv, consent: true }), Object.assign({ cookie: userCookie }, originHeaders))).body);
    assert.deepEqual({ imported: repeated.imported, duplicates: repeated.duplicates }, { imported: 0, duplicates: 2 });
    const denied = await request(port, "POST", "/api/mpesa/reconcile", JSON.stringify({
      confirm: false, decisions: [{ id: "txn-cash", action: "cash" }]
    }), Object.assign({ cookie: userCookie }, originHeaders));
    assert.equal(denied.status, 400);
    const mapped = await request(port, "POST", "/api/mpesa/reconcile", JSON.stringify({
      confirm: true,
      decisions: [
        { id: "txn-cash", action: "cash" },
        { id: "txn-buy", action: "trade", ticker: "PORT", side: "buy", qty: 1, price: 100 }
      ]
    }), Object.assign({ cookie: userCookie }, originHeaders));
    assert.equal(mapped.status, 200);
    assert.equal(JSON.parse(mapped.body).portfolio.account.cash, 50);
    assert.equal(JSON.parse(mapped.body).portfolio.trades.length, 1);
    const ownerPortfolio = JSON.parse((await request(port, "GET", "/data/portfolio.json", undefined, { cookie: ownerCookie })).body);
    assert.equal(ownerPortfolio.trades.length, 8);
    assert.equal(ownerPortfolio.mpesaImports, undefined);
    const deleted = await request(port, "POST", "/api/mpesa/delete", JSON.stringify({ confirm: true }), Object.assign({ cookie: userCookie }, originHeaders));
    assert.equal(JSON.parse(deleted.body).portfolio.account.cash, 0);
    assert.equal(JSON.parse(deleted.body).portfolio.trades.length, 0);
    assert.equal(JSON.parse(deleted.body).portfolio.mpesaImports, undefined);
  } finally {
    server.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("Worker import routes use tenant-bound D1 portfolios", async () => {
  class TestD1 {
    constructor() { this.sessions = new Map(); this.data = new Map(); }
    prepare(sql) {
      const statement = {
        sql: sql.replace(/\s+/g, " ").trim(), values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (this.sql.startsWith("SELECT user_id, credential_id, expires_at FROM sessions")) {
            return this.db.sessions.get(this.values[0]) || null;
          }
          if (this.sql.startsWith("SELECT value FROM user_dashboard_data")) {
            return this.db.data.get(this.values[0] + ":" + this.values[1]) || null;
          }
          throw new Error("Unexpected D1 first query: " + this.sql);
        },
        async all() {
          if (this.sql.startsWith("SELECT key FROM user_dashboard_data")) {
            return { results: [...this.db.data.keys()].filter((key) => key.startsWith(this.values[0] + ":"))
              .map((key) => ({ key: key.slice(this.values[0].length + 1) })) };
          }
          throw new Error("Unexpected D1 all query: " + this.sql);
        },
        async run() {
          if (this.sql.startsWith("UPDATE user_dashboard_data SET value = ?")) {
            const [value, userId, key, previous] = this.values, dataKey = userId + ":" + key;
            const current = this.db.data.get(dataKey);
            const changes = current && current.value === previous ? 1 : 0;
            if (changes) { this.db.data.set(dataKey, { value }); }
            return { success: true, meta: { changes } };
          }
          throw new Error("Unexpected D1 write: " + this.sql);
        }
      };
      statement.db = this;
      return statement;
    }
  }
  const { default: worker } = await import("../worker.mjs");
  const DB = new TestD1();
  const users = [
    { id: "user-one", token: "session-one", cash: 0 },
    { id: "user-two", token: "session-two", cash: 900 }
  ];
  for (const user of users) {
    DB.sessions.set(crypto.createHash("sha256").update(user.token).digest("hex"), {
      user_id: user.id, credential_id: user.id + "-key", expires_at: Date.now() + 60000
    });
    DB.data.set(user.id + ":portfolio", {
      value: JSON.stringify({ account: { cash: user.cash }, trades: [], mpesaImports: [] })
    });
    DB.data.set(user.id + ":prices", { value: JSON.stringify({ stocks: { PORT: { name: "Port" } } }) });
  }
  const env = { DB, ASSETS: { fetch: async () => { throw new Error("No seed asset expected."); } } };
  const headers = { cookie: "__Host-admin_session=session-one", origin: "https://portfolio.example" };
  const privateDocuments = await worker.fetch(new Request("https://portfolio.example/api/v1/private/documents", {
    method: "POST",
    headers,
    body: JSON.stringify({ consent: true, sourceType: "broker_statement", encryptedBytes: Buffer.from("sealed").toString("base64") })
  }), env);
  assert.equal(privateDocuments.status, 503);
  assert.match((await privateDocuments.json()).error, /storage is not configured/);
  const ephemeralDocuments = await worker.fetch(new Request("https://portfolio.example/api/v1/private/documents", {
    method: "POST",
    headers,
    body: JSON.stringify({ consent: true, sourceType: "broker_statement", encryptedBytes: Buffer.from("sealed").toString("base64") })
  }), { ...env, DOCUMENT_STORAGE_BACKEND: "memory" });
  assert.equal(ephemeralDocuments.status, 503);
  const call = (endpoint, payload, userHeaders) => worker.fetch(new Request("https://portfolio.example/api/mpesa/" + endpoint, {
    method: "POST", headers: userHeaders || headers, body: JSON.stringify(payload)
  }), env);
  const preview = await call("preview", { csv });
  assert.equal(preview.status, 200);
  const noConsent = await call("import", { csv });
  assert.equal(noConsent.status, 400);
  const imported = await call("import", { csv, consent: true });
  assert.equal((await imported.json()).imported, 2);
  const mapped = await call("reconcile", {
    confirm: true,
    decisions: [
      { id: "txn-cash", action: "cash" },
      { id: "txn-buy", action: "trade", ticker: "PORT", side: "buy", qty: 1, price: 100 }
    ]
  });
  assert.equal(mapped.status, 200);
  const userOne = JSON.parse(DB.data.get("user-one:portfolio").value);
  const userTwo = JSON.parse(DB.data.get("user-two:portfolio").value);
  assert.equal(userOne.account.cash, 50);
  assert.equal(userOne.trades.length, 1);
  assert.equal(userTwo.account.cash, 900);
  assert.deepEqual(userTwo.mpesaImports, []);
  const denied = await call("preview", { csv }, { ...headers, origin: "https://evil.example" });
  assert.equal(denied.status, 403);
  const deleted = await call("delete", { confirm: true });
  assert.equal((await deleted.json()).portfolio.account.cash, 0);
  assert.equal(JSON.parse(DB.data.get("user-one:portfolio").value).trades.length, 0);
});
