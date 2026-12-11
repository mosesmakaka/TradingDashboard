/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/market-data.test.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const marketData = require("../scripts/market-data");
const calc = require("../public/js/calc");
const marketHistory = require("../public/js/market-history");

const API_KEY = "test-only-market-key";
const AS_OF = "2026-10-13T10:30:00.000Z";
const fixture = {
  success: true,
  updated_at: AS_OF,
  data: [
    { ticker: "PORT", price: 120.5, change_pct: 0.25 },
    { ticker: "KPLC", price: 22.7 }
  ]
};

function accountPrices(privateTag) {
  return {
    privateTag,
    stocks: { PORT: { name: "E.A. Portland Cement" }, KPLC: { name: "Kenya Power & Lighting" } },
    snapshots: [{ date: "2026-10-09", source: "Saved history", quotes: { PORT: { price: 119 } } }]
  };
}

test("MansaAPI adapter accepts the documented NSE quote envelope and rejects malformed rows", () => {
  const normalized = marketData.normalizePayload(fixture);
  assert.equal(normalized.asOf, AS_OF);
  assert.deepEqual(normalized.quotes.PORT, { price: 120.5, changePct: 0.25, asOf: AS_OF });
  assert.deepEqual(normalized.quotes.KPLC, { price: 22.7, asOf: AS_OF });
  assert.equal(marketData.normalizePayload({
    success: true, meta: { updated_at: AS_OF }, data: fixture.data
  }).asOf, AS_OF);
  assert.equal(marketData.normalizePayload({
    success: true, data: fixture.data.map((row) => ({ ...row, updated_at: AS_OF }))
  }).asOf, AS_OF);
  assert.equal(marketData.normalizePayload({
    success: true, meta: { updated_at: Date.parse(AS_OF) }, data: fixture.data
  }).asOf, AS_OF);
  assert.equal(marketData.normalizePayload({
    success: true, meta: { updated_at: "invalid" },
    data: fixture.data.map((row) => ({ ...row, timestamp: Date.parse(AS_OF) / 1000 }))
  }).asOf, AS_OF);
  for (const invalid of [
    { ...fixture, success: false },
    { ...fixture, updated_at: "not-a-time" },
    { success: true, data: fixture.data },
    { ...fixture, data: {} },
    { ...fixture, data: [] },
    { ...fixture, data: [{ ticker: "PORT" }] },
    { ...fixture, data: [{ ticker: "PORT", price: "120.50" }] },
    { ...fixture, data: [{ ticker: "PORT", price: 120, change_pct: "up" }] },
    { ...fixture, data: [{ ticker: "PORT", price: 120 }, { ticker: "port", price: 121 }] },
    { ...fixture, data: [{ ticker: "PORT", price: 100000001 }] }
  ]) {
    assert.throws(() => marketData.normalizePayload(invalid), { status: 502, code: "MANSA_INVALID_RESPONSE" });
  }
});

