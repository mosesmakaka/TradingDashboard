/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : docs/engineering/investigations/TD-P03/experiments/history-scaling.cjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");
const calc = require("../../../../../public/js/calc");

const symbols = Array.from({ length: 10 }, (_, i) => "T" + i);
const start = Date.UTC(2026, 0, 1);
const dateAt = day => new Date(start + day * 86_400_000).toISOString().slice(0, 10);

function data(tradeCount, snapshotCount) {
  const trades = Array.from({ length: tradeCount }, (_, i) => ({
    date: dateAt(i % 30 - 29), ticker: symbols[i % symbols.length],
    side: "buy", qty: 1, price: 100, total: 100
  })).reverse();
  const snapshots = Array.from({ length: snapshotCount }, (_, i) => {
    const date = dateAt(i);
    const quotes = Object.fromEntries(symbols.map((ticker, j) => [
      ticker, { price: 100 + i + j, asOf: date + "T10:00:00Z" }
    ]));
    return { date, source: "synthetic", quotes };
  });
  return { trades, snapshots };
}

function measure(run, samples, batchSize) {
  const start = performance.now();
  for (let i = 0; i < batchSize; i++) run();
  samples.push((performance.now() - start) / batchSize);
}

function median(samples) {
  return Number(samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)].toFixed(3));
}

for (const tradeCount of [250, 2500]) {
  for (const snapshotCount of [30, 90]) {
    const { trades, snapshots } = data(tradeCount, snapshotCount);
    const history = () => calc.valueSeries(trades, snapshots, "synthetic");
    const comparison = () => calc.dailyComparisons(trades, snapshots);
    const expected = snapshots.map((snapshot, i) => ({
      date: snapshot.date, value: tradeCount * (100 + i) + (tradeCount / symbols.length) * 45
    }));
    for (const run of [history, comparison]) {
      assert.deepEqual(run().map(({ date, value }) => ({ date, value })), expected);
      for (let i = 0; i < 10; i++) run();
    }
    const a = [], b = [];
    for (let i = 0; i < 21; i++) {
      if (i % 2 === 0) {
        measure(history, a, 5);
        measure(comparison, b, 5);
      } else {
        measure(comparison, b, 5);
        measure(history, a, 5);
      }
    }
    console.log(JSON.stringify({ tradeCount, snapshotCount, valueSeriesMs: median(a), dailyComparisonsMs: median(b) }));
  }
}
