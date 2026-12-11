/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/calc.test.js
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
const path = require("path");
const calc = require("../public/js/calc.js");

const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "public", "data", f), "utf8"));
const portfolio = read("portfolio.json");
const prices = read("prices.json");
const latest = prices.snapshots.find((snapshot) => snapshot.date === "2026-10-09");
const near = (a, b, tol = 0.006) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

test("positions at the 9 Oct close", () => {
  const { rows } = calc.buildPositions(portfolio.trades, latest.quotes);
  assert.deepEqual(rows.map((r) => r.ticker), ["PORT", "KPLC", "ABSA", "KPC", "UNGA"]);
  const port = rows[0];
  assert.equal(port.shares, 39);
  near(port.cost, 4727.80);
  near(port.val, 4641.0);
  near(port.avg, 121.2256, 0.001);
  const s = calc.summarize(rows, portfolio.account.cash, { exitFeePct: 1.6 });
  near(s.cost, 8997.65);
  near(s.gross, 8850.9);
  near(s.fees, 146.75);
  near(s.holdings, 8837.75);
  near(s.pl, -159.90);
  near(s.plPct, -1.7771, 0.001);
  near(s.plPre, -13.15);
  near(s.account, 11032.21);
  near(s.cashPct, 19.89, 0.01);
  near(s.breakevenPct, 3.46, 0.01);
});

test("characterization: empty, one-position quoted, and missing-quote portfolios", () => {
  const emptyRows = calc.buildPositions([], {}).rows;
  const emptySummary = calc.summarize(emptyRows, 25);
  assert.deepEqual(emptyRows, []);
  assert.equal(emptySummary.account, 25);
  assert.equal(emptySummary.holdings, 0);
  assert.equal(emptySummary.pl, 0);
  assert.equal(calc.concentration(emptyRows).top, null);

  const trade = [{ date: "2026-01-01", ticker: "AAA", side: "buy", qty: 10, price: 10, total: 102 }];
  const quotedRows = calc.buildPositions(trade, { AAA: { price: 12 } }).rows;
  const quotedSummary = calc.summarize(quotedRows, 25, { exitFeePct: 1.6 });
  assert.deepEqual(
    quotedRows.map(({ ticker, shares, cost, val, pl, estimated, px }) => ({ ticker, shares, cost, val, pl, estimated, px })),
    [{ ticker: "AAA", shares: 10, cost: 102, val: 120, pl: 18, estimated: false, px: 12 }]
  );
  assert.deepEqual(
    { account: quotedSummary.account, holdings: quotedSummary.holdings, cost: quotedSummary.cost, pl: quotedSummary.pl, fees: quotedSummary.fees, exitCost: quotedSummary.exitCost },
    { account: 145, holdings: 120, cost: 102, pl: 18, fees: 2, exitCost: 1.92 }
  );

  const missingRows = calc.buildPositions(trade, {}).rows;
  const missingSummary = calc.summarize(missingRows, 25, { exitFeePct: 1.6 });
  assert.deepEqual(
    missingRows.map(({ ticker, shares, cost, val, pl, estimated, px }) => ({ ticker, shares, cost, val, pl, estimated, px })),
    [{ ticker: "AAA", shares: 10, cost: 102, val: 100, pl: -2, estimated: true, px: 10 }]
  );
  assert.deepEqual(
    { account: missingSummary.account, holdings: missingSummary.holdings, pl: missingSummary.pl, exitCost: missingSummary.exitCost },
    { account: 125, holdings: 100, pl: -2, exitCost: 1.6 }
  );
});

test("30 Sep snapshot reproduces the screenshot values", () => {
  const snap = prices.snapshots.find((x) => x.date === "2026-09-30");
  const { rows } = calc.buildPositions(portfolio.trades, snap.quotes);
  const s = calc.summarize(rows, 0);
  near(s.holdings, 8676.24);
  near(s.pl, -321.41);
  near(s.plPct, -3.5722, 0.001);
});

test("waterfall adds up to the net loss", () => {
  const { rows } = calc.buildPositions(portfolio.trades, latest.quotes);
  const s = calc.summarize(rows, 0);
  const w = calc.waterfall(rows, s);
  near(w[0].value, -146.75);
  near(w[w.length - 1].end, s.pl);
  const price = w.filter((x) => x.kind === "price");
  near(calc.sum(price, (x) => x.value), s.plPre);
});

