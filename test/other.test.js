/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/other.test.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");

const calc = require("../public/js/calc.js");
const insights = require("../public/js/insights.js");
const charts = require("../public/js/charts.js");
const ai = require("../public/js/ai.js");
const { parseStockPage, refresh } = require("../scripts/refresh-prices.js");
const { createServer } = require("../server.js");
const { build } = require("../scripts/build-standalone.js");

const dataDir = path.join(__dirname, "..", "public", "data");
const portfolio = JSON.parse(fs.readFileSync(path.join(dataDir, "portfolio.json"), "utf8"));
const prices = JSON.parse(fs.readFileSync(path.join(dataDir, "prices.json"), "utf8"));
const latest = prices.snapshots[prices.snapshots.length - 1];

function model() {
  const rows = calc.buildPositions(portfolio.trades, latest.quotes).rows;
  const s = calc.summarize(rows, portfolio.account.cash, { exitFeePct: 1.6 });
  const conc = calc.concentration(rows);
  const fees = calc.feeStats(portfolio.trades);
  const cal = calc.dividendCalendar(rows, prices.stocks, portfolio.trades, "2026-10-09", 6, 5);
  const book = portfolio.orderBook;
  const sens = calc.sensitivity(rows, portfolio.account.cash, [-20], [0]);
  return {
    rows, summary: s, conc, fees, feeSizes: calc.feeBySize(fees.rows, 300, 1000), calendar: cal, months: 6, orderBook: book,
    impact: calc.sellImpact(book.bids, conc.top.shares, conc.top.px), stocks: prices.stocks, index: prices.index, trades: portfolio.trades,
    unreconciled: portfolio.unreconciled, unfilled: portfolio.unfilledOrders, watch: prices.watch, asOf: "2026-10-09",
    stale: ["KPLC"], stress: { ticker: "PORT", pct: sens.cells[0][0].pct, delta: sens.cells[0][0].delta, bearPct: -13, bearDelta: -1400 }
  };
}

test("insights: ranked, evidence-backed, no advice verbs", () => {
  const notes = insights.generate(model());
  const ids = notes.map((n) => n.id);
  for (const id of ["concentration", "liquidity", "fees", "small-orders", "cash", "near-highs", "entries", "weakest", "dividends", "missed-ABSA", "unreconciled-NBV", "released", "stress", "stale"]) {
    assert.ok(ids.includes(id), "missing insight " + id);
  }
  assert.equal(notes[0].level, "attention");
  for (let i = 1; i < notes.length; i++) { assert.ok(insights.RANK[notes[i - 1].level] <= insights.RANK[notes[i].level]); }
  const text = notes.map((n) => n.title + " " + n.body + " " + n.checks.join(" ")).join(" ").toLowerCase();
  assert.ok(!/\byou should (buy|sell)\b|\bsell now\b|\bbuy now\b/.test(text));
  const conc = notes.find((n) => n.id === "concentration");
  assert.match(conc.title, /PORT is 52\.5% of your holdings/);
  const fee = notes.find((n) => n.id === "fees");
  assert.match(fee.title, /91%/);
  assert.match(insights.headline(model()), /11032\.21/);
});

test("charts return well-formed SVG without NaN", () => {
  const out = [
    charts.line({ w: 360, h: 200, x0: 0, x1: 6, series: [{ pts: [{ x: 0, y: 1 }, { x: 6, y: 3 }], color: "red", dots: true }], xTicks: [{ x: 0, l: "a" }], aria: "t" }),
    charts.waterfall({ w: 360, steps: [{ label: "Fees", kind: "fees", start: 0, end: -131.68, value: -131.68 }, { label: "Net", kind: "total", start: 0, end: -144.83, value: -144.83 }], fmt: (v) => v.toFixed(2), aria: "t" }),
    charts.donut({ size: 200, slices: [{ label: "a", value: 3, color: "red" }, { label: "b", value: 1, color: "blue" }], center: ["x", "y"], aria: "t" }),
    charts.donut({ size: 200, slices: [{ label: "a", value: 3, color: "red" }], aria: "t" }),
    charts.depth({ w: 360, levels: calc.depthSeries(portfolio.orderBook.bids), ref: 119, mine: 39, yMax: 78, aria: "t" }),
    charts.scatter({ w: 360, points: [{ x: 200, y: 2.5, label: "A" }, { x: 3000, y: 1.5, label: "B" }], aria: "t" }),
    charts.columns({ w: 360, items: [{ l1: "A", l2: "1 Jan", value: 1.5 }, { l1: "B", value: 0 }], line: { value: 1, label: "avg" }, aria: "t" })
  ];
  out.forEach((svg) => { assert.ok(svg.startsWith("<svg") && svg.endsWith("</svg>")); assert.ok(!/NaN|undefined|Infinity/.test(svg), svg.slice(0, 120)); });
});

