/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/research/market.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const percent = (end, start) => (end / start - 1) * 100;
function timestamp(value) {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function sessions(snapshots) {
  const dates = new Map();
  for (const snapshot of snapshots) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.date) || !Object.keys(snapshot.quotes || {}).length) continue;
    const quotes = dates.get(snapshot.date) || new Map();
    dates.set(snapshot.date, quotes);
    for (const [symbol, q] of Object.entries(snapshot.quotes)) {
      if (!Number.isFinite(q?.price) || q.price <= 0) continue;
      const asOf = q.asOf || snapshot.asOf || snapshot.timestamp || snapshot.date;
      const ms = timestamp(asOf);
      if (ms === null || new Date(ms + 10800000).toISOString().slice(0, 10) !== snapshot.date) continue;
      const previous = quotes.get(symbol);
      const cached = timestamp(snapshot.cachedAt) ?? 0;
      if (!previous || ms > previous.ms || (ms === previous.ms && cached >= previous.cached)) {
        quotes.set(symbol, { price: q.price, asOf, source: snapshot.source || null, ms, cached });
      }
    }
  }
  return Array.from(dates, ([date, quotes]) => ({date, quotes})).sort((a,b) => a.date.localeCompare(b.date));
}

function changes(days) {
  const last = days.at(-1)?.quotes || new Map();
  const prior = days.at(-2)?.quotes || new Map();
  const rows = [];
  for (const [ticker, quote] of last) {
    const previous = prior.get(ticker);
    if (previous) rows.push({ticker, price: quote.price, changePct: percent(quote.price, previous.price)});
  }
  rows.sort((a,b) => b.changePct - a.changePct || a.ticker.localeCompare(b.ticker));
  return {rows, observedSymbols: new Set([...last.keys(), ...prior.keys()]).size, previousDate: days.at(-2)?.date ?? null};
}

function analyze(tool, days, input) {
  if (tool === "breadth" || tool === "movers") {
    const {rows, observedSymbols, previousDate} = changes(days);
    const coverage = {previousDate, paired: rows.length, observedSymbols};
    if (tool === "movers") return {...coverage, rows};
    const advances = rows.filter(row => row.changePct > 0).length;
    const declines = rows.filter(row => row.changePct < 0).length;
    return {...coverage, advances, declines, unchanged: rows.length - advances - declines,
      advancingPct: rows.length ? 100 * advances / rows.length : null};
  }
  const window = days.slice(-(input.periods + 1));
  const series = symbol => window.map(day => day.quotes.get(symbol)?.price ?? null);
  const a = series(input.ticker);
  const from = window[0]?.date ?? null;
  const coverage = {from, requestedIntervals: input.periods, observedIntervals: Math.max(0, a.length - 1),
    pricedObservations: a.filter(v => v !== null).length};
  if (a.length !== input.periods + 1) return {...coverage, status: "insufficient_history"};
  if (tool === "correlation") {
    const b = series(input.benchmark);
    const pairs = [];
    for (let i = 1; i < a.length; i++) {
      if ([a[i-1], a[i], b[i-1], b[i]].every(v => v !== null)) pairs.push([a[i]/a[i-1]-1, b[i]/b[i-1]-1]);
    }
    if (pairs.length < 5) return {...coverage, status: "insufficient_pairs", pairs: pairs.length};
    const mean = i => pairs.reduce((sum, pair) => sum + pair[i], 0)/pairs.length;
    const mx = mean(0), my = mean(1);
    let cross = 0, xx = 0, yy = 0;
    for (const [x,y] of pairs) { cross += (x-mx)*(y-my); xx += (x-mx)**2; yy += (y-my)**2; }
    const scale = Math.sqrt(xx*yy);
    return {...coverage, status: scale ? "ok" : "constant_series", pairs: pairs.length,
      correlation: scale ? Math.min(1, Math.max(-1, cross/scale)) : null};
  }
  if (a.includes(null)) return {...coverage, status: "missing_quotes"};
  const end = a.at(-1), changePct = percent(end,a[0]);
  if (tool === "momentum") return {...coverage, status:"ok", startPrice:a[0], endPrice:end, changePct};
  if (tool === "relative-strength") {
    const b = series(input.benchmark);
    if (b.includes(null)) return {...coverage, status:"missing_benchmark"};
    const benchmarkPct = percent(b.at(-1),b[0]);
    return {...coverage, status:"ok", changePct, benchmarkPct, excessPercentagePoints:changePct-benchmarkPct};
  }
  if (tool === "breakout") {
    const prior = a.slice(0,-1), high = Math.max(...prior), low = Math.min(...prior);
    return {...coverage, status:"ok", priorHigh:high, priorLow:low, price:end, signal:end>high?"above":end<low?"below":"inside"};
  }
  let peak = 0, maxLoss = 0, peakIndex = 0, start = 0, trough = 0;
  a.forEach((price,i) => {
    if (price > peak) { peak = price; peakIndex = i; }
    const loss = (peak-price)/peak;
    if (loss > maxLoss) { maxLoss = loss; start = peakIndex; trough = i; }
  });
  return {...coverage, status:"ok", maxDrawdownPct:100*maxLoss, peakDate:window[start].date,
    troughDate:window[trough].date, currentDrawdownPct:100*(peak-end)/peak};
}
module.exports = {sessions, analyze};