test("concentration", () => {
  const { rows } = calc.buildPositions(portfolio.trades, latest.quotes);
  const c = calc.concentration(rows);
  assert.equal(c.top.ticker, "PORT");
  near(c.top.weight, 52.51, 0.01);
  near(c.effective, 2.96, 0.02);
});

test("52-week range position is unavailable for invalid or out-of-range quotes", () => {
  assert.equal(calc.rangePosition(13.28, 9, 9.94), null);
  assert.equal(calc.rangePosition(8, 9, 9.94), null);
  assert.ok(Math.abs(calc.rangePosition(9.47, 9, 9.94) - 50) < 1e-10);
  assert.equal(calc.rangePosition(9, 9, 9.94), 0);
  assert.equal(calc.rangePosition(9.94, 9, 9.94), 100);
});

test("day change skips stale quotes", () => {
  const { rows } = calc.buildPositions(portfolio.trades, latest.quotes);
  const d = calc.dayChange(rows);
  near(d.value, 54.75);
  assert.deepEqual(d.excluded, ["KPLC"]);
});

test("sell impact walks the bid book", () => {
  const book = portfolio.orderBook;
  const r = calc.sellImpact(book.bids, 39, 119);
  near(r.proceeds, 4490.75);
  near(r.avg, 115.1474, 0.001);
  near(r.shortfall, 150.25);
  assert.equal(r.unfilled, 0);
  const big = calc.sellImpact(book.bids, 2000, 119);
  assert.equal(big.unfilled, 2000 - 945);
});

test("sell impact withholds estimates outside the safe currency range", () => {
  assert.deepEqual(calc.sellImpact([[1e308, 2]], 2, 1e308), { status: "numeric_out_of_range" });
  assert.deepEqual(calc.sellImpact([[5e13, 1], [5e13, 1]], 2, 1e14), { status: "numeric_out_of_range" });
});

test("fee statistics", () => {
  const f = calc.feeStats(portfolio.trades);
  near(f.totalFees, 146.75);
  near(f.avgPct, 1.6580, 0.001);
  const sizes = calc.feeBySize(f.rows, 300, 1000);
  assert.equal(sizes.small.count, 2);
  near(sizes.small.pct, 2.664, 0.01);
  near(sizes.large.pct, 1.592, 0.01);
});

test("fee-size bands use gross-weighted paid-fee rates", () => {
  const trades = [
    { date: "2026-01-01", ticker: "S1", qty: 10, price: 10, total: 101 },
    { date: "2026-01-02", ticker: "S2", qty: 20, price: 10, total: 204 },
    { date: "2026-01-03", ticker: "S3", qty: 25, price: 10, total: 250 },
    { date: "2026-01-04", ticker: "L1", qty: 100, price: 10, total: 1015 },
    { date: "2026-01-05", ticker: "L2", qty: 200, price: 10, total: 2020 },
    { date: "2026-01-06", ticker: "L3", qty: 200, price: 10, total: 1999 }
  ];
  const rows = calc.feeStats(trades).rows;
  const bands = calc.feeBySize(rows, 300, 1000);
  const halfCentBands = calc.feeBySize([...rows, { gross: 250, fee: 0.005, feePct: 0.002 }], 300, 1000);

  assert.deepEqual(bands.small, { count: 2, pct: 5 / 300 * 100, min: 1, max: 2 });
  assert.deepEqual(bands.large, { count: 2, pct: 35 / 3000 * 100, min: 1, max: 1.5 });
  assert.deepEqual(halfCentBands, bands);
});

test("dividend calendar finds KPLC payouts and the missed ABSA interim", () => {
  const { rows } = calc.buildPositions(portfolio.trades, latest.quotes);
  const cal = calc.dividendCalendar(rows, prices.stocks, portfolio.trades, "2026-10-09", 6, 5);
  const kplc = cal.upcoming.filter((u) => u.ticker === "KPLC");
  assert.equal(kplc.length, 2);
  near(calc.sum(kplc, (u) => u.net), 72.105, 0.01);
  assert.deepEqual(kplc.map((u) => u.payMonth), [4, 6]);
  assert.equal(cal.missed.length, 1);
  assert.equal(cal.missed[0].ticker, "ABSA");
  near(cal.missed[0].gross, 6.4);
});