test("RapidAPI adapter normalizes the documented all-stocks response without mislabeling absolute change", () => {
  const rapidFixture = {
    success: true,
    data: [
      { ticker: "scom", price: "37.05", change: "0.14" },
      { ticker: "EQTY", price: "92.25", change: "-1.07" }
    ],
    meta: { lastUpdated: AS_OF, total: 70, returned: 2 },
    timestamp: AS_OF
  };
  const normalized = marketData.normalizeRapidApiPayload(rapidFixture);
  assert.equal(normalized.asOf, AS_OF);
  assert.deepEqual(normalized.quotes.SCOM, {
    price: 37.05, change: 0.14, changePct: 0.14 / (37.05 - 0.14) * 100, asOf: AS_OF
  });
  assert.equal(marketData.normalizeRapidApiPayload({
    ...rapidFixture, data: [{ ticker: "NO-CHANGE", price: 100, change: "unavailable" }]
  }).quotes["NO-CHANGE"].change, undefined);
  const unsupportedMove = marketData.normalizeRapidApiPayload({
    ...rapidFixture, data: [{ ticker: "SCOM", price: 37, change: -1e308 }]
  }).quotes.SCOM;
  assert.equal(unsupportedMove.price, 37, "a valid mark survives an unsupported absolute change");
  assert.equal(unsupportedMove.change, undefined);
  assert.equal(unsupportedMove.changePct, undefined);
  const unsupportedPriorClose = marketData.normalizeRapidApiPayload({
    ...rapidFixture, data: [{ ticker: "SCOM", price: 1, change: -100000000 }]
  }).quotes.SCOM;
  assert.equal(unsupportedPriorClose.price, 1);
  assert.equal(unsupportedPriorClose.change, undefined, "a bounded delta cannot imply a prior close above the supported price range");
  assert.equal(unsupportedPriorClose.changePct, undefined);
  const boundedMovement = calc.dayChange(calc.buildPositions([
    { date: "2026-10-01", ticker: "SCOM", side: "buy", qty: 1000000000, price: 1, total: 1000000000 }
  ], { SCOM: { ...unsupportedMove, change: -1e308 } }).rows);
  assert.ok(Number.isFinite(boundedMovement.value));
  assert.equal(boundedMovement.count, 0, "direct client snapshots receive the same defensive movement bound");
  const directTrade = [{ date: "2026-10-01", ticker: "SCOM", side: "buy", qty: 10, price: 50, total: 500 }];
  for (const quote of [
    { price: 100, change: 1e-15 },
    { price: 100, changePct: 1e-14 },
    { price: 100000001, change: 100000000 }
  ]) {
    const rows = calc.buildPositions(directTrade, { SCOM: quote }).rows;
    assert.equal(calc.dayChange(rows).count, 0, "unresolvable or out-of-range direct marks cannot contribute movement");
    assert.ok(Number.isFinite(rows[0].px));
  }
  const unsupportedMarkRow = calc.buildPositions(directTrade, {
    SCOM: { price: 100000001, change: 100000000 }
  }).rows[0];
  assert.equal(unsupportedMarkRow.px, 50, "an unsupported current mark falls back to the last trade");
  assert.equal(unsupportedMarkRow.estimated, true);
  for (const changePct of [-99.99999999999999, 1e308, 4e17]) {
    const quote = marketData.normalizePayload({
      success: true, updated_at: AS_OF, data: [{ ticker: "PORT", price: 100000000, change_pct: changePct }]
    }).quotes.PORT;
    assert.equal(quote.changePct, undefined, "unsupported percentage metadata is omitted at the provider boundary");
    const rows = calc.buildPositions([
      { date: "2026-10-01", ticker: "PORT", side: "buy", qty: 1000000, price: 100000000, total: 100000000000000 }
    ], { PORT: quote }).rows;
    assert.equal(rows[0].px, 100000000, "invalid movement metadata must preserve the usable current mark");
    assert.equal(rows[0].change, null);
    assert.equal(rows[0].changePct, null);
    assert.equal(calc.dayChange(rows).count, 0);
  }
  const exactlyRepresentableMove = marketData.normalizePayload({
    success: true, updated_at: AS_OF, data: [{ ticker: "PORT", price: 100000000, change_pct: 9999999900 }]
  }).quotes.PORT;
  assert.equal(exactlyRepresentableMove.changePct, 9999999900, "an in-range, exactly recoverable prior close is retained");
  const exactlyRepresentableRow = calc.buildPositions([
    { date: "2026-10-01", ticker: "PORT", side: "buy", qty: 1, price: 1, total: 1 }
  ], { PORT: exactlyRepresentableMove }).rows[0];
  assert.equal(exactlyRepresentableRow.change, 99999999);
  const absoluteMove = marketData.normalizeRapidApiPayload({
    ...rapidFixture, data: [{ ticker: "PORT", price: 100000000, change: 99999999 }]
  }).quotes.PORT;
  assert.equal(absoluteMove.change, 99999999, "a bounded and exactly representable absolute move is retained");
  const movement = calc.dayChange(calc.buildPositions([
    { date: "2026-10-01", ticker: "SCOM", side: "buy", qty: 100, price: 30, total: 3000 },
    { date: "2026-10-01", ticker: "EQTY", side: "buy", qty: 20, price: 80, total: 1600 }
  ], normalized.quotes).rows);
  assert.equal(movement.count, 2);
  assert.equal(movement.value, -7.4);
  assert.ok(movement.pct < 0);
  const partiallyQuoted = marketData.normalizeRapidApiPayload({
    ...rapidFixture,
    data: [
      ...rapidFixture.data,
      { ticker: "NO-TRADE", price: null },
      { ticker: "UNPRICED" },
      null,
      { name: "Incomplete row", price: 12.5 }
    ]
  });
  assert.deepEqual(Object.keys(partiallyQuoted.quotes), ["SCOM", "EQTY"]);
  for (const invalid of [
    { ...rapidFixture, success: false },
    { ...rapidFixture, meta: {}, timestamp: undefined },
    { ...rapidFixture, data: [] },
    { ...rapidFixture, data: [{ ticker: "NO-TRADE", price: null }] },
    { ...rapidFixture, data: [{ ticker: "SCOM", price: "not-a-price" }] },
    { ...rapidFixture, data: [{ ticker: "SCOM", price: 0 }] },
    { ...rapidFixture, data: [{ ticker: "SCOM", price: 37 }, { ticker: "scom", price: 38 }] },
    { ...rapidFixture, data: [{ ticker: "SCOM", price: 1e308 }] }
  ]) {
    assert.throws(() => marketData.normalizeRapidApiPayload(invalid), {
      status: 502, code: "RAPIDAPI_INVALID_RESPONSE"
    });
  }
});

