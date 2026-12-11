/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/tenant-data-parity-dispatch.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import serverModule from "../server.js";
import worker from "../worker.mjs";

const { createServer } = serverModule;
const ownerToken = "tenant-data-parity-session";
const ownerId = "legacy-owner";

function d1(sqlite) {
  return {
    prepare(sql) {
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
    generateRegistrationOptions: async () => ({ challenge: "tenant-data-parity-challenge" }),
    verifyRegistrationResponse: async ({ response }) => ({
      verified: true,
      registrationInfo: {
        credential: { id: response.id, publicKey: Buffer.from("synthetic-key"), counter: 0, transports: [] },
        userVerified: true, credentialDeviceType: "singleDevice", credentialBackedUp: false
      }
    })
  };
}

async function nodeResult(origin, path, method, cookie) {
  const response = await fetch(origin + path, {
    method,
    redirect: "manual",
    ...(cookie ? { headers: { cookie } } : {})
  });
  return {
    status: response.status,
    body: await response.text(),
    contentType: response.headers.get("content-type"),
    cacheControl: response.headers.get("cache-control"),
    location: response.headers.get("location")
  };
}

async function workerResult(path, method, token, env) {
  const response = await worker.fetch(new Request("https://portfolio.example" + path, {
    method,
    ...(token ? { headers: { cookie: "__Host-admin_session=" + token } } : {})
  }), env);
  return {
    status: response.status,
    body: await response.text(),
    contentType: response.headers.get("content-type"),
    cacheControl: response.headers.get("cache-control"),
    location: response.headers.get("location")
  };
}

test("Node and Worker private tenant JSON methods preserve body, cache and anonymous admission", async t => {
  const directory = mkdtempSync(join(tmpdir(), "tenant-data-parity-"));
  const server = createServer({
    env: { AUTH_SETUP_TOKEN: "tenant-data-parity-setup-token-123456" },
    dataDir: directory,
    webauthn: mockWebAuthn()
  });
  const port = await listen(server);
  const origin = "http://127.0.0.1:" + port;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });

  const setupOptions = await fetch(origin + "/auth/register/options", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ setupToken: "tenant-data-parity-setup-token-123456" })
  }).then(response => response.json());
  const registered = await fetch(origin + "/auth/register/verify", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ attemptId: setupOptions.attemptId, response: { id: "tenant-data-parity-key" } })
  });
  assert.equal(registered.status, 200);
  const nodeCookie = registered.headers.get("set-cookie").split(";")[0];

  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user", "0003_order_monitor", "0004_investor_documents", "0005_research_alerts", "0006_private_documents"]) {
    sqlite.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  }
  sqlite.prepare("INSERT INTO credentials VALUES (?, 'fixture', 0, '[]', 'Tenant fixture', '2026-12-10', 'singleDevice', 0, ?)")
    .run("tenant-data-parity-key", ownerId);
  sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)")
    .run(createHash("sha256").update(ownerToken).digest("hex"), "tenant-data-parity-key", Date.now() + 60_000, ownerId);
  const env = {
    DB: d1(sqlite),
    ASSETS: { async fetch() { return Response.json(JSON.parse(readFileSync(new URL("../public/data/prices.json", import.meta.url), "utf8"))); } }
  };
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM user_dashboard_data").get().count, 0,
    "the fresh Worker account starts without tenant data");
  for (const path of ["/api/not-a-route", "/api/v1/ledger/not-a-route"]) {
    const [nodeUnknown, workerUnknown] = await Promise.all([
      nodeResult(origin, path, "GET", nodeCookie),
      workerResult(path, "GET", ownerToken, env)
    ]);
    assert.deepEqual(workerUnknown, nodeUnknown, path + " authenticated unknown route");
    assert.equal(nodeUnknown.status, 404, path);
    assert.deepEqual(JSON.parse(nodeUnknown.body), {
      error: path.startsWith("/api/v1/ledger/") ? "Unknown ledger endpoint." : "Unknown endpoint."
    }, path);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM user_dashboard_data").get().count, 0,
      path + " must not initialize or write tenant data before returning 404");
  }
  const crossOriginRefresh = await worker.fetch(new Request("https://portfolio.example/api/refresh", {
    method: "POST",
    headers: { cookie: "__Host-admin_session=" + ownerToken, origin: "https://attacker.example" }
  }), env);
  assert.equal(crossOriginRefresh.status, 403);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM user_dashboard_data").get().count, 0,
    "a rejected cross-origin refresh must not initialize or write tenant data");
  const paths = ["/data/portfolio.json", "/data/prices.json"];

  for (const path of paths) {
    const [nodeHead, workerHead] = await Promise.all([
      nodeResult(origin, path, "HEAD", nodeCookie),
      workerResult(path, "HEAD", ownerToken, env)
    ]);
    assert.deepEqual(workerHead, nodeHead, path + " authenticated HEAD");
    assert.equal(nodeHead.status, 200, path);
    assert.equal(nodeHead.body, "", path + " HEAD must not expose account data");
    assert.equal(nodeHead.contentType, "application/json; charset=utf-8", path);
    assert.equal(nodeHead.cacheControl, "no-store", path);

    const [nodePost, workerPost] = await Promise.all([
      nodeResult(origin, path, "POST", nodeCookie),
      workerResult(path, "POST", ownerToken, env)
    ]);
    assert.deepEqual(workerPost, nodePost, path + " authenticated unsupported method");
    assert.equal(nodePost.status, 405, path);
    assert.deepEqual(JSON.parse(nodePost.body), { error: "Method not allowed." });

    const [nodeAnonymous, workerAnonymous] = await Promise.all([
      nodeResult(origin, path, "HEAD", null),
      workerResult(path, "HEAD", null, env)
    ]);
    assert.deepEqual(workerAnonymous, nodeAnonymous, path + " anonymous HEAD");
    assert.equal(nodeAnonymous.status, 303, path);
    assert.equal(nodeAnonymous.location, "/login", path);
    assert.equal(nodeAnonymous.body, "", path);
  }

  const accountPrices = {
    stocks: { SCOM: { name: "Synthetic issuer" } },
    watch: {},
    snapshots: [{
      date: "2026-10-12", asOf: "2026-10-12T10:00:00.000Z", cachedAt: "2026-10-12T10:01:00.000Z",
      source: "RapidAPI Nairobi Securities Exchange", quotes: { SCOM: { price: 37 } }
    }]
  };
  const archivedPrices = {
    date: "2026-10-12", asOf: "2026-10-12T11:00:00.000Z", cachedAt: "2026-10-12T11:01:00.000Z",
    source: "RapidAPI Nairobi Securities Exchange", quotes: { SCOM: { price: 37.5 } }
  };
  const portfolio = { account: { name: "Synthetic tenant", currency: "KES", cash: 0 }, trades: [] };
  writeFileSync(join(directory, "prices.json"), JSON.stringify(accountPrices));
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(portfolio));
  sqlite.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'prices'")
    .run(JSON.stringify(accountPrices), ownerId);
  sqlite.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'portfolio'")
    .run(JSON.stringify(portfolio), ownerId);
  sqlite.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?)")
    .run("nse-day/2026-10-12", JSON.stringify(archivedPrices));

  const nodePriceFileBefore = readFileSync(join(directory, "prices.json"), "utf8");
  const nodePortfolioFileBefore = readFileSync(join(directory, "portfolio.json"), "utf8");
  const workerPriceRowBefore = sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get(ownerId).value;
  const workerPortfolioRowBefore = sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get(ownerId).value;
  const archiveRowBefore = sqlite.prepare("SELECT value FROM app_meta WHERE key = 'nse-day/2026-10-12'").get().value;
  const [nodePrices, workerPrices] = await Promise.all([
    nodeResult(origin, "/data/prices.json", "GET", nodeCookie),
    workerResult("/data/prices.json", "GET", ownerToken, env)
  ]);
  assert.equal(nodePrices.status, 200);
  assert.equal(workerPrices.status, 200);
  assert.deepEqual(JSON.parse(nodePrices.body), accountPrices, "Node serves the account's raw saved quote snapshot");
  assert.deepEqual(JSON.parse(workerPrices.body), {
    ...accountPrices,
    snapshots: [archivedPrices]
  }, "Worker overlays the newer shared archive observation for the same market session");
  assert.notDeepEqual(JSON.parse(nodePrices.body), JSON.parse(workerPrices.body), "the known GET payload difference is explicit");
  assert.equal(readFileSync(join(directory, "prices.json"), "utf8"), nodePriceFileBefore, "Node GET does not rewrite saved tenant prices");
  assert.equal(readFileSync(join(directory, "portfolio.json"), "utf8"), nodePortfolioFileBefore, "Node GET does not rewrite the portfolio");
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'prices'").get(ownerId).value,
    workerPriceRowBefore, "Worker GET does not write the merged archive into tenant prices");
  assert.equal(sqlite.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = 'portfolio'").get(ownerId).value,
    workerPortfolioRowBefore, "Worker GET leaves the tenant portfolio unchanged");
  assert.equal(sqlite.prepare("SELECT value FROM app_meta WHERE key = 'nse-day/2026-10-12'").get().value,
    archiveRowBefore, "Worker GET does not mutate the shared archive");
});

