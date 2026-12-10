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
const latest = prices.snapshots[prices.snapshots.length - 1];
const near = (a, b, tol = 0.006) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

test("positions at the 9 Oct close", () => {
  const { rows } = calc.buildPositions(portfolio.trades, latest.quotes);
  assert.deepEqual(rows.map((r) => r.ticker), ["PORT", "KPLC", "ABSA", "KPC", "UNGA"]);
  const port = rows[0];
  assert.equal(port.shares, 39);
  near(port.cost, 4727.89);
  near(port.val, 4641.0);
  near(port.avg, 121.2279, 0.001);
  const s = calc.summarize(rows, portfolio.account.cash, { exitFeePct: 1.6 });
  near(s.cost, 8982.58);
  near(s.gross, 8850.9);
  near(s.fees, 131.68);
  near(s.holdings, 8837.75);
  near(s.pl, -144.83);
  near(s.plPct, -1.6123, 0.001);
  near(s.plPre, -13.15);
  near(s.account, 11032.21);
  near(s.cashPct, 19.89, 0.01);
  near(s.breakevenPct, 3.30, 0.01);
});

test("30 Sep snapshot reproduces the screenshot values", () => {
  const snap = prices.snapshots.find((x) => x.date === "2026-09-30");
  const { rows } = calc.buildPositions(portfolio.trades, snap.quotes);
  const s = calc.summarize(rows, 0);
  near(s.holdings, 8676.24);
  near(s.pl, -306.34);
  near(s.plPct, -3.4104, 0.001);
});

test("waterfall adds up to the net loss", () => {
  const { rows } = calc.buildPositions(portfolio.trades, latest.quotes);
  const s = calc.summarize(rows, 0);
  const w = calc.waterfall(rows, s);
  near(w[0].value, -131.68);
  near(w[w.length - 1].end, s.pl);
  const price = w.filter((x) => x.kind === "price");
  near(calc.sum(price, (x) => x.value), s.plPre);
});

test("concentration", () => {
  const { rows } = calc.buildPositions(portfolio.trades, latest.quotes);
  const c = calc.concentration(rows);
  assert.equal(c.top.ticker, "PORT");
  near(c.top.weight, 52.52, 0.01);
  near(c.effective, 2.96, 0.02);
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

test("fee statistics", () => {
  const f = calc.feeStats(portfolio.trades);
  near(f.totalFees, 131.68);
  near(f.avgPct, 1.4878, 0.001);
  const sizes = calc.feeBySize(f.rows, 300, 1000);
  assert.equal(sizes.small.count, 2);
  near(sizes.small.pct, 2.664, 0.01);
  near(sizes.large.pct, 1.596, 0.01);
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

test("sensitivity grid", () => {
  const { rows } = calc.buildPositions(portfolio.trades, latest.quotes);
  const g = calc.sensitivity(rows, 2194.46, [-20, 0], [0, 10]);
  near(g.cells[0][0].delta, -928.2);
  near(g.cells[1][1].delta, 419.675, 0.01);
});

test("history series uses the trades held on each date", () => {
  const v = calc.valueSeries(portfolio.trades, prices.snapshots);
  assert.equal(v.length, 3);
  near(v[0].value, 8676.24);
  near(v[2].value, 8837.75);
  near(v[0].cost, 8982.58);
  const steps = calc.cumulativeBuys(portfolio.trades);
  assert.equal(steps.length, 4);
  near(steps[steps.length - 1].cum, 8982.58);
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