test("refresh parser reads a stock page and rejects junk", () => {
  const html = '<html><head><meta name="description" content="PORT is KSh119 (+1.28%) on NSE Kenya, updated 9 Oct 2026. See the live price."></head><body><div>Price history<span>+45.63%</span><span>6M</span></div><div>52-Week Range</div><div>KSh55.00 Low</div><div>KSh125.00 High</div></body></html>';
  const q = parseStockPage(html);
  assert.equal(q.ticker, "PORT"); assert.equal(q.price, 119); assert.equal(q.changePct, 1.28); assert.equal(q.asOf, "2026-10-09");
  assert.equal(q.change, 1.5); assert.equal(q.lo52, 55); assert.equal(q.hi52, 125); assert.equal(q.chg6m, 45.63);
  const neg = parseStockPage('<meta name="description" content="UNGA is KSh39.25 (\u22121.38%) on NSE Kenya, updated 9 Oct 2026.">');
  assert.equal(neg.changePct, -1.38); assert.equal(neg.change, -0.55);
  assert.throws(() => parseStockPage("<html>nothing here</html>"));
});

test("refresh writes a new snapshot and keeps old prices when a page fails", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-"));
  fs.copyFileSync(path.join(dataDir, "portfolio.json"), path.join(tmp, "portfolio.json"));
  fs.copyFileSync(path.join(dataDir, "prices.json"), path.join(tmp, "prices.json"));
  const page = (t, p, c) => '<meta name="description" content="' + t + " is KSh" + p + " (" + c + "%) on NSE Kenya, updated 12 Oct 2026. x\">";
  const fakeFetch = async (url) => {
    const t = url.split("/").pop().toUpperCase();
    if (t === "UNGA") { return { ok: false, status: 500, text: async () => "" }; }
    const map = { PORT: [120, "+0.84"], KPLC: [22.9, "+0.88"], ABSA: [33.2, "+0.30"], KPC: [9.05, "+0.11"], NBV: [1.4, "+2.19"], BKG: [61, "0"] };
    return { ok: true, status: 200, text: async () => page(t, map[t][0], map[t][1]) };
  };
  const out = await refresh({ dataDir: tmp, fetchImpl: fakeFetch, delayMs: 0 });
  assert.equal(out.report.date, "2026-10-12");
  assert.deepEqual(out.report.failed.map((f) => f.ticker), ["UNGA"]);
  const saved = JSON.parse(fs.readFileSync(path.join(tmp, "prices.json"), "utf8"));
  const snap = saved.snapshots.find((s) => s.date === "2026-10-12");
  assert.equal(snap.quotes.PORT.price, 120);
  assert.equal(snap.quotes.UNGA.price, 39.25, "failed stock keeps its previous quote");
  assert.equal(saved.watch.NBV.price, 1.4);
});

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => { const p = server.address().port; server.setAllowedHosts(["127.0.0.1:" + p, "localhost:" + p]); resolve(p); }));
}
function request(port, method, urlPath, body, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: urlPath, headers: Object.assign({ "content-type": "application/json" }, headers || {}) }, (res) => {
      let data = ""; res.on("data", (c) => (data += c)); res.on("end", () => resolve({ status: res.statusCode, body: data, headers: res.headers }));
    });
    req.on("error", reject); if (body) { req.write(body); } req.end();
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
        userVerified: true,
        credentialDeviceType: "singleDevice",
        credentialBackedUp: false
      }
    }),
    generateAuthenticationOptions: async () => ({ challenge: "authentication-" + (++sequence) }),
    verifyAuthenticationResponse: async ({ response }) => ({
      verified: true,
      authenticationInfo: { credentialID: response.id, newCounter: 1, userVerified: true }
    })
  };
}

