/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : docs/engineering/investigations/TD-P02/evidence/measure-calculations.cjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { performance } = require("node:perf_hooks");

const root = path.resolve(__dirname, "../../../../..");
const calc = require(path.join(root, "public/js/calc.js"));
const ledger = require(path.join(root, "scripts/performance-ledger.js"));
const source = "MansaAPI Nairobi Securities Exchange";
const ctx = vm.createContext({});
for (const file of ["public/js/calc.js", "public/js/market-history.js", "ios/ZiidiAssist/DashboardAdapter.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), ctx, { filename: file });
}

function date(i) {
  return new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10);
}

function fixture(symbols, tradeCount, snapshotCount) {
  const keys = Array.from({ length: symbols }, (_, i) => "T" + i);
  const trades = Array.from({ length: tradeCount }, (_, i) => ({
    date: date(1 + i % (snapshotCount - 1)), ticker: keys[i % symbols],
    side: "buy", qty: 1, price: 10, total: 10.1
  }));
  const snapshots = Array.from({ length: snapshotCount }, (_, i) => ({
    date: date(i), source,
    quotes: Object.fromEntries(keys.map(ticker => [ticker, { price: 10 + i / 100, asOf: date(i) }]))
  }));
  const portfolio = { account: { cash: 100000, currency: "KES" }, trades };
  ledger.append(portfolio, { id: "opening", type: "opening", date: date(0), cashMinor: 10000000, holdings: {} });
  return { portfolio, prices: { snapshots, stocks: {} } };
}

function measure(run) {
  for (let i = 0; i < 10; i++) run();
  const times = Array.from({ length: 60 }, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  }).sort((a, b) => a - b);
  return [0.5, 0.95].map(p => Number(times[Math.ceil(p * times.length) - 1].toFixed(3)));
}

console.log(process.version, process.platform, process.arch);
for (const workload of [[8, 120, 30], [40, 1200, 90]]) {
  const { portfolio, prices } = fixture(...workload);
  const { trades } = portfolio;
  const { snapshots } = prices;
  const encoded = [JSON.stringify(portfolio), JSON.stringify(prices)];
  console.log(JSON.stringify({
    workload,
    positions: measure(() => calc.buildPositions(trades, snapshots.at(-1).quotes)),
    dailyComparisons: measure(() => calc.dailyComparisons(trades, snapshots)),
    valueSeries: measure(() => calc.valueSeries(trades, snapshots)),
    adapter: measure(() => ctx.dashboardModel(...encoded)),
    ledger: measure(() => ledger.performance(portfolio, prices, snapshots[0].date, snapshots.at(-1).date))
  }));
}