test("stored history excludes quotes above the product-supported price range without mutating saved input", () => {
  const saved = [{ date: "2026-10-13", source: "synthetic", quotes: {
    AAA: { price: 1e308, asOf: AS_OF }, BBB: { price: 100, asOf: AS_OF }
  } }];
  const byDate = marketHistory.snapshotsByDate(saved);
  assert.deepEqual(Object.keys(byDate[0].quotes), ["BBB"]);
  assert.equal(saved[0].quotes.AAA.price, 1e308, "stored fixture is not mutated");
  assert.deepEqual([...marketHistory.observedSessions(saved)[0].quotes.keys()], ["AAA", "BBB"],
    "the research input path preserves extreme finite values for explicit numeric-range handling");
  assert.equal(marketHistory.MAX_SUPPORTED_QUOTE_PRICE, 100000000);
});

test("provider refresh ignores a fresh cache whose quote exceeds the supported range", async () => {
  const clock = { now: Date.parse(AS_OF) + 250 };
  const shared = { value: {
    provider: "RapidAPI", fetchedAt: clock.now - 1000, asOf: AS_OF,
    quotes: { BAD: { price: 1e308, asOf: AS_OF } }
  } };
  let calls = 0;
  const result = await marketData.refresh({
    env: { RAPIDAPI_NSE_KEY: API_KEY }, userId: "one", now: () => clock.now,
    cacheStore: { read: async () => shared.value, write: async value => { shared.value = value; } },
    fetchImpl: async () => {
      calls++;
      return { ok: true, status: 200, json: async () => ({ success: true, data: [{ ticker: "AAA", price: 10 }], updated_at: AS_OF }) };
    },
    readPrices: async () => accountPrices("private-one"),
    writePrices: async () => {}
  });
  assert.equal(calls, 1, "an invalid cached quote must not be served as fresh");
  assert.equal(result.report.cacheHit, false);
  assert.equal(result.prices.snapshots.at(-1).quotes.AAA.price, 10);
});

test("provider refresh ignores a cache with an unsupported absolute quote change", async () => {
  const clock = { now: Date.parse(AS_OF) + 250 };
  const shared = { value: {
    provider: "RapidAPI", fetchedAt: clock.now - 1000, asOf: AS_OF,
    quotes: { BAD: { price: 37, change: -1e308, asOf: AS_OF } }
  } };
  let calls = 0;
  const result = await marketData.refresh({
    env: { RAPIDAPI_NSE_KEY: API_KEY }, userId: "one", now: () => clock.now,
    cacheStore: { read: async () => shared.value, write: async value => { shared.value = value; } },
    fetchImpl: async () => {
      calls++;
      return { ok: true, status: 200, json: async () => ({ success: true, data: [{ ticker: "AAA", price: 10 }], updated_at: AS_OF }) };
    },
    readPrices: async () => accountPrices("private-one"),
    writePrices: async () => {}
  });
  assert.equal(calls, 1, "an invalid movement cache must not be served as fresh");
  assert.equal(result.report.cacheHit, false);
  assert.equal(result.prices.snapshots.at(-1).quotes.AAA.price, 10);
});