test("server: passkey-only access, private data, admin invites and Claude proxy", async () => {
  let seen = null;
  const fetchImpl = async (url, init) => { seen = { url, init }; return { ok: true, status: 200, json: async () => ({ content: [{ type: "text", text: "Hello" }] }) }; };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-auth-"));
  const setupToken = "setup-token-for-test-only-1234567890";
  const server = createServer({
    env: { ANTHROPIC_API_KEY: "test-key", ANTHROPIC_MODEL: "claude-sonnet-5-5", AUTH_SETUP_TOKEN: setupToken },
    dataDir: tmp, fetchImpl, webauthn: mockWebAuthn()
  });
  const port = await listen(server);
  const origin = "http://127.0.0.1:" + port;
  const originHeaders = { origin };
  try {
    assert.equal((await request(port, "GET", "/")).status, 303);
    assert.equal((await request(port, "GET", "/login")).status, 200);
    assert.match((await request(port, "GET", "/auth.js")).body, /navigator\.credentials/);
    assert.equal((await request(port, "GET", "/healthz")).status, 200);
    assert.equal((await request(port, "GET", "/data/portfolio.json")).status, 303);
    assert.equal((await request(port, "GET", "/api/health")).status, 303);
    const status = JSON.parse((await request(port, "GET", "/auth/status")).body);
    assert.deepEqual(status, { hasCredentials: false, setupAvailable: true });
    const denied = await request(port, "POST", "/auth/register/options", JSON.stringify({ setupToken }), { origin: "https://evil.example" });
    assert.equal(denied.status, 403);
    assert.equal((await request(port, "POST", "/auth/register/options", JSON.stringify({ setupToken }))).status, 403);
    const badSetup = await request(port, "POST", "/auth/register/options", JSON.stringify({ setupToken: "wrong" }), originHeaders);
    assert.equal(badSetup.status, 403);

    const options = JSON.parse((await request(port, "POST", "/auth/register/options", JSON.stringify({ setupToken }), originHeaders)).body);
    const registered = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: options.attemptId, label: "Admin device",
      response: { id: "admin-key", response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(registered.status, 200);
    const adminCookie = registered.headers["set-cookie"][0].split(";")[0];

    const idx = await request(port, "GET", "/", undefined, { cookie: adminCookie });
    assert.equal(idx.status, 200); assert.match(idx.body, /NSE Portfolio/);
    const health = JSON.parse((await request(port, "GET", "/api/health", undefined, { cookie: adminCookie })).body);
    assert.equal(health.ai, true); assert.equal(health.model, "claude-sonnet-5-5");
    assert.equal((await request(port, "GET", "/..%2fserver.js", undefined, { cookie: adminCookie })).status, 403);
    assert.equal((await request(port, "GET", "/data/portfolio.json", undefined, { cookie: adminCookie })).status, 200);
    assert.equal((await request(port, "GET", "/data/auth.json", undefined, { cookie: adminCookie })).status, 404);
    const unauthenticated = await request(port, "POST", "/api/insights", JSON.stringify({ question: "hi", context: "{}" }), originHeaders);
    assert.equal(unauthenticated.status, 401);
    const bad = await request(port, "POST", "/api/insights", JSON.stringify({ question: "hi", context: "{}" }), Object.assign({ cookie: adminCookie }, { origin: "https://evil.example" }));
    assert.equal(bad.status, 403);
    const ok = await request(port, "POST", "/api/insights", JSON.stringify({ question: "Summarise risk", context: '{"a":1}' }), Object.assign({ cookie: adminCookie }, originHeaders));
    assert.equal(ok.status, 200); assert.equal(JSON.parse(ok.body).text, "Hello");
    assert.equal(seen.url, "https://api.anthropic.com/v1/messages");
    assert.equal(seen.init.headers["x-api-key"], "test-key");
    const sent = JSON.parse(seen.init.body);
    assert.equal(sent.model, "claude-sonnet-5-5"); assert.equal(sent.system, ai.SYSTEM);
    assert.match(sent.messages[0].content, /Summarise risk/);

    const invite = JSON.parse((await request(port, "POST", "/auth/invites", "{}", Object.assign({ cookie: adminCookie }, originHeaders))).body);
    assert.equal(typeof invite.token, "string");
    const inviteOptions = JSON.parse((await request(port, "POST", "/auth/register/options", JSON.stringify({ inviteToken: invite.token }), originHeaders)).body);
    const affiliate = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: inviteOptions.attemptId, label: "Affiliate device",
      response: { id: "affiliate-key", response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(affiliate.status, 200);
    const affiliateCookie = affiliate.headers["set-cookie"][0].split(";")[0];
    assert.equal((await request(port, "POST", "/auth/register/options", JSON.stringify({ inviteToken: invite.token }), originHeaders)).status, 409);
    const credentials = JSON.parse((await request(port, "GET", "/auth/credentials", undefined, { cookie: adminCookie })).body);
    assert.deepEqual(credentials.credentials.map((item) => item.label), ["Admin device", "Affiliate device"]);
    assert.equal((await request(port, "POST", "/auth/invites", "{}", Object.assign({ cookie: adminCookie }, originHeaders))).status, 409);

    const loginOptions = JSON.parse((await request(port, "POST", "/auth/login/options", "{}", originHeaders)).body);
    const login = await request(port, "POST", "/auth/login/verify", JSON.stringify({
      attemptId: loginOptions.attemptId, response: { id: "admin-key" }
    }), originHeaders);
    assert.equal(login.status, 200);
    const loginCookie = login.headers["set-cookie"][0].split(";")[0];
    assert.match(loginCookie, /^admin_session=/);

    assert.equal((await request(port, "POST", "/auth/credentials/revoke", JSON.stringify({ id: "affiliate-key" }), Object.assign({ cookie: adminCookie }, originHeaders))).status, 200);
    assert.equal((await request(port, "POST", "/auth/register/options", JSON.stringify({ inviteToken: invite.token }), originHeaders)).status, 403);
    assert.equal((await request(port, "GET", "/", undefined, { cookie: affiliateCookie })).status, 303);
    assert.equal((await request(port, "POST", "/auth/credentials/revoke", JSON.stringify({ id: "admin-key" }), Object.assign({ cookie: loginCookie }, originHeaders))).status, 409);
    assert.equal((await request(port, "POST", "/auth/logout", "{}", Object.assign({ cookie: loginCookie }, originHeaders))).status, 200);
    assert.equal((await request(port, "GET", "/", undefined, { cookie: loginCookie })).status, 303);
  } finally { server.close(); }
});

test("server: production requires HTTPS and issues secure host-only session cookies", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-prod-"));
  assert.throws(() => createServer({
    env: { NODE_ENV: "production", APP_ORIGIN: "http://portfolio.example" },
    dataDir: path.join(tmp, "invalid")
  }), /HTTPS origin/);
  const server = createServer({
    env: { NODE_ENV: "production", APP_ORIGIN: "https://portfolio.example", AUTH_SETUP_TOKEN: "setup-token-for-production-test-123456" },
    dataDir: path.join(tmp, "valid"), webauthn: mockWebAuthn()
  });
  server.setAllowedHosts(["portfolio.example"]);
  const port = await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
  const secureHeaders = { host: "portfolio.example", origin: "https://portfolio.example" };
  try {
    const setup = JSON.parse((await request(port, "POST", "/auth/register/options", JSON.stringify({
      setupToken: "setup-token-for-production-test-123456"
    }), secureHeaders)).body);
    const result = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: setup.attemptId, response: { id: "secure-key", response: { transports: ["internal"] } }
    }), secureHeaders);
    assert.equal(result.status, 200);
    assert.match(result.headers["set-cookie"][0], /^__Host-admin_session=.*; Path=\/; HttpOnly; SameSite=Strict; Max-Age=\d+; Secure$/);
  } finally { server.close(); }
});

