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

const percent = (end, start) => {
  const changePct = (end / start - 1) * 100;
  return Number.isFinite(changePct) ? changePct : null;
};
const { observedSessions: sessions } = require("../../public/js/market-history.js");

function changes(days) {
  const last = days.at(-1)?.quotes || new Map();
  const prior = days.at(-2)?.quotes || new Map();
  const rows = [], sourcePairs = [];
  let invalidMoves = 0;
  for (const [ticker, quote] of last) {
    const previous = prior.get(ticker);
    if (!previous) continue;
    sourcePairs.push({ticker, quotes:[previous, quote]});
    const changePct = percent(quote.price, previous.price);
    if (changePct === null) { invalidMoves++; continue; }
    rows.push({ticker, price: quote.price, changePct});
  }
  rows.sort((a,b) => b.changePct - a.changePct || a.ticker.localeCompare(b.ticker));
  return {rows, sourcePairs, invalidMoves, observedSymbols: new Set([...last.keys(), ...prior.keys()]).size, previousDate: days.at(-2)?.date ?? null};
}

function summarizeSources(entries, requireSharedSource = false) {
  const sourceCoverage = entries.map(({ticker, quotes}) => {
    const observations = [...new Set(quotes)];
    return {ticker,
      sources:[...new Set(observations.map(quote => quote.source).filter(Boolean))].sort(),
      unattributedObservations:observations.filter(quote => !quote.source).length};
  }).sort((a,b) => a.ticker.localeCompare(b.ticker));
  const sources = [...new Set(sourceCoverage.flatMap(entry => entry.sources))].sort();
  const unattributedObservations = sourceCoverage.reduce((sum,entry) => sum + entry.unattributedObservations,0);
  const sourceHandoff = sourceCoverage.some(entry => entry.sources.length > 1)
    || (requireSharedSource && sources.length > 1);
  return {sources, sourceCoverage, status:sourceHandoff ? "mixed_sources" :
    unattributedObservations ? "source_unavailable" : sources.length ? "consistent" : "no_data"};
}

function sourceCoverage(tool, days, input) {
  if (tool === "breadth" || tool === "movers") return summarizeSources(changes(days).sourcePairs);
  const window = days.slice(-(input.periods + 1));
  const quoteSeries = symbol => window.map(day => day.quotes.get(symbol) || null);
  if (tool === "correlation") {
    const groups = {[input.ticker]:[], [input.benchmark]:[]};
    const a = quoteSeries(input.ticker), b = quoteSeries(input.benchmark);
    for (let i=1; i<a.length; i++) {
      if (![a[i-1],a[i],b[i-1],b[i]].every(Boolean)) continue;
      groups[input.ticker].push(a[i-1],a[i]);
      groups[input.benchmark].push(b[i-1],b[i]);
    }
    return summarizeSources(Object.entries(groups).map(([ticker,quotes]) => ({ticker,quotes})),true);
  }
  const symbols = [...new Set([input.ticker,input.benchmark].filter(Boolean))];
  return summarizeSources(symbols.map(ticker => ({ticker,quotes:quoteSeries(ticker).filter(Boolean)})),tool === "relative-strength");
}

function sourceFailure(coverage) {
  return ["mixed_sources","source_unavailable"].includes(coverage.status)
    ? {status:coverage.status, sourceCoverage:coverage.sourceCoverage} : null;
}

function analyze(tool, days, input, provenance = sourceCoverage(tool,days,input)) {
  if (tool === "breadth" || tool === "movers") {
    const {rows, invalidMoves, observedSymbols, previousDate} = changes(days);
    const coverage = {previousDate, paired: rows.length, observedSymbols, invalidMoves};
    const sourceError = sourceFailure(provenance);
    if (sourceError) return {...coverage,...sourceError};
    const status = invalidMoves ? {status: "partial_numeric_coverage"} : {};
    if (tool === "movers") return {...coverage, ...status, rows};
    const advances = rows.filter(row => row.changePct > 0).length;
    const declines = rows.filter(row => row.changePct < 0).length;
    return {...coverage, advances, declines, unchanged: rows.length - advances - declines,
      advancingPct: rows.length ? 100 * advances / rows.length : null, ...status};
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
      if (![a[i-1], a[i], b[i-1], b[i]].every(v => v !== null)) continue;
      const x = percent(a[i], a[i-1]);
      const y = percent(b[i], b[i-1]);
      if (x === null || y === null) return {...coverage, status: "numeric_out_of_range", pairs: pairs.length};
      pairs.push([x, y]);
    }
    if (pairs.length < 5) return {...coverage, status: "insufficient_pairs", pairs: pairs.length};
    const sourceError = sourceFailure(provenance);
    if (sourceError) return {...coverage,...sourceError,pairs:pairs.length};
    const xScale = Math.max(...pairs.map(pair => Math.abs(pair[0])));
    const yScale = Math.max(...pairs.map(pair => Math.abs(pair[1])));
    if (!xScale || !yScale) return {...coverage, status: "constant_series", pairs: pairs.length, correlation: null};
    const scaled = pairs.map(([x, y]) => [x / xScale, y / yScale]);
    const mean = i => scaled.reduce((sum, pair) => sum + pair[i], 0)/scaled.length;
    const mx = mean(0), my = mean(1);
    let cross = 0, xx = 0, yy = 0;
    for (const [x,y] of scaled) { cross += (x-mx)*(y-my); xx += (x-mx)**2; yy += (y-my)**2; }
    const scale = Math.sqrt(xx*yy);
    if (!scale) return {...coverage, status: "constant_series", pairs: pairs.length, correlation: null};
    const correlation = cross / scale;
    return Number.isFinite(correlation)
      ? {...coverage, status: "ok", pairs: pairs.length, correlation: Math.min(1, Math.max(-1, correlation))}
      : {...coverage, status: "numeric_out_of_range", pairs: pairs.length};
  }
  if (a.includes(null)) return {...coverage, status: "missing_quotes"};
  if (tool === "relative-strength") {
    const b = series(input.benchmark);
    if (b.includes(null)) return {...coverage, status:"missing_benchmark"};
  }
  const sourceError = sourceFailure(provenance);
  if (sourceError) return {...coverage,...sourceError};
  const end = a.at(-1), changePct = percent(end,a[0]);
  if (tool === "momentum") return changePct === null
    ? {...coverage, status:"numeric_out_of_range"}
    : {...coverage, status:"ok", startPrice:a[0], endPrice:end, changePct};
  if (tool === "relative-strength") {
    const b = series(input.benchmark);
    const benchmarkPct = percent(b.at(-1),b[0]);
    const excessPercentagePoints = changePct === null || benchmarkPct === null ? null : changePct - benchmarkPct;
    return !Number.isFinite(excessPercentagePoints)
      ? {...coverage, status:"numeric_out_of_range"}
      : {...coverage, status:"ok", changePct, benchmarkPct, excessPercentagePoints};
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
module.exports = {sessions, analyze, sourceCoverage};