test("provider refresh ignores a cache with an unsupported percentage change", async () => {
  const clock = { now: Date.parse(AS_OF) + 250 };
  const shared = { value: {
    provider: "MansaAPI", fetchedAt: clock.now - 1000, asOf: AS_OF,
    quotes: { BAD: { price: 100, changePct: 1e308, asOf: AS_OF } }
  } };
  let calls = 0;
  const result = await marketData.refresh({
    env: { MANSA_API_KEY: API_KEY }, userId: "one", now: () => clock.now,
    cacheStore: { read: async () => shared.value, write: async value => { shared.value = value; } },
    fetchImpl: async () => {
      calls++;
      return { ok: true, status: 200, json: async () => ({ success: true, data: [{ ticker: "AAA", price: 10 }], updated_at: AS_OF }) };
    },
    readPrices: async () => accountPrices("private-one"),
    writePrices: async () => {}
  });
  assert.equal(calls, 1, "an invalid percentage cache must not be served as fresh");
  assert.equal(result.report.cacheHit, false);
  assert.equal(result.prices.snapshots.at(-1).quotes.AAA.price, 10);
});

test("provider refresh ignores a cache whose bounded change implies an unsupported prior close", async () => {
  const clock = { now: Date.parse(AS_OF) + 250 };
  const shared = { value: {
    provider: "RapidAPI", fetchedAt: clock.now - 1000, asOf: AS_OF,
    quotes: { BAD: { price: 1, change: -100000000, asOf: AS_OF } }
  } };
  let calls = 0;
  const result = await marketData.refresh({
    env: { RAPIDAPI_NSE_KEY: API_KEY }, userId: "one", now: () => clock.now,
    cacheStore: { read: async () => shared.value, write: async value => { shared.value = value; } },
    fetchImpl: async () => {
      calls++;
      return { ok: true, status: 200, json: async () => ({ success: true, data: [{ ticker: "AAA", price: 10 }], updated_at: AS_OF }) };
    },
    readPrices: async () => accountPrices("private-one"),
    writePrices: async () => {}
  });
  assert.equal(calls, 1, "a bounded delta with an unsupported prior close must not be served from cache");
  assert.equal(result.report.cacheHit, false);
  assert.equal(result.prices.snapshots.at(-1).quotes.AAA.price, 10);
});

test("RapidAPI is preferred when configured and shares its public quote cache across accounts", async () => {
  const clock = { now: Date.parse(AS_OF) + 250 };
  const shared = { value: null, writes: 0 };
  const cacheStore = {
    read: async () => shared.value,
    write: async (cache) => { shared.value = cache; shared.writes++; }
  };
  const users = new Map([["one", accountPrices("private-one")], ["two", accountPrices("private-two")]]);
  const rapidFixture = {
    success: true,
    data: [
      { ticker: "PORT", price: "120.50", change: "0.25" },
      { ticker: "KPLC", price: "22.70", change: "-0.10" }
    ],
    meta: { lastUpdated: AS_OF },
    timestamp: AS_OF
  };
  let calls = 0;
  const fetchImpl = async (url, init) => {
    calls++;
    assert.equal(url, marketData.constants.RAPIDAPI_ENDPOINT);
    assert.equal(init.headers["X-RapidAPI-Key"], API_KEY);
    assert.equal(init.headers["X-RapidAPI-Host"], marketData.constants.RAPIDAPI_HOST);
    assert.equal(init.headers.authorization, undefined);
    return { ok: true, status: 200, json: async () => rapidFixture };
  };
  async function refresh(userId) {
    return marketData.refresh({
      env: { RAPIDAPI_NSE_KEY: API_KEY, MANSA_API_KEY: "not-selected" },
      userId,
      now: () => clock.now,
      cacheStore,
      fetchImpl,
      readPrices: async () => structuredClone(users.get(userId)),
      writePrices: async (prices) => users.set(userId, prices)
    });
  }

  assert.deepEqual(marketData.status({ RAPIDAPI_NSE_KEY: API_KEY, MANSA_API_KEY: "not-selected" }), {
    available: true,
    provider: "RapidAPI",
    exchange: "NSE",
    updateCadence: "on opening the dashboard and every 30 minutes while visible",
    cacheTtlSeconds: 1800,
    message: "RapidAPI NSE snapshots are available; they are not tick-by-tick prices."
  });
  const first = await refresh("one");
  const second = await refresh("two");
  assert.equal(calls, 1);
  assert.equal(shared.writes, 1);
  assert.equal(first.report.cacheHit, false);
  assert.equal(second.report.cacheHit, true);
  for (const result of [first, second]) {
    const snapshot = result.prices.snapshots.at(-1);
    assert.equal(snapshot.source, marketData.constants.RAPIDAPI_SOURCE);
    assert.equal(snapshot.label, "RapidAPI snapshot");
    assert.equal(snapshot.asOf, AS_OF);
    assert.equal(snapshot.quotes.PORT.price, 120.5);
  }
  assert.equal(shared.value.provider, "RapidAPI");
  assert.doesNotMatch(JSON.stringify(shared.value), /private-one|private-two|portfolio|userId/i);
});