test("Node and Worker account reads keep two authenticated tenants isolated", async t => {
  const directory = mkdtempSync(join(tmpdir(), "tenant-portfolio-isolation-"));
  const sentEmails = [];
  const server = createServer({
    env: {},
    dataDir: directory,
    emailSender: async message => { sentEmails.push(message); },
    webauthn: mockWebAuthn()
  });
  const port = await listen(server);
  const origin = "http://127.0.0.1:" + port;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });

  async function createNodeAccount(email, credentialId) {
    const signup = await fetch(origin + "/auth/signup", {
      method: "POST", headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ email, displayName: email.split("@")[0] })
    });
    assert.equal(signup.status, 200);
    const rawToken = decodeURIComponent(sentEmails.at(-1).text.match(/#verify=([^\s]+)/)[1]);
    const verified = await fetch(origin + "/auth/signup/verify", {
      method: "POST", headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ token: rawToken })
    }).then(response => response.json());
    const options = await fetch(origin + "/auth/register/options", {
      method: "POST", headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ enrollmentToken: verified.enrollmentToken })
    }).then(response => response.json());
    const registered = await fetch(origin + "/auth/register/verify", {
      method: "POST", headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ attemptId: options.attemptId, response: { id: credentialId } })
    });
    assert.equal(registered.status, 200);
    return registered.headers.get("set-cookie").split(";")[0];
  }
  const ownerCookie = await createNodeAccount("portfolio-owner@example.test", "isolation-owner-key");
  const memberCookie = await createNodeAccount("portfolio-member@example.test", "isolation-member-key");
  const nodeUsers = JSON.parse(readFileSync(join(directory, "auth.json"), "utf8")).users;
  const nodeOwnerId = nodeUsers.find(user => user.email === "portfolio-owner@example.test").id;
  const memberId = nodeUsers.find(user => user.email === "portfolio-member@example.test").id;

  const ownerPortfolio = {
    account: { name: "Owner private account", currency: "KES", cash: 12345 },
    trades: [{ id: "owner-trade", ticker: "SCOM", reference: "owner-only-reference" }]
  };
  const memberPortfolio = {
    account: { name: "Member private account", currency: "KES", cash: 67890 },
    trades: [{ id: "member-trade", ticker: "EQTY", reference: "member-only-reference" }]
  };
  const ownerPrices = {
    stocks: { SCOM: { name: "Owner-only issuer" } },
    watch: { SCOM: { addedAt: "2026-12-10T00:00:00.000Z" } },
    snapshots: [{ date: "2026-12-10", source: "Owner-private fixture", quotes: { SCOM: { price: 37 } } }]
  };
  const memberPrices = {
    stocks: { EQTY: { name: "Member-only issuer" } },
    watch: { EQTY: { addedAt: "2026-12-11T00:00:00.000Z" } },
    snapshots: [{ date: "2026-12-11", source: "Member-private fixture", quotes: { EQTY: { price: 54 } } }]
  };
  const nodeUsersData = [
    { id: nodeOwnerId, portfolio: ownerPortfolio, prices: ownerPrices },
    { id: memberId, portfolio: memberPortfolio, prices: memberPrices }
  ];
  for (const user of nodeUsersData) {
    const userDirectory = join(directory, "users", user.id);
    mkdirSync(userDirectory, { recursive: true });
    writeFileSync(join(userDirectory, "portfolio.json"), JSON.stringify(user.portfolio));
    writeFileSync(join(userDirectory, "prices.json"), JSON.stringify(user.prices));
  }

  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user", "0003_order_monitor", "0004_investor_documents", "0005_research_alerts", "0006_private_documents"]) {
    sqlite.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  }
  const workerUsers = ["portfolio-owner", "portfolio-member"];
  const insertUser = sqlite.prepare(`INSERT INTO users
    (id, email, display_name, status, created_at, is_legacy) VALUES (?, ?, ?, 'active', ?, 0)`);
  insertUser.run(workerUsers[0], "portfolio-owner@example.test", "Portfolio owner", "2026-12-11T00:00:00.000Z");
  insertUser.run(workerUsers[1], "portfolio-member@example.test", "Portfolio member", "2026-12-11T00:00:00.000Z");
  const workerTokens = [ownerToken, "tenant-portfolio-member-session"];
  const workerCredentials = ["tenant-data-parity-key", "portfolio-member-key"];
  const workerData = [
    { portfolio: ownerPortfolio, prices: ownerPrices },
    { portfolio: memberPortfolio, prices: memberPrices }
  ];
  const insertCredential = sqlite.prepare(`INSERT INTO credentials
    (id, public_key, counter, transports, label, created_at, device_type, backed_up, user_id)
    VALUES (?, 'fixture', 0, '[]', 'Tenant fixture', '2026-12-11', 'singleDevice', 0, ?)`);
  const insertSession = sqlite.prepare("INSERT INTO sessions (token_hash, credential_id, expires_at, user_id) VALUES (?, ?, ?, ?)");
  const insertData = sqlite.prepare("INSERT INTO user_dashboard_data (user_id, key, value) VALUES (?, ?, ?)");
  for (const [index, userId] of workerUsers.entries()) {
    insertCredential.run(workerCredentials[index], userId);
    insertSession.run(createHash("sha256").update(workerTokens[index]).digest("hex"),
      workerCredentials[index], Date.now() + 60_000, userId);
    insertData.run(userId, "portfolio", JSON.stringify(workerData[index].portfolio));
    insertData.run(userId, "prices", JSON.stringify(workerData[index].prices));
  }
  const env = {
    DB: d1(sqlite),
    ASSETS: { async fetch() { return Response.json({ stocks: {}, watch: {}, snapshots: [] }); } }
  };

  const tenants = [
    { cookie: ownerCookie, token: workerTokens[0], portfolio: ownerPortfolio, prices: ownerPrices },
    { cookie: memberCookie, token: workerTokens[1], portfolio: memberPortfolio, prices: memberPrices }
  ];
  const nodeBefore = nodeUsersData.map(user => ["portfolio", "prices"].map(key =>
    readFileSync(join(directory, "users", user.id, key + ".json"), "utf8")));
  const workerBefore = workerUsers.map(userId => Object.fromEntries(["portfolio", "prices"].map(key => [key, sqlite.prepare(
    "SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = ?").get(userId, key).value])));
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM app_meta WHERE key GLOB 'nse-day/*'").get().count, 0,
    "the fixture has no shared market archive rows, so each Worker price response should retain only its tenant snapshot");
  for (const tenant of tenants) {
    for (const key of ["portfolio", "prices"]) {
      const path = "/data/" + key + ".json";
      const [nodeResponse, workerResponse] = await Promise.all([
        nodeResult(origin, path, "GET", tenant.cookie),
        workerResult(path, "GET", tenant.token, env)
      ]);
      assert.equal(nodeResponse.status, 200, path);
      assert.equal(workerResponse.status, 200, path);
      assert.deepEqual(JSON.parse(nodeResponse.body), tenant[key], "Node " + path + " is scoped to the current session");
      assert.deepEqual(JSON.parse(workerResponse.body), tenant[key], "Worker " + path + " is scoped to the current session");
      assert.deepEqual(JSON.parse(nodeResponse.body), JSON.parse(workerResponse.body), path + " runtime parity without shared archive rows");
    }
  }
  assert.deepEqual(nodeUsersData.map(user => ["portfolio", "prices"].map(key =>
    readFileSync(join(directory, "users", user.id, key + ".json"), "utf8"))), nodeBefore,
  "GET must not mutate either tenant's saved portfolio or private price/watchlist data");
  assert.deepEqual(workerUsers.map(userId => Object.fromEntries(["portfolio", "prices"].map(key => [key, sqlite.prepare(
    "SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = ?").get(userId, key).value]))), workerBefore,
  "Worker GET must not mutate either tenant's saved portfolio or private price/watchlist data");
});