test("scenarios", () => {
  const { rows } = calc.buildPositions(portfolio.trades, latest.quotes);
  const cal = calc.dividendCalendar(rows, prices.stocks, portfolio.trades, "2026-10-09", 6, 5);
  const a = portfolio.assumptions;
  const bear = calc.scenarioPath(rows, a.shocks.bear, 6, cal.upcoming, portfolio.account.cash);
  const bull = calc.scenarioPath(rows, a.shocks.bull, 6, cal.upcoming, portfolio.account.cash);
  near(bear[0].holdings, 8837.75);
  near(bear[6].holdings, 7386.93, 0.01);
  near(bull[6].holdings, 10001.97, 0.01);
  near(bear[6].account, bear[6].total + 2194.46);
});

test("scenario path linearly ramps the endpoint shock and includes dividends at pay month", () => {
  const path = calc.scenarioPath(
    [{ ticker: "TEST", shares: 2, px: 100 }],
    { TEST: -10 },
    2,
    [{ net: 9.5, payMonth: 2 }],
    30
  );

  assert.deepEqual(path.map(({ month, holdings, dividends, total, account }) => [month, holdings, dividends, total, account]), [
    [0, 200, 0, 200, 230],
    [1, 190, 0, 190, 220],
    [2, 180, 9.5, 189.5, 219.5]
  ]);
});

test("zero-month scenario returns baseline and invalid horizons are rejected", () => {
  const rows = [{ ticker: "TEST", shares: 2, px: 100 }];
  const events = [{ net: 9.5, payMonth: 0 }];
  assert.deepEqual(calc.scenarioPath(rows, { TEST: -10 }, 0, events, 30), [
    { month: 0, holdings: 200, dividends: 9.5, total: 209.5, account: 239.5 }
  ]);
  for (const invalidMonths of [-1, 1.5, NaN, Infinity]) {
    assert.deepEqual(calc.scenarioPath(rows, { TEST: -10 }, invalidMonths, events, 30), []);
  }
});

test("sensitivity grid", () => {
  const { rows } = calc.buildPositions(portfolio.trades, latest.quotes);
  const g = calc.sensitivity(rows, 2194.46, [-20, 0], [0, 10]);
  near(g.cells[0][0].delta, -928.2);
  near(g.cells[1][1].delta, 419.675, 0.01);
});

test("history series uses the trades held on each date", () => {
  const v = calc.valueSeries(portfolio.trades, prices.snapshots);
  assert.deepEqual(v.map(point => point.date), ["2026-09-30", "2026-10-06", "2026-11-02"]);
  near(v[0].value, 8676.24);
  near(v[2].value, 8739.70);
  near(v[0].cost, 8997.65);
  const steps = calc.cumulativeBuys(portfolio.trades);
  assert.equal(steps.length, 4);
  near(steps[steps.length - 1].cum, 8997.65);
});

test("MansaAPI value history excludes manual snapshots and values each date's held shares", () => {
  const trades = [
    { date: "2026-10-01", ticker: "PORT", side: "buy", qty: 2, price: 100, total: 202 },
    { date: "2026-10-03", ticker: "PORT", side: "buy", qty: 1, price: 110, total: 111 }
  ];
  const source = "MansaAPI Nairobi Securities Exchange";
  const snapshots = [
    { date: "2026-10-02", source: "ZiiDi screenshot", quotes: { PORT: { price: 105 } } },
    { date: "2026-10-02", source, asOf: "2026-10-02T10:30:00Z", quotes: { PORT: { price: 106, asOf: "2026-10-02T10:30:00Z" } } },
    { date: "2026-10-04", source, asOf: "2026-10-04T10:30:00Z", quotes: { PORT: { price: 120, asOf: "2026-10-04T10:30:00Z" } } }
  ];
  const series = calc.valueSeries(trades, snapshots, source);
  assert.deepEqual(series.map((point) => point.source), [source, source]);
  assert.deepEqual(series.map((point) => point.date), ["2026-10-02", "2026-10-04"]);
  near(series[0].value, 212);
  near(series[0].cost, 202);
  near(series[1].value, 360);
  near(series[1].cost, 313);
});