test("MansaAPI refresh shares only public quotes and writes a timestamped snapshot per account", async () => {
  const clock = { now: Date.parse(AS_OF) + 250 };
  const shared = { value: null, writes: 0 };
  const cacheStore = {
    read: async () => shared.value,
    write: async (cache) => { shared.value = cache; shared.writes++; }
  };
  const firstAccount = accountPrices("private-one");
  firstAccount.snapshots.push({
    date: "2026-10-01",
    source: marketData.constants.SOURCE,
    quotes: { PORT: { price: 118 }, KPLC: { price: 21.9 } }
  });
  const users = new Map([["one", firstAccount], ["two", accountPrices("private-two")]]);
  let calls = 0;
  const fetchImpl = async (url, init) => {
    calls++;
    assert.equal(url, marketData.constants.ENDPOINT);
    assert.equal(new URL(url).searchParams.has("api_key"), false);
    assert.equal(init.headers.authorization, "Bearer " + API_KEY);
    return { ok: true, status: 200, json: async () => fixture };
  };
  async function refresh(userId) {
    return marketData.refresh({
      env: { MANSA_API_KEY: API_KEY },
      userId,
      now: () => clock.now,
      cacheStore,
      fetchImpl,
      readPrices: async () => structuredClone(users.get(userId)),
      writePrices: async (prices) => users.set(userId, prices)
    });
  }

  const first = await refresh("one");
  const second = await refresh("two");
  assert.equal(calls, 1, "second account must reuse the shared 30-minute cache");
  assert.equal(shared.writes, 1);
  assert.equal(first.report.cacheHit, false);
  assert.equal(second.report.cacheHit, true);
  assert.equal(first.report.asOf, AS_OF);
  assert.equal(first.report.cachedAt, new Date(clock.now).toISOString());
  assert.equal(first.prices.privateTag, "private-one");
  assert.equal(second.prices.privateTag, "private-two");
  assert.ok(first.prices.snapshots.some((item) => item.date === "2026-10-01"), "refresh preserves older snapshots for full history");
  for (const [id, prices] of users) {
    const snapshot = prices.snapshots.at(-1);
    assert.equal(snapshot.source, marketData.constants.SOURCE);
    assert.equal(snapshot.asOf, AS_OF);
    assert.equal(snapshot.timestamp, AS_OF);
    assert.equal(snapshot.cachedAt, first.report.cachedAt);
    assert.equal(snapshot.quotes.PORT.price, 120.5);
    assert.equal(snapshot.quotes.PORT.asOf, AS_OF);
    assert.equal(snapshot.privateTag, undefined, id);
  }
  const history = calc.valueSeries([
    { date: "2026-10-01", ticker: "PORT", side: "buy", qty: 1, price: 100, total: 100 }
  ], first.prices.snapshots);
  assert.equal(history.at(-1).asOf, AS_OF);
  assert.equal(history.at(-1).source, marketData.constants.SOURCE);
  assert.equal(history.at(-1).cachedAt, first.report.cachedAt);
  assert.deepEqual(Object.keys(shared.value).sort(), ["asOf", "fetchedAt", "provider", "quotes"]);
  assert.doesNotMatch(JSON.stringify(shared.value), /private-one|private-two|portfolio|userId/i);

  clock.now += marketData.constants.CACHE_TTL_MS + 1;
  await refresh("two");
  assert.equal(calls, 2, "the shared cache expires at the configured 30-minute boundary");
});

