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
const crypto = require("crypto");

const calc = require("../public/js/calc.js");
const insights = require("../public/js/insights.js");
const charts = require("../public/js/charts.js");
const marketHistory = require("../public/js/market-history.js");
const ai = require("../public/js/ai.js");
const { refresh, status: marketDataStatus } = require("../scripts/refresh-prices.js");
const { createServer } = require("../server.js");
const { build } = require("../scripts/build-standalone.js");

const dataDir = path.join(__dirname, "..", "public", "data");
const portfolio = JSON.parse(fs.readFileSync(path.join(dataDir, "portfolio.json"), "utf8"));
const prices = JSON.parse(fs.readFileSync(path.join(dataDir, "prices.json"), "utf8"));
const latest = prices.snapshots.find((snapshot) => snapshot.date === "2026-10-09");

function model() {
  const rows = calc.buildPositions(portfolio.trades, latest.quotes).rows;
  const s = calc.summarize(rows, portfolio.account.cash, { exitFeePct: 1.6 });
  const conc = calc.concentration(rows);
  const fees = calc.feeStats(portfolio.trades);
  const cal = calc.dividendCalendar(rows, prices.stocks, portfolio.trades, "2026-10-09", 6, 5);
  const book = portfolio.orderBook;
  const sens = calc.sensitivity(rows, portfolio.account.cash, [-20], [0]);
  return {
    rows, summary: s, conc, fees, feeSizes: calc.feeBySize(fees.rows, 300, 1000), calendar: cal, months: 6, orderBook: book, snap: latest,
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
  assert.equal(fee.facts[0][1], "KSh " + model().fees.totalFees.toFixed(2));
  assert.match(fee.body, /Across all recorded buys and sells/);
  assert.match(insights.headline(model()), /159\.90/);
  assert.doesNotMatch(insights.headline(model()), /trades thinly/);
});

test("insights omit liquidity claims when the saved book exceeds the safe numeric range", () => {
  const data = model();
  data.impact = { status: "numeric_out_of_range" };
  assert.ok(!insights.generate(data).some((item) => item.id === "liquidity"));
});

test("characterization: empty and single-position insight copy and evidence", () => {
  const emptyRows = calc.buildPositions([], {}).rows;
  const emptySummary = calc.summarize(emptyRows, 25);
  const emptyNotes = insights.generate({
    rows: emptyRows, trades: [], summary: emptySummary, conc: calc.concentration(emptyRows),
    fees: calc.feeStats([]), months: 6, calendar: { upcoming: [], missed: [] }
  });
  assert.equal(emptyNotes[0].title, "No holdings or trades are recorded yet");
  assert.equal(emptyNotes[0].body, "The dashboard will calculate portfolio performance after verified account data is added. No example balance or market value has been assumed.");

  const trades = [{ id: "one", date: "2026-01-01", ticker: "AAA", side: "buy", qty: 10, price: 10, total: 102 }];
  const rows = calc.buildPositions(trades, { AAA: { price: 12 } }).rows;
  const summary = calc.summarize(rows, 25, { exitFeePct: 1.6 });
  const fees = calc.feeStats(trades);
  const singleNotes = insights.generate({
    rows, trades, summary, conc: calc.concentration(rows), fees,
    feeSizes: calc.feeBySize(fees.rows, 300, 1000), months: 6,
    calendar: { upcoming: [], missed: [] }, stocks: {}, watch: {}, unreconciled: [], unfilled: []
  });
  assert.equal(insights.headline({ summary }), "Your shares are KSh 18.00 (17.6%) above recorded cost after fees.");
  assert.deepEqual(singleNotes.map(({ id, title }) => ({ id, title })), [
    { id: "concentration", title: "AAA is 100.0% of your holdings" },
    { id: "fees", title: "Trading fees total KSh 2.00" },
    { id: "cash", title: "Cash is 17.2% of the account" }
  ]);
  assert.deepEqual(singleNotes[0].facts, [
    ["Share of holdings", "100.0%"],
    ["Share of account", "82.8%"],
    ["Effective positions", "1.0"]
  ]);
});

test("insights flag a saved 52-week range that conflicts with the selected quote", () => {
  const m = model();
  const latestSnapshot = prices.snapshots.find((snapshot) => snapshot.date === "2026-11-02");
  m.rows = calc.buildPositions(portfolio.trades, latestSnapshot.quotes).rows;
  m.asOf = latestSnapshot.date;
  const notes = insights.generate(m);
  const kpc = notes.find((note) => note.id === "range-unavailable-KPC");
  assert.ok(kpc);
  assert.match(kpc.title, /outside its saved 52-week range/);
  assert.doesNotMatch(notes.map((note) => note.title + " " + note.body).join(" "), /455%/);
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
  assert.match(out[0], /width="100%" height="auto" role="group"/);
  assert.match(out[0], /tabindex="0" focusable="true" role="img" aria-label="Data point: 1\.00"/);
  assert.match(out[0], /class="chart-line" pathLength="1"/);
  assert.match(out[1], /class="chart-bar"/);
  assert.match(out[2], /class="chart-slice"/);
  assert.match(out[5], /class="chart-dot"/);
});

test("history includes every complete API snapshot and ignores newer non-market snapshots for the same date", () => {
  const series = calc.valueSeries(portfolio.trades, prices.snapshots);
  assert.deepEqual(series.map(point => point.date), ["2026-09-30", "2026-10-06", "2026-11-02"]);
  assert.deepEqual(marketHistory.filterSeriesByRange(series, "1m").map(point => point.date), ["2026-10-06", "2026-11-02"]);
  assert.equal(marketHistory.filterSeriesByRange(series, "all").length, 3, "the range filter retains all eligible points");

  const sameDay = [
    { date: "2026-11-02", asOf: "2026-11-02T10:00:00Z", source: "RapidAPI Nairobi Securities Exchange", label: "earlier market snapshot" },
    { date: "2026-11-02", asOf: "2026-11-02T11:00:00Z", source: "Manual screenshot", label: "later non-market snapshot" },
    { date: "2026-11-02", asOf: "2026-11-02T10:30:00Z", source: "MansaAPI Nairobi Securities Exchange", label: "latest market snapshot" }
  ];
  assert.equal(marketHistory.snapshotsByDate(sameDay, (snapshot) => snapshot.source.includes("Nairobi Securities Exchange"))[0].label, "latest market snapshot");
});

test("history range filters are relative to the newest complete point and keep month-end dates valid", () => {
  const series = [
    { date: "2023-02-28" }, { date: "2023-06-30" }, { date: "2024-01-31" },
    { date: "2024-02-29" }, { date: "2024-03-31" }, { date: "2024-04-30" }, { date: "2024-05-31" }
  ];
  assert.deepEqual(marketHistory.filterSeriesByRange(series, "1m").map((point) => point.date), ["2024-04-30", "2024-05-31"]);
  assert.deepEqual(marketHistory.filterSeriesByRange(series, "3m").map((point) => point.date), ["2024-02-29", "2024-03-31", "2024-04-30", "2024-05-31"]);
  assert.deepEqual(marketHistory.filterSeriesByRange(series, "6m").map((point) => point.date), ["2024-01-31", "2024-02-29", "2024-03-31", "2024-04-30", "2024-05-31"]);
  assert.deepEqual(marketHistory.filterSeriesByRange(series, "1y").map((point) => point.date), ["2023-06-30", "2024-01-31", "2024-02-29", "2024-03-31", "2024-04-30", "2024-05-31"]);
  assert.equal(marketHistory.filterSeriesByRange(series, "all").length, series.length);
  assert.equal(series.length, 7, "filtering does not mutate stored history");
});

test("history provenance shows exact source, stale quotes and no-live status", () => {
  const provenance = marketHistory.snapshotProvenance(latest, marketDataStatus());
  assert.equal(provenance.source, "Mansa Markets stock pages");
  assert.equal(provenance.asOf, "2026-10-09");
  assert.deepEqual(provenance.stale, [{ ticker: "KPLC", asOf: "2026-10-06" }]);
  const text = marketHistory.statusText(latest, marketDataStatus());
  assert.match(text, /Latest stored snapshot: 2026-10-09/);
  assert.match(text, /Mansa Markets stock pages/);
  assert.match(text, /KPLC quote dated 2026-10-06/);
  assert.match(text, /NSE quote refresh is not configured; this is stored snapshot data, not live/);

  const providerSnapshot = {
    date: "2026-10-13",
    asOf: "2026-10-13T10:15:00+03:00",
    source: "Authorized Mansa feed",
    quotes: { PORT: { asOf: "2026-10-13T10:15:00+03:00" } }
  };
  const configured = marketHistory.snapshotProvenance(providerSnapshot, { available: true });
  assert.equal(configured.asOf, providerSnapshot.asOf);
  assert.equal(configured.source, "Authorized Mansa feed");
  assert.equal(configured.providerAvailable, true);
  assert.match(marketHistory.statusText(providerSnapshot, { available: true }), /2026-10-13T10:15:00\+03:00/);
});

test("MansaAPI refresh remains disabled without a server-side key and preserves stored prices", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-"));
  fs.copyFileSync(path.join(dataDir, "portfolio.json"), path.join(tmp, "portfolio.json"));
  fs.copyFileSync(path.join(dataDir, "prices.json"), path.join(tmp, "prices.json"));
  const priceFile = path.join(tmp, "prices.json");
  const before = fs.readFileSync(priceFile, "utf8");
  let requested = false;
  assert.deepEqual(marketDataStatus(), {
    available: false,
    provider: "MansaAPI",
    exchange: "NSE",
    updateCadence: "on opening the dashboard and every 30 minutes while visible",
    cacheTtlSeconds: 1800,
    message: "Configure RAPIDAPI_NSE_KEY or MANSA_API_KEY as a server-side secret to enable NSE quote refresh."
  });
  await assert.rejects(refresh({
    env: {},
    readPrices: () => JSON.parse(fs.readFileSync(priceFile, "utf8")),
    writePrices: () => assert.fail("prices must remain unchanged"),
    fetchImpl: async () => { requested = true; throw new Error("unexpected network request"); }
  }), { status: 503, code: "MANSA_API_KEY_MISSING" });
  assert.equal(requested, false, "refresh must not make a request without the server-side key");
  assert.equal(fs.readFileSync(priceFile, "utf8"), before, "failed refresh must preserve stored snapshots");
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

function mockWebAuthn(overrides = {}) {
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
    }),
    ...overrides
  };
}