test("MansaAPI value history omits dates missing a held-stock quote", () => {
  const trades = [
    { date: "2026-10-01", ticker: "PORT", side: "buy", qty: 2, price: 100, total: 202 },
    { date: "2026-10-01", ticker: "KPC", side: "buy", qty: 3, price: 8, total: 25 }
  ];
  const source = "MansaAPI Nairobi Securities Exchange";
  const snapshots = [
    { date: "2026-10-02", source, quotes: { PORT: { price: 105 } } }
  ];
  assert.deepEqual(calc.valueSeries(trades, snapshots, source), []);
});

test("2 Nov screenshot snapshot matches the recorded holdings and valuation", () => {
  const snapshot = prices.snapshots[prices.snapshots.length - 1];
  assert.equal(snapshot.date, "2026-11-02");
  assert.equal(snapshot.source, "ZiiDi Trader screenshots");
  const { rows } = calc.buildPositions(portfolio.trades, snapshot.quotes);
  assert.deepEqual(rows.map((row) => [row.ticker, row.shares]), [
    ["PORT", 39], ["KPLC", 69], ["KPC", 100], ["ABSA", 32], ["UNGA", 17]
  ]);
  const summary = calc.summarize(rows, portfolio.account.cash, { exitFeePct: 1.6 });
  near(summary.holdings, 8739.70);
  near(summary.cost, 8997.65);
  near(summary.pl, -257.95);
});

test("sells use average cost and realise P/L", () => {
  const trades = [
    { date: "2026-01-01", ticker: "AAA", side: "buy", qty: 100, price: 10, total: 1020 },
    { date: "2026-02-01", ticker: "AAA", side: "sell", qty: 40, price: 12, total: 470 }
  ];
  const { rows, realized } = calc.buildPositions(trades, { AAA: { price: 11 } });
  assert.equal(rows[0].shares, 60);
  near(rows[0].cost, 612);
  near(realized, 470 - 408);
  near(rows[0].val, 660);
});

test("date helpers", () => {
  assert.equal(calc.addMonths("2026-10-09", 6), "2027-04-09");
  assert.equal(calc.addMonths("2026-08-31", 1), "2026-09-30");
  assert.equal(calc.addYears("2025-12-03", 1), "2026-12-03");
});

test("daily holdings use the dated ledger, exclude stale quotes and preserve zero and gaps", () => {
  const observations = [
    ["2026-11-13", 10], ["2026-11-16", 12], ["2026-11-17", 13, "2026-11-16"],
    ["2026-11-18", 9], ["2026-11-19", 11], ["2026-11-20", 10]
  ].map(([date, price, asOf]) => ({ date, quotes: { ABC: { price, asOf: asOf || date } } }));
  const trades = [
    { date: "2026-11-16", side: "buy", qty: 2, ticker: "ABC" },
    { date: "2026-11-13", side: "buy", qty: 10, ticker: "ABC" },
    { date: "2026-11-19", side: "sell", qty: 12, ticker: "ABC" },
    { date: "2026-11-20", side: "buy", qty: 1, ticker: "ABC" }
  ];
  const rows = calc.dailyComparisons(trades, observations);
  assert.deepEqual(rows.map(row => row.value), [100, 144, null, 108, 0, 10]);
  assert.deepEqual(rows.map(row => row.delta), [null, 44, null, null, -108, 10]);
  assert.deepEqual(rows.map(row => row.percent), [null, 44, null, null, -100, null]);
  assert.equal(rows[1].previousDate, "2026-11-13");
  assert.equal(calc.dailyComparisons([], observations, "ABC")[1].delta, 2);
  assert.ok(calc.dailyComparisons(trades, observations, "MISSING").every(row => row.value === null));
});

test("value series rejects invalid and cross-session marks, using Nairobi dates", () => {
  const trades = [{ ticker: "ABC", date: "2026-01-01", qty: 10, price: 10, total: 100 }];
  const snapshots = [
    { date: "2026-01-01", quotes: { ABC: { price: 10 } } },
    { date: "2026-01-02", quotes: { ABC: { price: 12, asOf: "2026-01-01T10:00:00Z" } } },
    { date: "2026-01-03", quotes: { ABC: { price: 13, asOf: "2026-01-02T22:00:00Z" } } },
    { date: "2026-01-04", quotes: { ABC: { price: 14, asOf: "invalid" } } },
    { date: "2026-01-05", quotes: { ABC: { price: 0 } } }
  ];
  assert.deepEqual(calc.valueSeries(trades, snapshots).map(({ date, value }) => [date, value]), [
    ["2026-01-01", 100], ["2026-01-03", 130]
  ]);
});