test("missing keys and upstream quota failures preserve saved snapshots", async () => {
  const previous = accountPrices("private");
  let writes = 0, requests = 0;
  const options = {
    readPrices: async () => structuredClone(previous),
    writePrices: async () => { writes++; },
    cacheStore: { read: async () => null, write: async () => {} },
    fetchImpl: async () => { requests++; return { ok: false, status: 429 }; }
  };
  await assert.rejects(marketData.refresh({ ...options, env: {} }), {
    status: 503, code: "MANSA_API_KEY_MISSING"
  });
  await assert.rejects(marketData.refresh({
    ...options, env: { MANSA_API_KEY: API_KEY }
  }), { status: 429, code: "MANSA_DAILY_QUOTA_EXCEEDED" });
  await assert.rejects(marketData.refresh({
    ...options,
    env: { MANSA_API_KEY: API_KEY },
    fetchImpl: async () => ({
      ok: true, status: 200,
      json: async () => ({ success: true, updated_at: "2026-10-13T10:30:00Z", data: [{ ticker: "PORT", price: "invalid" }] })
    })
  }), { status: 502, code: "MANSA_INVALID_RESPONSE" });
  assert.equal(requests, 1);
  assert.equal(writes, 0);
  assert.deepEqual(previous.snapshots.map((snapshot) => snapshot.date), ["2026-10-09"]);
});

test("D1 captures market sessions once and combines them with each tenant's private data", async (t) => {
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec("CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE user_dashboard_data (user_id TEXT, key TEXT, value TEXT, PRIMARY KEY (user_id, key))");
  const DB = {
    prepare(sql) {
      const statement = db.prepare(sql);
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        first() { return statement.get(...values) || null; },
        all() { return { results: statement.all(...values) }; },
        run() { return { meta: statement.run(...values) }; }
      };
    }
  };
  for (const id of ["one", "two"]) {
    db.prepare("INSERT INTO user_dashboard_data VALUES (?, 'prices', ?)").run(id, JSON.stringify(accountPrices(id)));
  }
  let clock = Date.parse(AS_OF), providerTime = AS_OF, calls = 0;
  const options = {
    env: { DB, MANSA_API_KEY: API_KEY }, now: () => clock,
    fetchImpl: async () => {
      calls++;
      return { ok: true, json: async () => ({ ...fixture, updated_at: providerTime }) };
    }
  };
  const accounts = await Promise.all(["one", "two"].map(userId => marketData.refresh({ ...options, userId })));
  assert.equal(calls, 1);
  assert.deepEqual(accounts.map(item => item.prices.privateTag), ["one", "two"]);
  assert.equal(accounts[0].prices.snapshots.at(-1).quotes.PORT.price, 120.5);
  clock += 86400000;
  providerTime = "2026-10-13T22:01:00.000Z"; // Already October 14 in Nairobi.
  await marketData.captureMarketDay(options);
  clock += 3600000;
  providerTime = "2026-10-13T21:01:00.000Z";
  await marketData.captureMarketDay(options);
  const saved = await marketData.withMarketHistory(options.env, accountPrices("one"));
  assert.deepEqual(saved.snapshots.map(item => item.date), ["2026-10-09", "2026-10-13", "2026-10-14"]);
  assert.equal(saved.snapshots.at(-1).asOf, "2026-10-13T22:01:00.000Z");
  assert.equal(JSON.parse(db.prepare("SELECT value FROM user_dashboard_data WHERE user_id = 'one'").get().value).snapshots.length, 1);
  clock += 86400000;
  await assert.rejects(marketData.captureMarketDay({ ...options, fetchImpl: async () => ({ ok: false, status: 429 }) }));
  assert.deepEqual(await marketData.withMarketHistory(options.env, accountPrices("one")), saved);
});

test("per-stock timestamps survive normalization when a feed contains mixed sessions", () => {
  const older = "2026-10-12T10:30:00.000Z";
  const mixed = { success: true, data: [
    { ticker: "AAA", price: 10, updated_at: older }, { ticker: "BBB", price: 20, updated_at: AS_OF }
  ] };
  for (const normalize of [marketData.normalizePayload, marketData.normalizeRapidApiPayload]) {
    const result = normalize(mixed);
    assert.equal(result.asOf, AS_OF);
    assert.equal(result.quotes.AAA.asOf, older);
  }
});

test("same-session quote revisions compare instants across UTC offsets", async () => {
  const date = "2026-10-13", source = "provider";
  const latest = { date, source, asOf: date + "T13:00:00Z", quotes: {} };
  const older = { date, source, asOf: date + "T15:00:00+03:00", quotes: {} };
  const env = { DB: { prepare: () => ({ all: () => ({ results: [{ value: JSON.stringify(older) }] }) }) } };
  const merged = await marketData.withMarketHistory(env, { snapshots: [latest] });
  assert.deepEqual(merged.snapshots, [latest]);
});