test("server: passkey-only access, private data, admin invites and retired assistance endpoint", async () => {
  let seen = null, quoteRequests = 0;
  const fetchImpl = async (url, init) => {
    if (url === "https://mansaapi.com/api/v1/markets/exchanges/NSE/stocks?limit=200") {
      quoteRequests++;
      seen = { url, init };
      return {
        ok: true, status: 200,
        json: async () => ({
          success: true,
          updated_at: "2026-10-13T10:30:00.000Z",
          data: [{ ticker: "PORT", price: 120.5, change_pct: 0.25 }]
        })
      };
    }
    throw new Error("Unexpected outbound request");
  };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-auth-"));
  const setupToken = "setup-token-for-test-only-1234567890";
  const server = createServer({
    env: {
      AUTH_SETUP_TOKEN: setupToken, MANSA_API_KEY: "test-market-key"
    },
    dataDir: tmp, fetchImpl, webauthn: mockWebAuthn()
  });
  const port = await listen(server);
  const origin = "http://127.0.0.1:" + port;
  const originHeaders = { origin };
  try {
    assert.equal((await request(port, "GET", "/")).status, 303);
    assert.equal((await request(port, "GET", "/login")).status, 200);
    assert.match((await request(port, "GET", "/auth.js")).body, /navigator\.credentials/);
    const manifest = await request(port, "GET", "/manifest.webmanifest");
    assert.equal(manifest.status, 200);
    assert.match(manifest.body, /"display": "standalone"/);
    assert.equal((await request(port, "GET", "/icons/ziidi-mark.svg")).status, 200);
    assert.equal((await request(port, "GET", "/offline.html")).status, 200);
    assert.equal((await request(port, "GET", "/sw.js")).status, 303, "service worker source stays behind passkey login");
    assert.equal((await request(port, "GET", "/manage")).status, 303);
    assert.equal((await request(port, "GET", "/healthz")).status, 200);
    assert.equal((await request(port, "GET", "/data/portfolio.json")).status, 303);
    const anonymousHealth = await request(port, "GET", "/api/health");
    assert.equal(anonymousHealth.status, 401);
    assert.deepEqual(JSON.parse(anonymousHealth.body), { error: "Sign in with a passkey to continue." });
    const unauthorizedCredentials = await request(port, "GET", "/auth/credentials");
    assert.equal(unauthorizedCredentials.status, 401);
    assert.deepEqual(JSON.parse(unauthorizedCredentials.body), { error: "Sign in with a passkey to continue." });
    for (const pathname of ["/auth/credentials/revoke", "/auth/invites", "/auth/invites/email", "/auth/email/claim"]) {
      const crossOrigin = await request(port, "POST", pathname, "{}", { origin: "https://evil.example" });
      assert.equal(crossOrigin.status, 403, `${pathname} rejects an anonymous cross-origin request before session lookup`);
      assert.deepEqual(JSON.parse(crossOrigin.body), { error: "Request origin not allowed." });
    }
    const unauthorizedHead = await request(port, "HEAD", "/auth/credentials");
    assert.equal(unauthorizedHead.status, 401);
    assert.equal(unauthorizedHead.body, "");
    const status = JSON.parse((await request(port, "GET", "/auth/status")).body);
    assert.deepEqual(status, { hasCredentials: false, setupAvailable: true, emailAvailable: false });
    const denied = await request(port, "POST", "/auth/register/options", JSON.stringify({ setupToken }), { origin: "https://evil.example" });
    assert.equal(denied.status, 403);
    assert.equal((await request(port, "POST", "/auth/register/options", JSON.stringify({ setupToken }))).status, 403);
    const badSetup = await request(port, "POST", "/auth/register/options", JSON.stringify({ setupToken: "wrong" }), originHeaders);
    assert.equal(badSetup.status, 403);

    const invalidRegistrationServer = createServer({
      env: { AUTH_SETUP_TOKEN: setupToken }, dataDir: path.join(tmp, "invalid-registration"),
      webauthn: mockWebAuthn({ verifyRegistrationResponse: async () => ({
        verified: true, registrationInfo: { credential: { id: "rejected-key", publicKey: Buffer.from("key"), counter: 0 }, userVerified: false }
      }) })
    });
    const invalidRegistrationPort = await listen(invalidRegistrationServer);
    try {
      const invalidHeaders = { origin: "http://127.0.0.1:" + invalidRegistrationPort };
      const invalidOptions = JSON.parse((await request(invalidRegistrationPort, "POST", "/auth/register/options",
        JSON.stringify({ setupToken }), invalidHeaders)).body);
      const rejected = await request(invalidRegistrationPort, "POST", "/auth/register/verify", JSON.stringify({
        attemptId: invalidOptions.attemptId, response: { id: "rejected-key", response: { transports: [] } }
      }), invalidHeaders);
      assert.equal(rejected.status, 400, "registration without user verification is rejected");
      assert.deepEqual(JSON.parse(rejected.body), { error: "Passkey registration could not be verified." });
      const retry = await request(invalidRegistrationPort, "POST", "/auth/register/verify", JSON.stringify({
        attemptId: invalidOptions.attemptId, response: { id: "rejected-key", response: { transports: [] } }
      }), invalidHeaders);
      assert.equal(retry.status, 400, "a failed registration ceremony consumes its challenge");
      assert.deepEqual(JSON.parse(retry.body), { error: "The passkey registration expired. Start again." });
      assert.equal(JSON.parse((await request(invalidRegistrationPort, "GET", "/auth/status")).body).hasCredentials, false);
    } finally { invalidRegistrationServer.close(); }

    const invalidLoginServer = createServer({
      env: { AUTH_SETUP_TOKEN: setupToken }, dataDir: path.join(tmp, "invalid-login"),
      webauthn: mockWebAuthn({ verifyAuthenticationResponse: async () => ({
        verified: true, authenticationInfo: { credentialID: "login-key", newCounter: 1, userVerified: false }
      }) })
    });
    const invalidLoginPort = await listen(invalidLoginServer);
    try {
      const invalidHeaders = { origin: "http://127.0.0.1:" + invalidLoginPort };
      const setupOptions = JSON.parse((await request(invalidLoginPort, "POST", "/auth/register/options",
        JSON.stringify({ setupToken }), invalidHeaders)).body);
      const setupResult = await request(invalidLoginPort, "POST", "/auth/register/verify", JSON.stringify({
        attemptId: setupOptions.attemptId, response: { id: "login-key", response: { transports: [] } }
      }), invalidHeaders);
      assert.equal(setupResult.status, 200);
      const loginOptions = JSON.parse((await request(invalidLoginPort, "POST", "/auth/login/options", "{}", invalidHeaders)).body);
      const rejected = await request(invalidLoginPort, "POST", "/auth/login/verify", JSON.stringify({
        attemptId: loginOptions.attemptId, response: { id: "login-key" }
      }), invalidHeaders);
      assert.equal(rejected.status, 401, "sign-in without user verification is rejected");
      assert.deepEqual(JSON.parse(rejected.body), { error: "Passkey sign-in could not be verified." });
      assert.equal(rejected.headers["set-cookie"], undefined, "rejected sign-in must not issue a session cookie");
      const retry = await request(invalidLoginPort, "POST", "/auth/login/verify", JSON.stringify({
        attemptId: loginOptions.attemptId, response: { id: "login-key" }
      }), invalidHeaders);
      assert.equal(retry.status, 400, "a failed sign-in ceremony consumes its challenge");
      assert.deepEqual(JSON.parse(retry.body), { error: "The sign-in attempt expired. Try again." });
    } finally { invalidLoginServer.close(); }

    const options = JSON.parse((await request(port, "POST", "/auth/register/options", JSON.stringify({ setupToken }), originHeaders)).body);
    const registered = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: options.attemptId, label: "Admin device",
      response: { id: "admin-key", response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(registered.status, 200);
    const adminCookie = registered.headers["set-cookie"][0].split(";")[0];

    const idx = await request(port, "GET", "/", undefined, { cookie: adminCookie });
    assert.equal(idx.status, 200); assert.match(idx.body, /Ziidi Assist/);
    const serviceWorker = await request(port, "GET", "/sw.js", undefined, { cookie: adminCookie });
    assert.equal(serviceWorker.status, 200);
    assert.match(serviceWorker.body, /SAFE_ASSETS/);
    const health = JSON.parse((await request(port, "GET", "/api/health", undefined, { cookie: adminCookie })).body);
    assert.equal(health.ai, false); assert.equal(health.assistance, "on-device");
    assert.equal(health.refresh, true);
    assert.equal(health.marketData.available, true);
    assert.ok(!JSON.stringify(health).includes("test-market-key"));
    const refreshResponse = await request(port, "POST", "/api/refresh", "{}", Object.assign({ cookie: adminCookie }, originHeaders));
    assert.equal(refreshResponse.status, 200);
    const refreshed = JSON.parse(refreshResponse.body);
    assert.equal(refreshed.report.asOf, "2026-10-13T10:30:00.000Z");
    assert.equal(refreshed.report.updated.length, 1);
    assert.equal(quoteRequests, 1);
    assert.equal(seen.init.headers.authorization, "Bearer test-market-key");
    assert.equal(new URL(seen.url).searchParams.has("api_key"), false);
    const storedPrices = JSON.parse((await request(port, "GET", "/data/prices.json", undefined, { cookie: adminCookie })).body);
    const latestStored = storedPrices.snapshots.find((snapshot) => snapshot.asOf === "2026-10-13T10:30:00.000Z");
    assert.equal(latestStored.source, "MansaAPI Nairobi Securities Exchange");
    assert.equal(latestStored.asOf, "2026-10-13T10:30:00.000Z");
    assert.equal(latestStored.quotes.PORT.price, 120.5);
    const sharedCache = JSON.parse(fs.readFileSync(path.join(tmp, "market-cache.json"), "utf8"));
    assert.deepEqual(Object.keys(sharedCache).sort(), ["asOf", "fetchedAt", "provider", "quotes"]);
    const cacheMode = fs.statSync(path.join(tmp, "market-cache.json")).mode & 0o777;
    if (process.platform !== "win32") { assert.equal(cacheMode, 0o600); }
    assert.equal((await request(port, "GET", "/..%2fserver.js", undefined, { cookie: adminCookie })).status, 403);
    const portfolioResponse = await request(port, "GET", "/data/portfolio.json", undefined, { cookie: adminCookie });
    assert.equal(portfolioResponse.status, 200);
    const portfolioHead = await request(port, "HEAD", "/data/portfolio.json", undefined, { cookie: adminCookie });
    assert.equal(portfolioHead.status, 200);
    assert.equal(portfolioHead.body, "");
    assert.equal(Number(portfolioHead.headers["content-length"]), Buffer.byteLength(portfolioResponse.body));
    assert.equal((await request(port, "GET", "/data/auth.json", undefined, { cookie: adminCookie })).status, 404);
    const unauthenticated = await request(port, "POST", "/api/insights", JSON.stringify({ question: "hi", context: "{}" }), originHeaders);
    assert.equal(unauthenticated.status, 401);
    const bad = await request(port, "POST", "/api/insights", JSON.stringify({ question: "hi", context: "{}" }), Object.assign({ cookie: adminCookie }, { origin: "https://evil.example" }));
    assert.equal(bad.status, 403);
    const ok = await request(port, "POST", "/api/insights", JSON.stringify({ question: "Summarise risk", context: '{"a":1}' }), Object.assign({ cookie: adminCookie }, originHeaders));
    assert.equal(ok.status, 410);
    assert.match(JSON.parse(ok.body).error, /on-device/);

    const invite = JSON.parse((await request(port, "POST", "/auth/invites", "{}", Object.assign({ cookie: adminCookie }, originHeaders))).body);
    assert.equal(typeof invite.token, "string");
    const inviteOptions = JSON.parse((await request(port, "POST", "/auth/register/options", JSON.stringify({ inviteToken: invite.token }), originHeaders)).body);
    const affiliate = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: inviteOptions.attemptId, label: "Affiliate device",
      response: { id: "affiliate-key", response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(affiliate.status, 200);
    const affiliateCookie = affiliate.headers["set-cookie"][0].split(";")[0];
    const affiliateRefresh = await request(port, "POST", "/api/refresh", "{}", Object.assign({ cookie: affiliateCookie }, originHeaders));
    assert.equal(affiliateRefresh.status, 200);
    assert.equal(quoteRequests, 1, "the invited account reuses the owner's shared market-only cache");
    const affiliatePrices = JSON.parse((await request(port, "GET", "/data/prices.json", undefined, { cookie: affiliateCookie })).body);
    const affiliateMarketSnapshot = affiliatePrices.snapshots.find((snapshot) => snapshot.asOf === "2026-10-13T10:30:00.000Z");
    assert.equal(affiliateMarketSnapshot.source, "MansaAPI Nairobi Securities Exchange");
    assert.equal((await request(port, "POST", "/auth/register/options", JSON.stringify({ inviteToken: invite.token }), originHeaders)).status, 403);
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

    let nodeChallengeCapResponse;
    for (let attempt = 0; attempt < 101 && !nodeChallengeCapResponse; attempt += 1) {
      const optionsResponse = await request(port, "POST", "/auth/login/options", "{}", originHeaders);
      if (optionsResponse.status === 429) {
        nodeChallengeCapResponse = optionsResponse;
      } else {
        assert.equal(optionsResponse.status, 200, "Node accepts login options until its pending-challenge cap");
      }
    }
    assert.ok(nodeChallengeCapResponse, "Node eventually rejects challenge creation at its 100-entry cap");
    assert.deepEqual(JSON.parse(nodeChallengeCapResponse.body), { error: "Too many pending passkey attempts." });

    assert.equal((await request(port, "POST", "/auth/credentials/revoke", JSON.stringify({ id: "affiliate-key" }), Object.assign({ cookie: adminCookie }, originHeaders))).status, 200);
    assert.equal((await request(port, "POST", "/auth/register/options", JSON.stringify({ inviteToken: invite.token }), originHeaders)).status, 403);
    assert.equal((await request(port, "GET", "/", undefined, { cookie: affiliateCookie })).status, 303);
    const unknownCredential = await request(port, "POST", "/auth/credentials/revoke", JSON.stringify({ id: "unknown-key" }), { cookie: loginCookie, ...originHeaders });
    assert.equal(unknownCredential.status, 404);
    assert.deepEqual(JSON.parse(unknownCredential.body), { error: "Passkey not found." });
    assert.equal((await request(port, "POST", "/auth/credentials/revoke", JSON.stringify({ id: "admin-key" }), Object.assign({ cookie: loginCookie }, originHeaders))).status, 409);
    assert.equal((await request(port, "POST", "/auth/logout", "{}", Object.assign({ cookie: loginCookie }, originHeaders))).status, 200);
    assert.equal((await request(port, "GET", "/", undefined, { cookie: loginCookie })).status, 303);
    assert.equal((await request(port, "GET", "/auth/credentials", undefined, { cookie: adminCookie })).status, 200);
  } finally { server.close(); }
});

test("server: pending-challenge caps are isolated by account and operation", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-challenge-cap-"));
  const accountAInvite = "account-a-registration-invite";
  const accountBInvite = "account-b-registration-invite";
  fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify({
    credentials: [
      { id: "account-a-passkey", userId: "account-a", transports: [] },
      { id: "account-b-passkey", userId: "account-b", transports: [] }
    ],
    invites: [
      { hash: crypto.createHash("sha256").update(accountAInvite).digest("hex"), userId: "account-a", expiresAt: Date.now() + 60_000 },
      { hash: crypto.createHash("sha256").update(accountBInvite).digest("hex"), userId: "account-b", expiresAt: Date.now() + 60_000 }
    ],
    users: [
      { id: "account-a", email: "account-a@example.test", displayName: "Account A", status: "active" },
      { id: "account-b", email: "account-b@example.test", displayName: "Account B", status: "active" }
    ],
    emailTokens: []
  }));
  const server = createServer({ dataDir: tmp, webauthn: mockWebAuthn() });
  const port = await listen(server);
  const origin = "http://127.0.0.1:" + port;
  const headers = { origin };
  try {
    const availableRegistration = await request(port, "POST", "/auth/register/options",
      JSON.stringify({ inviteToken: accountBInvite }), headers);
    assert.equal(availableRegistration.status, 200, "the second account can start its own registration ceremony");
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const options = await request(port, "POST", "/auth/login/options",
        JSON.stringify({ email: "account-a@example.test" }), headers);
      assert.equal(options.status, 200, "the first account can fill its login challenge bucket");
    }
    const cappedFirstAccount = await request(port, "POST", "/auth/login/options",
      JSON.stringify({ email: "account-a@example.test" }), headers);
    assert.equal(cappedFirstAccount.status, 429, "the first account cannot exceed its login challenge cap");
    assert.deepEqual(JSON.parse(cappedFirstAccount.body), { error: "Too many pending passkey attempts." });
    const secondAccountOptions = await request(port, "POST", "/auth/login/options",
      JSON.stringify({ email: "account-b@example.test" }), headers);
    assert.equal(secondAccountOptions.status, 200, "one full account does not block another account's login options");
    const secondAccountRegistration = await request(port, "POST", "/auth/register/options",
      JSON.stringify({ inviteToken: accountBInvite }), headers);
    assert.equal(secondAccountRegistration.status, 200, "login attempts do not consume the registration bucket");
    const firstAccountRegistration = await request(port, "POST", "/auth/register/options",
      JSON.stringify({ inviteToken: accountAInvite }), headers);
    assert.equal(firstAccountRegistration.status, 200, "the first account may register while its login bucket is full");
  } finally {
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("server: invitations, email claims, recovery and tenant isolation", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-tenants-"));
  const sent = [];
  const server = createServer({
    env: { AUTH_SETUP_TOKEN: "setup-token-for-tenant-test-123456" },
    dataDir: tmp,
    emailSender: async (message) => { sent.push(message); },
    webauthn: mockWebAuthn()
  });
  const port = await listen(server);
  const origin = "http://127.0.0.1:" + port;
  const originHeaders = { origin };
  async function createAccount(email, credentialId) {
    const requested = await request(port, "POST", "/auth/signup", JSON.stringify({ email, displayName: email.split("@")[0] }), originHeaders);
    assert.equal(requested.status, 200);
    assert.deepEqual(JSON.parse(requested.body), { ok: true });
    const rawToken = decodeURIComponent(sent.at(-1).text.match(/#verify=([^\s]+)/)[1]);
    const verified = await request(port, "POST", "/auth/signup/verify", JSON.stringify({ token: rawToken }), originHeaders);
    assert.equal(verified.status, 200);
    const enrollmentToken = JSON.parse(verified.body).enrollmentToken;
    const verificationReplay = await request(port, "POST", "/auth/signup/verify", JSON.stringify({ token: rawToken }), originHeaders);
    assert.equal(verificationReplay.status, 400);
    const options = JSON.parse((await request(port, "POST", "/auth/register/options",
      JSON.stringify({ enrollmentToken }), originHeaders)).body);
    const registered = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: options.attemptId, label: "Personal device",
      response: { id: credentialId, response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(registered.status, 200);
    return registered.headers["set-cookie"][0].split(";")[0];
  }
  try {
    let firstCookie = await createAccount("one@example.test", "one-passkey");
    const sentBeforeDuplicateSignup = sent.length;
    const duplicateSignup = await request(port, "POST", "/auth/signup", JSON.stringify({
      email: "one@example.test", displayName: "Must not overwrite active account"
    }), originHeaders);
    assert.equal(duplicateSignup.status, 200);
    assert.deepEqual(JSON.parse(duplicateSignup.body), { ok: true });
    assert.equal(sent.length, sentBeforeDuplicateSignup, "duplicate active signup sends no email");
    const stateAfterDuplicateSignup = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    assert.equal(stateAfterDuplicateSignup.users.find((user) => user.email === "one@example.test").displayName, "one");
    assert.equal(stateAfterDuplicateSignup.emailTokens.filter((item) =>
      item.email === "one@example.test" && item.purpose === "verify").length, 0);
    const researchHeaders = {origin, cookie:firstCookie};
    const catalog = await request(port, "GET", "/api/v1/research", undefined, researchHeaders);
    assert.equal(JSON.parse(catalog.body).tools.length,15);
    const emptySizing = await request(port, "POST", "/api/v1/research/position-size",
      JSON.stringify({entry:10,stop:9,riskBudget:1000,feePct:0}), researchHeaders);
    assert.equal(emptySizing.status,200);
    assert.equal(JSON.parse(emptySizing.body).result.shares,0);
    const library = await request(port, "GET", "/api/v1/research/library", undefined, researchHeaders);
    assert.equal(library.status, 200);
    assert.ok(JSON.parse(library.body).tools.some(tool => tool.id === "research-lab"));
    const readonlySizing = await request(port, "GET", "/api/v1/research/position-size?entry=10&stop=9&riskBudget=1000&feePct=0", undefined, researchHeaders);
    assert.equal(readonlySizing.status, 200);
    assert.equal(JSON.parse(readonlySizing.body).result.shares, 0);
    const ledgerEntry = {id:"opening",date:"2026-01-01",type:"opening",cashMinor:500,holdings:{}};
    for (const expected of [201,200]) {
      const saved = await request(port,"POST","/api/v1/ledger/entries",JSON.stringify(ledgerEntry),researchHeaders);
      assert.equal(saved.status,expected);
    }
    const historical = await request(port,"GET","/api/v1/ledger/performance?from=2026-01-01&to=2026-01-03",undefined,researchHeaders);
    assert.equal(JSON.parse(historical.body).points.at(-1).equityMinor,500);
    const firstState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    const firstUser = firstState.credentials.find((credential) => credential.id === "one-passkey").userId;
    async function authPost(path, payload, cookie) {
      return request(port, "POST", path, JSON.stringify(payload), { ...originHeaders, ...(cookie && { cookie }) });
    }
    const invite = await authPost("/auth/invites", {}, firstCookie);
    const invited = await authPost("/auth/register/options", { inviteToken: JSON.parse(invite.body).token });
    assert.equal(invited.status, 200, "additional-device invites work for non-owner accounts");
    const added = await authPost("/auth/register/verify", {
      attemptId: JSON.parse(invited.body).attemptId,
      response: { id: "second-device", response: { transports: ["internal"] } }
    });
    assert.equal(added.status, 200);
    const discovery = await authPost("/auth/login/options", { discoverable: true });
    const signedIn = await authPost("/auth/login/verify", {
      attemptId: JSON.parse(discovery.body).attemptId,
      response: { id: "second-device", response: { userHandle: Buffer.from(firstUser).toString("base64url") } }
    });
    assert.equal(signedIn.status, 200);
    const signedInCookie = signedIn.headers["set-cookie"][0].split(";")[0];
    const enrolled = await request(port, "GET", "/auth/credentials", undefined, { cookie: signedInCookie });
    assert.deepEqual(JSON.parse(enrolled.body).credentials.map((key) => key.id), ["one-passkey", "second-device"]);
    const firstPortfolioPath = path.join(tmp, "users", firstUser, "portfolio.json");
    const firstPortfolioResponse = await request(port, "GET", "/data/portfolio.json", undefined, { cookie: firstCookie });
    assert.equal(firstPortfolioResponse.status, 200);
    const firstPortfolio = JSON.parse(firstPortfolioResponse.body);
    assert.equal(firstPortfolio.account.cash, 0);
    assert.deepEqual(firstPortfolio.trades, []);
    firstPortfolio.account.cash = 321;
    firstPortfolio.trades.push({ id: "private-1", ticker: "PORT", side: "buy", qty: 1, price: 1, total: 1 });
    fs.writeFileSync(firstPortfolioPath, JSON.stringify(firstPortfolio));

    assert.equal((await request(port, "POST", "/auth/recovery/request",
      JSON.stringify({ email: "one@example.test" }), originHeaders)).status, 200);
    const recoveryToken = decodeURIComponent(sent.at(-1).text.match(/#recover=([^\s]+)/)[1]);
    const exchangeRecovery = () => request(port, "POST", "/auth/recovery/verify", JSON.stringify({ token: recoveryToken }), originHeaders);
    const recoveryRace = await Promise.all([exchangeRecovery(), exchangeRecovery()]);
    assert.deepEqual(recoveryRace.map(response => response.status).sort((a, b) => a - b), [200, 400]);
    const recovery = JSON.parse(recoveryRace.find(response => response.status === 200).body);
    assert.equal(recovery.recovery, true);
    assert.equal(typeof recovery.enrollmentToken, "string");
    const replayRecovery = await exchangeRecovery();
    assert.equal(replayRecovery.status, 400);
    assert.deepEqual(JSON.parse(replayRecovery.body), { error: "The recovery link is invalid or expired." });
    const expiredRecoveryToken = "expired-recovery-route-token";
    const expiredRecoveryState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    expiredRecoveryState.emailTokens.push({
      hash: crypto.createHash("sha256").update(expiredRecoveryToken).digest("hex"),
      purpose: "recover", userId: firstUser, email: "one@example.test", expiresAt: Date.now() - 1, createdAt: Date.now()
    });
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(expiredRecoveryState));
    const expiredRecovery = await request(port, "POST", "/auth/recovery/verify", JSON.stringify({ token: expiredRecoveryToken }), originHeaders);
    assert.equal(expiredRecovery.status, 400);
    assert.deepEqual(JSON.parse(expiredRecovery.body), { error: "The recovery link is invalid or expired." });
    const recoveryOptions = JSON.parse((await request(port, "POST", "/auth/register/options",
      JSON.stringify({ recoveryToken: recovery.enrollmentToken }), originHeaders)).body);
    const replacement = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: recoveryOptions.attemptId, label: "Replacement device",
      response: { id: "recovery-passkey", response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(replacement.status, 200);
    assert.equal((await request(port, "GET", "/", undefined, { cookie: firstCookie })).status, 303,
      "recovery invalidates the lost passkey's session");
    firstCookie = replacement.headers["set-cookie"][0].split(";")[0];
    const recoveredKeys = JSON.parse((await request(port, "GET", "/auth/credentials", undefined, { cookie: firstCookie })).body);
    assert.deepEqual(recoveredKeys.credentials.map((credential) => credential.id), ["recovery-passkey"]);

    assert.equal((await request(port, "POST", "/auth/recovery/request",
      JSON.stringify({ email: "one@example.test" }), originHeaders)).status, 200);
    const inactiveRecoveryToken = decodeURIComponent(sent.at(-1).text.match(/#recover=([^\s]+)/)[1]);
    const inactiveRecoveryState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    inactiveRecoveryState.users.find((user) => user.id === firstUser).status = "disabled";
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(inactiveRecoveryState));
    const inactiveRecoveryExchange = await request(port, "POST", "/auth/recovery/verify",
      JSON.stringify({ token: inactiveRecoveryToken }), originHeaders);
    assert.equal(inactiveRecoveryExchange.status, 400);
    assert.deepEqual(JSON.parse(inactiveRecoveryExchange.body), { error: "The recovery link is invalid or expired." });
    const afterInactiveRecoveryExchange = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    assert.equal(afterInactiveRecoveryExchange.emailTokens.filter((item) => item.hash === crypto.createHash("sha256").update(inactiveRecoveryToken).digest("hex") && item.purpose === "recover").length, 1,
      "inactive recovery preserves the original one-time link");
    assert.equal(afterInactiveRecoveryExchange.emailTokens.filter((item) => item.userId === firstUser && item.purpose === "recover-enroll").length, 0,
      "inactive recovery cannot create a replacement enrollment grant");
    assert.deepEqual(afterInactiveRecoveryExchange.credentials.filter((credential) => credential.userId === firstUser).map((credential) => credential.id), ["recovery-passkey"]);
    const restoredRecoveryState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    restoredRecoveryState.users.find((user) => user.id === firstUser).status = "active";
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(restoredRecoveryState));

    const invitedEmail = "invited@example.test";
    const sentInvitation = await authPost("/auth/invites/email", { email: invitedEmail }, firstCookie);
    assert.equal(sentInvitation.status, 200);
    const expiredInvitationToken = decodeURIComponent(sent.at(-1).text.match(/#account-invite=([^\s]+)/)[1]);
    const beforeExpiryRetry = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    const expiredInvitation = beforeExpiryRetry.emailTokens.find((item) =>
      item.hash === crypto.createHash("sha256").update(expiredInvitationToken).digest("hex"));
    expiredInvitation.expiresAt = Date.now() - 1;
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(beforeExpiryRetry));
    assert.equal((await authPost("/auth/invites/accept", { token: expiredInvitationToken })).status, 400, "expired invitations are rejected");
    const retriedInvitation = await authPost("/auth/invites/email", { email: invitedEmail }, firstCookie);
    assert.equal(retriedInvitation.status, 200);
    const invitationToken = decodeURIComponent(sent.at(-1).text.match(/#account-invite=([^\s]+)/)[1]);
    const acceptInvitation = () => authPost("/auth/invites/accept", { token: invitationToken });
    const acceptedInvitation = await acceptInvitation();
    assert.equal(acceptedInvitation.status, 200);
    const invitationEnrollment = JSON.parse(acceptedInvitation.body).enrollmentToken;
    assert.equal((await acceptInvitation()).status, 400, "the email invitation is single-use");
    const invitationOptions = JSON.parse((await authPost("/auth/register/options", { enrollmentToken: invitationEnrollment })).body);
    const invitationRegistration = await authPost("/auth/register/verify", {
      attemptId: invitationOptions.attemptId, label: "Invited device",
      response: { id: "invited-passkey", response: { transports: ["internal"] } }
    });
    assert.equal(invitationRegistration.status, 200);
    const invitedCookie = invitationRegistration.headers["set-cookie"][0].split(";")[0];
    const invitedState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    const invitedUser = invitedState.users.find((user) => user.email === invitedEmail);
    assert.equal(invitedUser.status, "active");
    assert.deepEqual(JSON.parse((await request(port, "GET", "/auth/credentials", undefined, { cookie: invitedCookie })).body)
      .credentials.map((credential) => credential.id), ["invited-passkey"]);
    assert.equal((await authPost("/auth/email/claim", { email: "owner@example.test" }, invitedCookie)).status, 200);
    const conflictingClaimToken = decodeURIComponent(sent.at(-1).text.match(/#claim=([^\s]+)/)[1]);
    const conflictingState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    conflictingState.users.find((user) => user.id === "legacy-owner").email = "owner@example.test";
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(conflictingState));
    const verifyConflictingClaim = () => authPost("/auth/email/claim/verify", { token: conflictingClaimToken });
    assert.equal((await verifyConflictingClaim()).status, 409);
    assert.ok(JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8")).emailTokens
      .some((item) => item.hash === crypto.createHash("sha256").update(conflictingClaimToken).digest("hex")),
    "a conflicting email claim remains available for retry");
    const claimEmail = "verified-invitee@example.test";
    assert.equal((await authPost("/auth/email/claim", { email: claimEmail }, invitedCookie)).status, 200);
    const claimToken = decodeURIComponent(sent.at(-1).text.match(/#claim=([^\s]+)/)[1]);
    const verifyClaim = () => authPost("/auth/email/claim/verify", { token: claimToken });
    assert.equal((await verifyClaim()).status, 200);
    assert.equal((await verifyClaim()).status, 400, "the email claim is single-use");
    const claimedUser = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8")).users.find((user) => user.id === invitedUser.id);
    assert.equal(claimedUser.email, claimEmail);
    assert.equal(typeof claimedUser.emailVerifiedAt, "string");

    const disabledClaimEmail = "disabled-claim@example.test";
    assert.equal((await authPost("/auth/email/claim", { email: disabledClaimEmail }, invitedCookie)).status, 200);
    const disabledClaimToken = decodeURIComponent(sent.at(-1).text.match(/#claim=([^\s]+)/)[1]);
    const beforeDisabledClaim = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    const userBeforeDisabledClaim = beforeDisabledClaim.users.find((user) => user.id === invitedUser.id);
    const credentialsBeforeDisabledClaim = beforeDisabledClaim.credentials
      .filter((credential) => credential.userId === invitedUser.id).map((credential) => credential.id);
    const conflictingOwner = beforeDisabledClaim.users.find((user) => user.id === "legacy-owner");
    const previousOwnerEmail = conflictingOwner.email;
    conflictingOwner.email = disabledClaimEmail;
    userBeforeDisabledClaim.status = "disabled";
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(beforeDisabledClaim));
    const rejectedDisabledClaim = await authPost("/auth/email/claim/verify", { token: disabledClaimToken });
    assert.equal(rejectedDisabledClaim.status, 403);
    assert.deepEqual(JSON.parse(rejectedDisabledClaim.body), { error: "This account is not active." });
    assert.equal(rejectedDisabledClaim.headers["set-cookie"], undefined);
    const afterDisabledClaim = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    const userAfterDisabledClaim = afterDisabledClaim.users.find((user) => user.id === invitedUser.id);
    assert.equal(userAfterDisabledClaim.email, claimEmail, "the claim cannot replace email on a disabled account");
    assert.equal(userAfterDisabledClaim.status, "disabled", "the claim cannot reactivate a disabled account");
    assert.equal(afterDisabledClaim.users.find((user) => user.id === "legacy-owner").email, disabledClaimEmail,
      "the competing account keeps the address claimed after link issuance");
    assert.deepEqual(afterDisabledClaim.credentials.filter((credential) => credential.userId === invitedUser.id)
      .map((credential) => credential.id), credentialsBeforeDisabledClaim);
    assert.ok(afterDisabledClaim.emailTokens.some((item) =>
      item.hash === crypto.createHash("sha256").update(disabledClaimToken).digest("hex") && item.userId === invitedUser.id),
    "a disabled-account claim remains available if an administrator later restores the account");
    userAfterDisabledClaim.status = "active";
    afterDisabledClaim.users.find((user) => user.id === "legacy-owner").email = previousOwnerEmail;
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(afterDisabledClaim));
    assert.equal((await request(port, "GET", "/auth/credentials", undefined, { cookie: invitedCookie })).status, 200,
      "email claim verification does not invalidate the existing session");

    const additionalDeviceInvite = JSON.parse((await authPost("/auth/invites", {}, invitedCookie)).body);
    const duplicateOptions = JSON.parse((await authPost("/auth/register/options", { inviteToken: additionalDeviceInvite.token })).body);
    const duplicateRegistration = await authPost("/auth/register/verify", {
      attemptId: duplicateOptions.attemptId,
      response: { id: "invited-passkey", response: { transports: ["internal"] } }
    });
    assert.equal(duplicateRegistration.status, 409);
    assert.deepEqual(JSON.parse(duplicateRegistration.body), { error: "This passkey cannot be added to the account." });

    const staleDeviceInvite = JSON.parse((await authPost("/auth/invites", {}, invitedCookie)).body);
    const staleInviteOptions = JSON.parse((await authPost("/auth/register/options", { inviteToken: staleDeviceInvite.token })).body);
    const inviteState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    inviteState.invites = inviteState.invites.filter((item) =>
      item.hash !== crypto.createHash("sha256").update(staleDeviceInvite.token).digest("hex"));
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(inviteState));
    const staleInviteRegistration = await authPost("/auth/register/verify", {
      attemptId: staleInviteOptions.attemptId,
      response: { id: "expired-invite-passkey", response: { transports: ["internal"] } }
    });
    assert.equal(staleInviteRegistration.status, 403);
    assert.deepEqual(JSON.parse(staleInviteRegistration.body), { error: "The invitation is invalid or expired." });

    const secondCookie = await createAccount("two@example.test", "two-passkey");
    const secondState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    const secondUser = secondState.credentials.find((credential) => credential.id === "two-passkey").userId;
    assert.notEqual(firstUser, secondUser);
    const secondPortfolio = JSON.parse((await request(port, "GET", "/data/portfolio.json", undefined, { cookie: secondCookie })).body);
    assert.equal(secondPortfolio.account.cash, 0);
    assert.deepEqual(secondPortfolio.trades, []);
    const firstStillPrivate = JSON.parse((await request(port, "GET", "/data/portfolio.json", undefined, { cookie: firstCookie })).body);
    assert.equal(firstStillPrivate.account.cash, 321);
    assert.equal(firstStillPrivate.trades[0].id, "private-1");
    const secondKeys = JSON.parse((await request(port, "GET", "/auth/credentials", undefined, { cookie: secondCookie })).body);
    assert.deepEqual(secondKeys.credentials.map((credential) => credential.id), ["two-passkey"]);
    const crossTenantRevoke = await request(port, "POST", "/auth/credentials/revoke", JSON.stringify({ id: "recovery-passkey" }),
      Object.assign({ cookie: secondCookie }, originHeaders));
    assert.equal(crossTenantRevoke.status, 404);
    assert.deepEqual(JSON.parse(crossTenantRevoke.body), { error: "Passkey not found." });
    assert.equal((await request(port, "GET", "/", undefined, { cookie: firstCookie })).status, 200,
      "a cross-tenant revoke attempt must preserve the target account's existing session");
    assert.deepEqual(JSON.parse((await request(port, "GET", "/auth/credentials", undefined, { cookie: firstCookie })).body)
      .credentials.map((credential) => credential.id), ["recovery-passkey"],
    "a cross-tenant revoke attempt must preserve the target account's credential");
    assert.equal((await request(port, "GET", "/", undefined, { cookie: secondCookie })).status, 200,
      "the requesting account's own session remains usable");

    const ownerOptions = JSON.parse((await request(port, "POST", "/auth/register/options",
      JSON.stringify({ setupToken: "setup-token-for-tenant-test-123456" }), originHeaders)).body);
    const ownerRegistered = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: ownerOptions.attemptId, response: { id: "owner-passkey", response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(ownerRegistered.status, 200);
    const ownerCookie = ownerRegistered.headers["set-cookie"][0].split(";")[0];
    const ownerPortfolio = JSON.parse((await request(port, "GET", "/data/portfolio.json", undefined, { cookie: ownerCookie })).body);
    assert.equal(ownerPortfolio.trades.length, 8, "the pre-existing owner data remains under the owner identity");
    assert.equal(JSON.parse((await request(port, "GET", "/data/portfolio.json", undefined, { cookie: secondCookie })).body).trades.length, 0);

    const staleEmail = "stale-grant@example.test";
    assert.equal((await request(port, "POST", "/auth/signup", JSON.stringify({
      email: staleEmail, displayName: "Stale grant"
    }), originHeaders)).status, 200);
    const staleVerificationToken = decodeURIComponent(sent.at(-1).text.match(/#verify=([^\s]+)/)[1]);
    const staleVerified = await request(port, "POST", "/auth/signup/verify", JSON.stringify({ token: staleVerificationToken }), originHeaders);
    assert.equal(staleVerified.status, 200);
    const staleEnrollmentToken = JSON.parse(staleVerified.body).enrollmentToken;
    const staleOptions = JSON.parse((await request(port, "POST", "/auth/register/options",
      JSON.stringify({ enrollmentToken: staleEnrollmentToken }), originHeaders)).body);
    const staleState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    staleState.emailTokens = staleState.emailTokens.filter((item) =>
      item.hash !== crypto.createHash("sha256").update(staleEnrollmentToken).digest("hex"));
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(staleState));
    const staleRegistration = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: staleOptions.attemptId,
      response: { id: "expired-enrollment-passkey", response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(staleRegistration.status, 403, "Node returns the account-specific expired-grant response");

    assert.equal((await request(port, "POST", "/auth/recovery/request", JSON.stringify({ email: "one@example.test" }), originHeaders)).status, 200);
    const staleRecoveryToken = decodeURIComponent(sent.at(-1).text.match(/#recover=([^\s]+)/)[1]);
    const staleRecovery = JSON.parse((await request(port, "POST", "/auth/recovery/verify", JSON.stringify({ token: staleRecoveryToken }), originHeaders)).body);
    const staleRecoveryOptions = JSON.parse((await request(port, "POST", "/auth/register/options",
      JSON.stringify({ recoveryToken: staleRecovery.enrollmentToken }), originHeaders)).body);
    const recoveryState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    recoveryState.emailTokens = recoveryState.emailTokens.filter((item) =>
      item.hash !== crypto.createHash("sha256").update(staleRecovery.enrollmentToken).digest("hex"));
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(recoveryState));
    const staleRecoveryRegistration = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: staleRecoveryOptions.attemptId,
      response: { id: "expired-recovery-passkey", response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(staleRecoveryRegistration.status, 403);
    assert.deepEqual(JSON.parse(staleRecoveryRegistration.body), { error: "The account verification or recovery has expired. Start again." });

    const missingResponseOptions = JSON.parse((await request(port, "POST", "/auth/login/options",
      JSON.stringify({ discoverable: true }), originHeaders)).body);
    const missingResponse = await request(port, "POST", "/auth/login/verify",
      JSON.stringify({ attemptId: missingResponseOptions.attemptId }), originHeaders);
    assert.equal(missingResponse.status, 400);
    assert.deepEqual(JSON.parse(missingResponse.body), { error: "Missing passkey response." });

    const registrationInvite = JSON.parse((await authPost("/auth/invites", {}, secondCookie)).body);
    const inactiveRegistrationOptionsResponse = await authPost("/auth/register/options", { inviteToken: registrationInvite.token });
    assert.equal(inactiveRegistrationOptionsResponse.status, 200);
    const inactiveRegistrationOptions = JSON.parse(inactiveRegistrationOptionsResponse.body);
    const recoveryEnrollmentToken = "deactivation-race-recovery-enrollment";
    const recoveryGrantState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    recoveryGrantState.emailTokens.push({
      hash: crypto.createHash("sha256").update(recoveryEnrollmentToken).digest("hex"),
      purpose: "recover-enroll", userId: secondUser, email: "two@example.test",
      expiresAt: Date.now() + 60_000, createdAt: Date.now()
    });
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(recoveryGrantState));
    const inactiveRecoveryOptionsResponse = await authPost("/auth/register/options", { recoveryToken: recoveryEnrollmentToken });
    assert.equal(inactiveRecoveryOptionsResponse.status, 200);
    const inactiveRecoveryOptions = JSON.parse(inactiveRecoveryOptionsResponse.body);
    const registrationStateBeforeDeactivation = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    const secondUserCredentialsBeforeDeactivation = registrationStateBeforeDeactivation.credentials
      .filter((credential) => credential.userId === secondUser).map((credential) => credential.id);
    const deactivationOptions = JSON.parse((await request(port, "POST", "/auth/login/options",
      JSON.stringify({ email: "two@example.test" }), originHeaders)).body);
    const deactivationState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    deactivationState.users.find((user) => user.email === "two@example.test").status = "pending";
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(deactivationState));
    for (const [attempt, response, branch] of [
      [inactiveRegistrationOptions, { id: "inactive-account-passkey", response: { transports: ["internal"] } }, "invite"],
      [inactiveRecoveryOptions, { id: "inactive-recovery-passkey", response: { transports: ["internal"] } }, "recovery"]
    ]) {
      const inactiveRegistration = await authPost("/auth/register/verify", { attemptId: attempt.attemptId, response });
      assert.equal(inactiveRegistration.status, 403, `${branch} registration is refused after deactivation`);
      assert.deepEqual(JSON.parse(inactiveRegistration.body), { error: "This account is not active." });
      assert.equal(inactiveRegistration.headers["set-cookie"], undefined, "inactive registration cannot issue a session");
      const registrationStateAfterDeactivation = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
      assert.deepEqual(registrationStateAfterDeactivation.credentials.filter((credential) => credential.userId === secondUser)
        .map((credential) => credential.id), secondUserCredentialsBeforeDeactivation);
      if (branch === "invite") {
        assert.ok(registrationStateAfterDeactivation.invites.some((invite) =>
          invite.hash === crypto.createHash("sha256").update(registrationInvite.token).digest("hex") && invite.userId === secondUser),
        "the stale registration does not consume its invitation");
      } else {
        assert.ok(registrationStateAfterDeactivation.emailTokens.some((item) =>
          item.hash === crypto.createHash("sha256").update(recoveryEnrollmentToken).digest("hex") && item.userId === secondUser),
        "the stale recovery registration does not consume its enrollment grant");
      }
    }
    const restoredStatus = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    restoredStatus.users.find((user) => user.id === secondUser).status = "active";
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(restoredStatus));
    assert.equal((await request(port, "GET", "/auth/credentials", undefined, { cookie: secondCookie })).status, 200,
      "failed recovery registration does not invalidate the account's existing session");
    restoredStatus.users.find((user) => user.id === secondUser).status = "pending";
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(restoredStatus));
    const deactivatedSignIn = await request(port, "POST", "/auth/login/verify", JSON.stringify({
      attemptId: deactivationOptions.attemptId, response: { id: "two-passkey" }
    }), originHeaders);
    assert.equal(deactivatedSignIn.status, 401);
    assert.deepEqual(JSON.parse(deactivatedSignIn.body), { error: "This account is unavailable." });
    const discoverableOptions = JSON.parse((await request(port, "POST", "/auth/login/options",
      JSON.stringify({ discoverable: true }), originHeaders)).body);
    const deactivatedDiscoverableSignIn = await request(port, "POST", "/auth/login/verify", JSON.stringify({
      attemptId: discoverableOptions.attemptId,
      response: { id: "two-passkey", response: { userHandle: Buffer.from(secondUser).toString("base64url") } }
    }), originHeaders);
    assert.equal(deactivatedDiscoverableSignIn.status, 401);
    assert.deepEqual(JSON.parse(deactivatedDiscoverableSignIn.body), { error: "This account is unavailable." });
    const inactiveSessionLogout = await authPost("/auth/logout", {}, secondCookie);
    assert.equal(inactiveSessionLogout.status, 401);
    assert.deepEqual(JSON.parse(inactiveSessionLogout.body), { error: "Sign in with a passkey to continue." });

    const registrationCapToken = "node-registration-cap-invite";
    const registrationCapState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    registrationCapState.users.find(user => user.id === secondUser).status = "active";
    registrationCapState.credentials.push({ id: "second-account-extra-passkey", userId: secondUser, publicKey: "dGVzdA", counter: 0, transports: [] });
    registrationCapState.invites.push({
      hash: crypto.createHash("sha256").update(registrationCapToken).digest("hex"),
      userId: secondUser, expiresAt: Date.now() + 60_000
    });
    fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify(registrationCapState));
    const nodePasskeyLimit = await request(port, "POST", "/auth/register/options",
      JSON.stringify({ inviteToken: registrationCapToken }), originHeaders);
    assert.equal(nodePasskeyLimit.status, 409);
    assert.deepEqual(JSON.parse(nodePasskeyLimit.body), { error: "This account already has the maximum number of passkeys." });
  } finally { server.close(); }
});

test("server: simultaneous first-time signups for different emails keep both verification links", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-concurrent-first-signup-"));
  const delivered = [];
  const server = createServer({
    dataDir: tmp,
    emailSender: async message => { delivered.push(message); },
    webauthn: mockWebAuthn()
  });
  const port = await listen(server);
  const origin = "http://127.0.0.1:" + port;
  let arrivals = 0;
  let releaseArrivals;
  let arrivalTimeout;
  const bothHandlersStarted = new Promise((resolve, reject) => {
    releaseArrivals = resolve;
    arrivalTimeout = setTimeout(() => reject(new Error("Both signup handlers did not reach request-body parsing")), 5_000);
  });
  server.on("request", req => {
    if (req.method === "POST" && req.url === "/auth/signup" && ++arrivals === 2) { releaseArrivals(); }
  });
  const openDelayedSignup = (email, displayName) => {
    const body = JSON.stringify({ email, displayName });
    let resolveResponse;
    let rejectResponse;
    const response = new Promise((resolve, reject) => { resolveResponse = resolve; rejectResponse = reject; });
    const req = http.request({
      hostname: "127.0.0.1", port, path: "/auth/signup", method: "POST",
      headers: { origin, "content-type": "application/json", "content-length": Buffer.byteLength(body) }
    }, res => {
      let raw = "";
      res.setEncoding("utf8");
      res.on("data", chunk => { raw += chunk; });
      res.on("end", () => resolveResponse({ status: res.statusCode, body: raw }));
    });
    req.on("error", rejectResponse);
    req.flushHeaders();
    return { req, response, send: () => req.end(body) };
  };
  const first = openDelayedSignup("first@example.test", "First account");
  const second = openDelayedSignup("second@example.test", "Second account");
  try {
    await bothHandlersStarted;
    clearTimeout(arrivalTimeout);
    first.send();
    second.send();
    const responses = await Promise.all([first.response, second.response]);
    assert.deepEqual(responses.map(item => item.status), [200, 200]);
    assert.deepEqual(delivered.map(item => item.to).sort(), ["first@example.test", "second@example.test"]);
    const state = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    assert.deepEqual(state.users.filter(user => user.status === "pending").map(user => user.email).sort(),
      ["first@example.test", "second@example.test"]);
    assert.equal(state.emailTokens.filter(item => item.purpose === "verify").length, 2);
    const verificationTokens = delivered.map(message => decodeURIComponent(message.text.match(/#verify=([^\s]+)/)[1]));
    const verifications = await Promise.all(verificationTokens.map(token => request(port, "POST", "/auth/signup/verify",
      JSON.stringify({ token }), { origin })));
    assert.deepEqual(verifications.map(item => item.status), [200, 200], "both separately created accounts retain a redeemable link");
  } finally {
    clearTimeout(arrivalTimeout);
    first.req.destroy();
    second.req.destroy();
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("server: delayed invitation email cannot erase a concurrent first-time signup", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-invite-signup-race-"));
  const delivered = [];
  const setupToken = "setup-token-for-invite-race-test-123456";
  const server = createServer({
    env: { AUTH_SETUP_TOKEN: setupToken }, dataDir: tmp,
    emailSender: async message => { delivered.push(message); },
    webauthn: mockWebAuthn()
  });
  const port = await listen(server);
  const origin = "http://127.0.0.1:" + port;
  const headers = { origin };
  let arrivals = 0;
  let releaseArrivals;
  let arrivalTimeout;
  const bothHandlersStarted = new Promise((resolve, reject) => {
    releaseArrivals = resolve;
    arrivalTimeout = setTimeout(() => reject(new Error("Both account requests did not reach request-body parsing")), 5_000);
  });
  server.on("request", req => {
    if (["/auth/invites/email", "/auth/signup"].includes(req.url) && ++arrivals === 2) { releaseArrivals(); }
  });
  const openDelayedPost = (pathname, body, extraHeaders = {}) => {
    const raw = JSON.stringify(body);
    let resolveResponse;
    let rejectResponse;
    const response = new Promise((resolve, reject) => { resolveResponse = resolve; rejectResponse = reject; });
    const req = http.request({
      hostname: "127.0.0.1", port, path: pathname, method: "POST",
      headers: { origin, "content-type": "application/json", "content-length": Buffer.byteLength(raw), ...extraHeaders }
    }, res => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", chunk => { text += chunk; });
      res.on("end", () => resolveResponse({ status: res.statusCode, body: text }));
    });
    req.on("error", rejectResponse);
    req.flushHeaders();
    return { req, response, send: () => req.end(raw) };
  };
  try {
    const options = JSON.parse((await request(port, "POST", "/auth/register/options", JSON.stringify({ setupToken }), headers)).body);
    const registration = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: options.attemptId, response: { id: "race-owner-key", response: { transports: ["internal"] } }
    }), headers);
    assert.equal(registration.status, 200);
    const cookie = registration.headers["set-cookie"][0].split(";")[0];

    const inviteRequest = openDelayedPost("/auth/invites/email", { email: "invitee@example.test" }, { cookie });
    const signupRequest = openDelayedPost("/auth/signup", { email: "signup@example.test", displayName: "Concurrent account" });
    await bothHandlersStarted;
    clearTimeout(arrivalTimeout);

    signupRequest.send();
    assert.equal((await signupRequest.response).status, 200);
    const signupState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    assert.ok(signupState.users.some(user => user.email === "signup@example.test"), "signup is persisted before the delayed invitation body arrives");

    inviteRequest.send();
    assert.equal((await inviteRequest.response).status, 200);
    const finalState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    assert.ok(finalState.users.some(user => user.email === "signup@example.test"), "invitation write preserves the concurrent signup");
    assert.equal(finalState.emailTokens.filter(item => item.purpose === "verify" && item.email === "signup@example.test").length, 1);
    assert.equal(finalState.emailTokens.filter(item => item.purpose === "invite" && item.email === "invitee@example.test").length, 1);
    assert.equal(delivered.length, 2);
  } finally {
    clearTimeout(arrivalTimeout);
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("server: registration options recheck an invitation consumed while the body is pending", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-registration-consumed-invite-race-"));
  const inviteToken = "one-time-registration-invite";
  fs.writeFileSync(path.join(tmp, "auth.json"), JSON.stringify({
    credentials: [],
    invites: [{ hash: crypto.createHash("sha256").update(inviteToken).digest("hex"), userId: "legacy-owner", expiresAt: Date.now() + 60_000 }],
    users: [{ id: "legacy-owner", email: null, displayName: "Owner", status: "active", legacy: true }],
    emailTokens: []
  }));
  const server = createServer({ dataDir: tmp, webauthn: mockWebAuthn() });
  const port = await listen(server);
  const origin = "http://127.0.0.1:" + port;
  let releaseArrival;
  let arrivalTimeout;
  const delayedHandlerStarted = new Promise((resolve, reject) => {
    releaseArrival = resolve;
    arrivalTimeout = setTimeout(() => reject(new Error("Delayed registration did not reach body parsing")), 5_000);
  });
  server.on("request", req => { if (req.url === "/auth/register/options") { releaseArrival(); } });
  const rawBody = JSON.stringify({ inviteToken });
  let resolveSlowResponse;
  let rejectSlowResponse;
  const slowResponse = new Promise((resolve, reject) => { resolveSlowResponse = resolve; rejectSlowResponse = reject; });
  const slowRequest = http.request({
    hostname: "127.0.0.1", port, path: "/auth/register/options", method: "POST",
    headers: { origin, "content-type": "application/json", "content-length": Buffer.byteLength(rawBody) }
  }, res => {
    let text = "";
    res.setEncoding("utf8");
    res.on("data", chunk => { text += chunk; });
    res.on("end", () => resolveSlowResponse({ status: res.statusCode, body: text }));
  });
  slowRequest.on("error", rejectSlowResponse);
  slowRequest.flushHeaders();
  try {
    await delayedHandlerStarted;
    clearTimeout(arrivalTimeout);
    const fastOptions = await request(port, "POST", "/auth/register/options", JSON.stringify({ inviteToken }), { origin });
    assert.equal(fastOptions.status, 200);
    const attemptId = JSON.parse(fastOptions.body).attemptId;
    const registration = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId, response: { id: "invite-consuming-passkey", response: { transports: ["internal"] } }
    }), { origin });
    assert.equal(registration.status, 200, "the first registration consumes the invitation");

    slowRequest.end(rawBody);
    const delayedOptions = await slowResponse;
    assert.equal(delayedOptions.status, 403, "the delayed request cannot admit a grant already consumed by another registration");
    assert.deepEqual(JSON.parse(delayedOptions.body), { error: "The invitation is invalid or expired." });
    const finalState = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    assert.equal(finalState.credentials.filter(credential => credential.userId === "legacy-owner").length, 1);
    assert.equal(finalState.invites.some(invite => invite.hash === crypto.createHash("sha256").update(inviteToken).digest("hex")), false);
  } finally {
    clearTimeout(arrivalTimeout);
    slowRequest.destroy();
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("server: concurrent initial setup returns the setup-completed response", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-concurrent-initial-setup-"));
  const setupToken = "setup-token-for-concurrent-initial-setup";
  const server = createServer({ env: { AUTH_SETUP_TOKEN: setupToken }, dataDir: tmp, webauthn: mockWebAuthn() });
  const port = await listen(server);
  const originHeaders = { origin: "http://127.0.0.1:" + port };
  try {
    const firstOptions = await request(port, "POST", "/auth/register/options", JSON.stringify({ setupToken }), originHeaders);
    const secondOptions = await request(port, "POST", "/auth/register/options", JSON.stringify({ setupToken }), originHeaders);
    const thirdOptions = await request(port, "POST", "/auth/register/options", JSON.stringify({ setupToken }), originHeaders);
    assert.equal(firstOptions.status, 200);
    assert.equal(secondOptions.status, 200, "both ceremonies can start before either completes");
    assert.equal(thirdOptions.status, 200, "a third pending ceremony remains bound to the initial setup attempt");
    const first = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: JSON.parse(firstOptions.body).attemptId,
      response: { id: "first-setup-passkey", response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(first.status, 200);
    const second = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: JSON.parse(secondOptions.body).attemptId,
      response: { id: "second-setup-passkey", response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(second.status, 409);
    assert.deepEqual(JSON.parse(second.body), { error: "Initial passkey setup has already been completed." });

    const ownerCookie = first.headers["set-cookie"][0].split(";")[0];
    const inviteResponse = await request(port, "POST", "/auth/invites", "{}", { ...originHeaders, cookie: ownerCookie });
    assert.equal(inviteResponse.status, 200);
    const invitation = JSON.parse(inviteResponse.body);
    const inviteOptions = await request(port, "POST", "/auth/register/options", JSON.stringify({ inviteToken: invitation.token }), originHeaders);
    assert.equal(inviteOptions.status, 200);
    const addPasskey = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: JSON.parse(inviteOptions.body).attemptId,
      response: { id: "invited-second-passkey", response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(addPasskey.status, 200);

    const third = await request(port, "POST", "/auth/register/verify", JSON.stringify({
      attemptId: JSON.parse(thirdOptions.body).attemptId,
      response: { id: "third-setup-passkey", response: { transports: ["internal"] } }
    }), originHeaders);
    assert.equal(third.status, 409);
    assert.deepEqual(JSON.parse(third.body), { error: "This passkey cannot be added to the account." });
  } finally {
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("server: failed initial signup preserves a concurrent resend and its verification link", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-signup-race-"));
  const delivered = [];
  let firstDeliveryStarted;
  const firstStarted = new Promise((resolve) => { firstDeliveryStarted = resolve; });
  let rejectFirstDelivery;
  let deliveryCalls = 0;
  const emailSender = async (message) => {
    deliveryCalls += 1;
    if (deliveryCalls === 1) {
      await new Promise((resolve, reject) => {
        rejectFirstDelivery = reject;
        firstDeliveryStarted();
      });
      return;
    }
    if (deliveryCalls === 2) { delivered.push(message); return; }
    throw new Error("Synthetic email delivery failure");
  };
  const server = createServer({
    dataDir: tmp,
    emailSender,
    webauthn: mockWebAuthn()
  });
  const port = await listen(server);
  const origin = "http://127.0.0.1:" + port;
  const headers = { origin };
  const email = "concurrent-signup@example.test";
  const body = JSON.stringify({ email, displayName: "Concurrent signup" });
  try {
    const firstRequest = request(port, "POST", "/auth/signup", body, headers);
    await firstStarted;
    const resend = await request(port, "POST", "/auth/signup", body, headers);
    assert.equal(resend.status, 200, "the replacement verification email succeeds");
    assert.deepEqual(JSON.parse(resend.body), { ok: true });
    assert.equal(delivered.length, 1);

    rejectFirstDelivery(new Error("The initial delivery failed after the resend completed"));
    const first = await firstRequest;
    assert.equal(first.status, 200, "email provider failure keeps the signup response generic after a resend succeeds");

    const state = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    const user = state.users.find((item) => item.email === email);
    assert.ok(user, "the pending user survives while a newer verification token exists");
    assert.equal(user.status, "pending");
    const verificationTokens = state.emailTokens.filter((item) => item.userId === user.id && item.purpose === "verify");
    assert.equal(verificationTokens.length, 1);
    const replacementToken = decodeURIComponent(delivered[0].text.match(/#verify=([^\s]+)/)[1]);
    assert.equal(verificationTokens[0].hash, crypto.createHash("sha256").update(replacementToken).digest("hex"));

    const verified = await request(port, "POST", "/auth/signup/verify", JSON.stringify({ token: replacementToken }), headers);
    assert.equal(verified.status, 200, "the replacement verification link remains redeemable");
    const afterVerification = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    assert.equal(afterVerification.users.find((item) => item.email === email).status, "active");

    const noResendEmail = "failed-new-signup@example.test";
    const failedNewSignup = await request(port, "POST", "/auth/signup", JSON.stringify({
      email: noResendEmail, displayName: "No successful resend"
    }), headers);
    assert.equal(failedNewSignup.status, 200, "email provider failure uses the generic signup response");
    const afterFailure = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    assert.equal(afterFailure.users.some((item) => item.email === noResendEmail), false,
      "a new pending user is removed when delivery fails and no replacement token exists");
    assert.equal(afterFailure.emailTokens.some((item) => item.email === noResendEmail && item.purpose === "verify"), false);
  } finally {
    if (deliveryCalls === 1 && rejectFirstDelivery) { rejectFirstDelivery(new Error("Cleanup")); }
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("server: failed initial signup cannot delete a concurrently verified account", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-signup-verified-race-"));
  let firstDeliveryStarted;
  const firstStarted = new Promise((resolve) => { firstDeliveryStarted = resolve; });
  let rejectFirstDelivery;
  let deliveryCalls = 0;
  const delivered = [];
  const server = createServer({
    dataDir: tmp,
    emailSender: async (message) => {
      deliveryCalls += 1;
      if (deliveryCalls === 1) {
        await new Promise((resolve, reject) => {
          rejectFirstDelivery = reject;
          firstDeliveryStarted();
        });
      }
      delivered.push(message);
    },
    webauthn: mockWebAuthn()
  });
  const port = await listen(server);
  const origin = "http://127.0.0.1:" + port;
  const headers = { origin };
  const email = "verified-signup-race@example.test";
  let firstRequest;
  let released = false;
  try {
    firstRequest = request(port, "POST", "/auth/signup", JSON.stringify({ email, displayName: "Verified race" }), headers);
    await firstStarted;
    const resend = await request(port, "POST", "/auth/signup", JSON.stringify({ email, displayName: "Verified race" }), headers);
    assert.equal(resend.status, 200);
    assert.equal(delivered.length, 1, "the resend email is delivered while the first attempt is pending");
    const replacementToken = decodeURIComponent(delivered[0].text.match(/#verify=([^\s]+)/)[1]);
    const verified = await request(port, "POST", "/auth/signup/verify", JSON.stringify({ token: replacementToken }), headers);
    assert.equal(verified.status, 200, "the replacement link activates the account before the first send fails");

    rejectFirstDelivery(new Error("Initial email delivery failed after successful verification"));
    released = true;
    assert.equal((await firstRequest).status, 200, "delivery failure keeps the signup response generic after concurrent verification");
    const state = JSON.parse(fs.readFileSync(path.join(tmp, "auth.json"), "utf8"));
    assert.equal(state.users.find((item) => item.email === email)?.status, "active",
      "failed first delivery must not remove an account that has already been verified");
    assert.equal(state.emailTokens.some((item) => item.email === email && item.purpose === "verify"), false);
  } finally {
    if (!released && rejectFirstDelivery) {
      rejectFirstDelivery(new Error("Cleanup"));
      if (firstRequest) { await firstRequest; }
    }
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("worker: data routes select only the tenant bound to the session", async () => {
  class TestD1 {
    constructor() {
      this.sessions = new Map();
      this.data = new Map();
      this.writes = [];
    }
    prepare(sql) {
      const statement = {
        sql: sql.replace(/\s+/g, " ").trim(),
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (this.sql.startsWith("SELECT user_id, credential_id, expires_at FROM sessions")) {
            return this.values.length ? this.db.sessions.get(this.values[0]) || null : null;
          }
          if (this.sql.startsWith("SELECT value FROM user_dashboard_data")) {
            return this.db.data.get(this.values[0] + ":" + this.values[1]) || null;
          }
          throw new Error("Unexpected D1 first query: " + this.sql);
        },
        async all() {
          if (this.sql.startsWith("SELECT value FROM app_meta WHERE key GLOB")) { return { results: [] }; }
          if (this.sql.startsWith("SELECT key FROM user_dashboard_data")) {
            return { results: [...this.db.data.keys()].filter((key) => key.startsWith(this.values[0] + ":"))
              .map((key) => ({ key: key.slice(this.values[0].length + 1) })) };
          }
          throw new Error("Unexpected D1 all query: " + this.sql);
        },
        async run() {
          if (this.sql.startsWith("INSERT OR IGNORE INTO user_dashboard_data")) {
            const [userId, key, value] = this.values;
            if (!this.db.data.has(userId + ":" + key)) {
              this.db.data.set(userId + ":" + key, { value });
              this.db.writes.push({ userId, key, value });
            }
            return { success: true };
          }
          if (this.sql.startsWith("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = ? AND value = ?")) {
            const [value, userId, key, previous] = this.values;
            const stored = this.db.data.get(userId + ":" + key);
            if (!stored || stored.value !== previous) { return { meta: { changes: 0 } }; }
            this.db.data.set(userId + ":" + key, { value });
            this.db.writes.push({ userId, key, value });
            return { meta: { changes: 1 } };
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
    { id: "user-one", token: "session-one", portfolio: { account: { cash: 111 }, trades: [{ id: "one" }] } },
    { id: "user-two", token: "session-two", portfolio: { account: { cash: 222 }, trades: [{ id: "two" }] } }
  ];
  for (const user of users) {
    const hash = crypto.createHash("sha256").update(user.token).digest("hex");
    DB.sessions.set(hash, { user_id: user.id, credential_id: user.id + "-key", expires_at: Date.now() + 60000 });
    DB.data.set(user.id + ":portfolio", { value: JSON.stringify(user.portfolio) });
    DB.data.set(user.id + ":prices", { value: JSON.stringify({ snapshots: [{ date: "2026-10-13", quotes: {} }], stocks: {}, watch: {} }) });
  }
  const methodsEnv = { DB };
  for (const file of ["portfolio.json", "prices.json"]) {
    const url = "https://portfolio.example/data/" + file;
    const cookie = "__Host-admin_session=session-one";
    const anonymousHead = await worker.fetch(new Request(url, { method: "HEAD" }), methodsEnv);
    assert.equal(anonymousHead.status, 303);
    const head = await worker.fetch(new Request(url, { method: "HEAD", headers: { cookie } }), methodsEnv);
    assert.equal(head.status, 200);
    assert.match(head.headers.get("content-type"), /^application\/json/);
    assert.equal(await head.text(), "");
    const post = await worker.fetch(new Request(url, { method: "POST", headers: { cookie } }), methodsEnv);
    assert.equal(post.status, 405);
    assert.deepEqual(await post.json(), { error: "Method not allowed." });
  }
  const firstPricesBeforeRefresh = JSON.parse(DB.data.get("user-one:prices").value);
  const freshToken = "session-three";
  DB.sessions.set(crypto.createHash("sha256").update(freshToken).digest("hex"), {
    user_id: "user-three", credential_id: "user-three-key", expires_at: Date.now() + 60000
  });
  const env = {
    DB,
    ASSETS: {
      fetch: async (request) => {
        if (new URL(request.url).pathname !== "/data/prices.json") { throw new Error("Unexpected asset path."); }
        return Response.json({
          stocks: { OWN: { name: "Reference stock" } },
          snapshots: [{ date: "owner-date", quotes: { OWN: { price: 999 } } }],
          watch: { OWNER_ONLY: { price: 999 } }
        });
      }
    }
  };
  async function getData(token, file) {
    const response = await worker.fetch(new Request("https://portfolio.example/data/" + file, {
      headers: { cookie: "__Host-admin_session=" + token }
    }), env);
    assert.equal(response.status, 200);
    return response.json();
  }
  for (const [token, shares] of [["session-one",11],["session-two",22]]) {
    const report = await worker.fetch(new Request("https://portfolio.example/api/v1/research/position-size", {
      method:"POST", headers:{cookie:"__Host-admin_session="+token,origin:"https://portfolio.example"},
      body:JSON.stringify({entry:10,stop:9,riskBudget:1000,feePct:0})
    }),env);
    assert.equal(report.status,200);
    assert.equal((await report.json()).result.shares,shares);
  }
  const researchRequest = path => worker.fetch(new Request("https://portfolio.example" + path, {
    headers: { cookie: "__Host-admin_session=session-one" }
  }), env);
  const library = await researchRequest("/api/v1/research/library");
  assert.equal(library.status, 200);
  assert.ok((await library.json()).tools.some(tool => tool.id === "research-lab"));
  const readonlySizing = await researchRequest("/api/v1/research/position-size?entry=10&stop=9&riskBudget=1000&feePct=0");
  assert.equal(readonlySizing.status, 200);
  assert.equal((await readonlySizing.json()).result.shares, 11);
  const stored = JSON.parse(DB.data.get("user-one:portfolio").value);
  stored.performanceLedger=[{id:"statement",type:"opening",date:"2026-10-01",cashMinor:100,holdings:{}}];
  DB.data.set("user-one:portfolio",{value:JSON.stringify(stored)});
  for (const [token,count] of [["session-one",1],["session-two",0]]) {
    const entries = await worker.fetch(new Request("https://portfolio.example/api/v1/ledger/entries", {
      headers:{cookie:"__Host-admin_session="+token}
    }),env);
    assert.equal(entries.status,200);
    assert.equal((await entries.json()).entries.length,count);
  }
  DB.data.set("user-one:portfolio", { value: JSON.stringify(users[0].portfolio) });
  const openingEntry = { id: "route-opening", type: "opening", date: "2026-10-01", cashMinor: 12500, holdings: { ABC: 10 } };
  async function writeLedger(token, body, origin = "https://portfolio.example") {
    return worker.fetch(new Request("https://portfolio.example/api/v1/ledger/entries", {
      method: "POST",
      headers: { cookie: "__Host-admin_session=" + token, origin, "content-type": "application/json" },
      body
    }), env);
  }
  const firstWrite = await writeLedger("session-one", JSON.stringify(openingEntry));
  assert.equal(firstWrite.status, 201);
  assert.deepEqual(await firstWrite.json(), { created: true, entry: openingEntry });
  const portfolioAfterWrite = JSON.parse(DB.data.get("user-one:portfolio").value);
  assert.deepEqual(portfolioAfterWrite.performanceLedger, [openingEntry]);
  assert.equal(DB.data.get("user-two:portfolio").value, JSON.stringify(users[1].portfolio));
  const depositEntry = { id: "route-deposit", type: "deposit", date: "2026-10-06", amountMinor: 5000 };
  const depositWrite = await writeLedger("session-one", JSON.stringify(depositEntry));
  assert.equal(depositWrite.status, 201);
  assert.deepEqual(await depositWrite.json(), { created: true, entry: depositEntry });
  DB.data.set("user-one:prices", { value: JSON.stringify({
    stocks: {}, watch: {}, snapshots: [
      { date: "2026-10-01", source: "Synthetic ledger endpoint test", quotes: { ABC: { price: 10, asOf: "2026-10-01" } } },
      { date: "2026-10-06", source: "Synthetic ledger endpoint test", quotes: { ABC: { price: 11, asOf: "2026-10-06" } } },
      { date: "2026-10-11", source: "Synthetic ledger endpoint test", quotes: { ABC: { price: 12, asOf: "2026-10-11" } } }
    ]
  }) });
  async function getPerformance(token) {
    return worker.fetch(new Request("https://portfolio.example/api/v1/ledger/performance?from=2026-10-01&to=2026-10-11", {
      headers: { cookie: "__Host-admin_session=" + token }
    }), env);
  }
  const performanceResponse = await getPerformance("session-one");
  assert.equal(performanceResponse.status, 200);
  const performanceReport = await performanceResponse.json();
  assert.equal(performanceReport.status, "ok");
  assert.equal(performanceReport.currency, "KES");
  assert.equal(performanceReport.gainMinor, 2000);
  assert.equal(performanceReport.netExternalFlowMinor, 5000);
  assert.ok(Math.abs(performanceReport.returnPct - 8) < 1e-12);
  assert.deepEqual(performanceReport.points.map(point => [point.date, point.equityMinor]), [
    ["2026-10-01", 22500], ["2026-10-06", 28500], ["2026-10-11", 29500]
  ]);
  const otherTenantReport = await getPerformance("session-two");
  assert.equal(otherTenantReport.status, 200);
  assert.equal((await otherTenantReport.json()).status, "opening_statement_required");
  DB.data.set("user-one:prices", { value: JSON.stringify(firstPricesBeforeRefresh) });
  const retry = await writeLedger("session-one", JSON.stringify(openingEntry));
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), { created: false, entry: openingEntry });
  const conflict = await writeLedger("session-one", JSON.stringify({ ...openingEntry, cashMinor: 12501 }));
  assert.equal(conflict.status, 409);
  assert.equal(JSON.parse(DB.data.get("user-one:portfolio").value).performanceLedger.length, 2);
  const beforeCrossOrigin = DB.data.get("user-one:portfolio").value;
  const writesBeforeCrossOrigin = DB.writes.length;
  const crossOrigin = await writeLedger("session-one", "{ malformed JSON", "https://attacker.example");
  assert.equal(crossOrigin.status, 403);
  assert.deepEqual(await crossOrigin.json(), { error: "Request origin not allowed." });
  assert.equal(DB.data.get("user-one:portfolio").value, beforeCrossOrigin);
  assert.equal(DB.writes.length, writesBeforeCrossOrigin);
  DB.data.set("user-one:portfolio",{value:JSON.stringify(users[0].portfolio)});
  const anonymous = await worker.fetch(new Request("https://portfolio.example/api/v1/research"),env);
  assert.equal(anonymous.status,401);
  const health = await worker.fetch(new Request("https://portfolio.example/api/health", {
    headers: { cookie: "__Host-admin_session=session-one" }
  }), env);
  assert.equal(health.status, 200);
  const healthBody = await health.json();
  assert.equal(healthBody.refresh, false);
  assert.equal(healthBody.marketData.available, false);
  const noProvider = await worker.fetch(new Request("https://portfolio.example/api/refresh", {
    method: "POST",
    headers: { cookie: "__Host-admin_session=session-one", origin: "https://portfolio.example" }
  }), env);
  assert.equal(noProvider.status, 503);
  assert.match((await noProvider.json()).error, /RAPIDAPI_NSE_KEY or MANSA_API_KEY as a server-side secret/);
  assert.deepEqual(await getData("session-one", "prices.json"), firstPricesBeforeRefresh);
  assert.deepEqual(await getData("session-one", "portfolio.json"), users[0].portfolio);
  assert.deepEqual(await getData("session-two", "portfolio.json"), users[1].portfolio);
  const newPortfolio = await getData(freshToken, "portfolio.json");
  assert.equal(newPortfolio.account.cash, 0);
  assert.deepEqual(newPortfolio.trades, []);
  const newPrices = await getData(freshToken, "prices.json");
  assert.deepEqual(newPrices.watch, {});
  assert.deepEqual(newPrices.snapshots[0].quotes, {});
  assert.notEqual(newPrices.snapshots[0].date, "owner-date");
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
    const cookie = result.headers["set-cookie"][0].split(";")[0];
    const privateDocuments = await request(port, "POST", "/api/v1/private/documents", JSON.stringify({
      consent: true, sourceType: "broker_statement", encryptedBytes: Buffer.from("sealed").toString("base64")
    }), { ...secureHeaders, cookie });
    assert.equal(privateDocuments.status, 503);
    assert.match(JSON.parse(privateDocuments.body).error, /unavailable/);
  } finally { server.close(); }
});

test("server: unauthenticated assistance requests require a session", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nse-auth-"));
  const server = createServer({ env: {}, dataDir: tmp, fetchImpl: async () => { throw new Error("should not be called"); } });
  const port = await listen(server);
  const origin = "http://127.0.0.1:" + port;
  try {
    const r = await request(port, "POST", "/api/insights", JSON.stringify({ question: "hi", context: "{}" }));
    assert.equal(r.status, 401);
    const anonymousHealth = await request(port, "GET", "/api/health");
    assert.equal(anonymousHealth.status, 401);
    assert.deepEqual(JSON.parse(anonymousHealth.body), { error: "Sign in with a passkey to continue." });
    assert.equal((await request(port, "POST", "/auth/signup",
      JSON.stringify({ email: "new@example.test", displayName: "New user" }), { origin })).status, 503);
    assert.equal((await request(port, "POST", "/auth/recovery/request",
      JSON.stringify({ email: "owner@example.test" }), { origin })).status, 503);
  } finally { server.close(); }
});

test("standalone build inlines everything", () => {
  const html = build();
  assert.ok(html.includes('id="inline-data"'));
  assert.ok(html.includes(".sidebar-brand"), "standalone build includes the full dashboard redesign stylesheet");
  assert.ok(!html.includes('src="js/') && !html.includes('href="css/'));
  assert.ok(!html.includes('id="historyPeriods"'));
  assert.ok(!html.includes('type="date" id="snap"'));
  assert.ok(html.includes("All "));
  assert.ok(html.includes("NSE quote refresh is not configured; this is stored snapshot data, not live."));
  const m = html.match(/<script type="application\/json" id="inline-data">([\s\S]*?)<\/script>/);
  const data = JSON.parse(m[1]);
  assert.equal(data.portfolio.trades.length, 8);
  assert.ok(html.indexOf('id="inline-data"') < html.indexOf("buildPositions"));
});

test("on-device assistance uses saved figures and identifies unavailable comparisons", () => {
  const m = model();
  m.notes = insights.generate(m);
  const fmt = { money: value => "KSh " + value.toFixed(2), pct: value => value.toFixed(1) + "%" };
  const ask = (q, dates = []) => ai.answer(q, m, dates, calc, fmt);
  assert.match(ask(ai.QUICK[0]), /two saved quote dates/);
  assert.match(ask(ai.QUICK[1]), /PORT/);
  assert.match(ask(ai.QUICK[2]), /fees/i);
  assert.match(ask(ai.QUICK[3]), /cash/i);
  assert.match(ask(ai.QUICK[4]), /NBV/);
  assert.match(ask("PORT"), /shares valued at KSh/);
  assert.match(ask("Who won the game?"), /Choose a question/);
  const dates = [{ date: "2026-10-08", quotes: { PORT: { price: 100 } } },
    { date: "2026-10-09", quotes: { PORT: { price: 90 } } }];
  assert.match(ask("PORT daily change", dates), /fell by KSh 10.00 from 2026-10-08 to 2026-10-09/);
  assert.match(ask("daily change", dates), /valuation is missing/);
});