test("server: unauthenticated Claude requests are rejected before API-key checks", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-auth-"));
  const server = createServer({ env: {}, dataDir: tmp, fetchImpl: async () => { throw new Error("should not be called"); } });
  const port = await listen(server);
  try {
    const r = await request(port, "POST", "/api/insights", JSON.stringify({ question: "hi", context: "{}" }));
    assert.equal(r.status, 401);
    assert.equal((await request(port, "GET", "/api/health")).status, 303);
  } finally { server.close(); }
});

test("standalone build inlines everything", () => {
  const html = build();
  assert.ok(html.includes('id="inline-data"'));
  assert.ok(!html.includes('src="js/') && !html.includes('href="css/'));
  const m = html.match(/<script type="application\/json" id="inline-data">([\s\S]*?)<\/script>/);
  const data = JSON.parse(m[1]);
  assert.equal(data.portfolio.trades.length, 8);
  assert.ok(html.indexOf('id="inline-data"') < html.indexOf("buildPositions"));
});

test("ai context is compact and contains no secrets", () => {
  const m = model(); m.notes = insights.generate(m); m.scenarioSummary = {};
  const ctx = ai.buildContext(m);
  assert.ok(ctx.length < 6000);
  assert.ok(!/key|token|password/i.test(ctx));
  assert.match(ctx, /"ticker":"PORT"/);
});
