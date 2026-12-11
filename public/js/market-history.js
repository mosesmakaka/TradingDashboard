/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : public/js/market-history.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
/*
 * market-history.js: snapshot history and provenance for stored price history.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) { module.exports = api; }
  else { root.NSE = root.NSE || {}; root.NSE.marketHistory = api; }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  // Match the existing maximum accepted trade and research quote. This is a
  // product-supported numeric ceiling, not an NSE-issued instrument limit.
  var MAX_SUPPORTED_QUOTE_PRICE = 100000000;

  function supportedQuote(quote) {
    return !!quote && Number.isFinite(quote.price) && quote.price > 0 && quote.price <= MAX_SUPPORTED_QUOTE_PRICE;
  }

  function snapshotsByDate(snapshots, include) {
    var byDate = {};
    snapshots.map(function (snapshot) {
      var quotes = {};
      Object.keys(snapshot.quotes || {}).forEach(function (ticker) {
        var quote = snapshot.quotes[ticker];
        if (supportedQuote(quote)) { quotes[ticker] = quote; }
      });
      return Object.assign({}, snapshot, { quotes: quotes });
    }).filter(function (snapshot) { return !include || include(snapshot); })
      .slice()
      .sort(function (a, b) {
        if (a.date !== b.date) { return a.date < b.date ? -1 : 1; }
        var aTime = Date.parse(a.asOf || a.timestamp || "") || 0;
        var bTime = Date.parse(b.asOf || b.timestamp || "") || 0;
        return aTime - bTime;
      })
      .forEach(function (snapshot) {
        var previous = byDate[snapshot.date];
        var currentTime = Date.parse(snapshot.asOf || snapshot.timestamp || "") || 0;
        var previousTime = previous ? Date.parse(previous.asOf || previous.timestamp || "") || 0 : -1;
        if (!previous || currentTime >= previousTime) { byDate[snapshot.date] = snapshot; }
      });
    return Object.keys(byDate).sort().map(function (date) { return byDate[date]; });
  }

  function filterSeriesByRange(series, range) {
    var monthsByRange = { "1m": 1, "3m": 3, "6m": 6, "1y": 12 };
    var months = monthsByRange[range];
    if (!months || !series.length) { return series.slice(); }

    var latest = String(series[series.length - 1].date).slice(0, 10).split("-").map(Number);
    var monthIndex = latest[0] * 12 + latest[1] - 1 - months;
    var year = Math.floor(monthIndex / 12);
    var month = monthIndex - year * 12 + 1;
    var lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    var day = Math.min(latest[2], lastDay);
    var cutoff = year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
    return series.filter(function (point) { return point.date >= cutoff; });
  }

  function snapshotProvenance(snapshot, provider) {
    var date = snapshot.asOf || snapshot.timestamp || snapshot.date || "As-of date not recorded";
    var snapshotDate = String(snapshot.date || date).slice(0, 10);
    var stale = [];
    Object.keys(snapshot.quotes || {}).forEach(function (ticker) {
      var quote = snapshot.quotes[ticker], quoteDate = quote.asOf || snapshot.asOf || snapshot.date;
      var quoteDay = quoteDate ? String(quoteDate).slice(0, 10) : "";
      if (quoteDay && snapshotDate && quoteDay < snapshotDate) {
        stale.push({ ticker: ticker, asOf: quoteDate });
      }
    });
    return {
      asOf: date,
      source: snapshot.source || "Source not recorded",
      cachedAt: snapshot.cachedAt || null,
      cacheTtlSeconds: snapshot.cacheTtlSeconds || null,
      stale: stale,
      providerAvailable: !!(provider && provider.available)
    };
  }

  function statusText(snapshot, provider) {
    var provenance = snapshotProvenance(snapshot, provider);
    var snapshotDate = snapshot.date || provenance.asOf;
    var text = "Latest stored snapshot: " + snapshotDate + " · " + provenance.source + ". Provider timestamp: " + provenance.asOf + ". ";
    if (provenance.cachedAt) {
      text += "Shared quote cache fetched at " + provenance.cachedAt + " (30-minute cache window). ";
    }
    if (provenance.stale.length) {
      text += provenance.stale.map(function (quote) {
        return quote.ticker + " quote dated " + quote.asOf;
      }).join("; ") + ". ";
    }
    return text + (provenance.providerAvailable
      ? "NSE quote refresh is available; quotes are cached here for up to 30 minutes and are not tick-by-tick data."
      : "NSE quote refresh is not configured; this is stored snapshot data, not live.");
  }

  function timestamp(value) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }

  function observedSessions(snapshots) {
    const dates = new Map();
    for (const snapshot of snapshots) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.date) || !Object.keys(snapshot.quotes || {}).length) continue;
      const quotes = dates.get(snapshot.date) || new Map();
      dates.set(snapshot.date, quotes);
      for (const [symbol, q] of Object.entries(snapshot.quotes)) {
        // Keep finite extreme observations here so research tools can explicitly
        // report numeric_out_of_range instead of disguising them as missing data.
        if (!Number.isFinite(q?.price) || q.price <= 0) continue;
        const asOf = q.asOf || snapshot.asOf || snapshot.timestamp || snapshot.date;
        const quoteSource = typeof q.source === "string" && q.source.trim() ? q.source.trim() : null;
        const snapshotSource = typeof snapshot.source === "string" && snapshot.source.trim() ? snapshot.source.trim() : null;
        const ms = timestamp(asOf);
        if (ms === null || new Date(ms + 10800000).toISOString().slice(0, 10) !== snapshot.date) continue;
        const previous = quotes.get(symbol);
        const cached = timestamp(snapshot.cachedAt) ?? 0;
        if (!previous || ms > previous.ms || (ms === previous.ms && cached >= previous.cached)) {
          quotes.set(symbol, { price: q.price, asOf, source: quoteSource || snapshotSource, ms, cached });
        }
      }
    }
    return Array.from(dates, ([date, quotes]) => ({date, quotes})).sort((a,b) => a.date.localeCompare(b.date));
  }

  function radar(snapshots, references) {
    const days = observedSessions(snapshots).slice(-22);
    const latest = days.at(-1);
    const prior = days.at(-2);
    const byTicker = new Set([...(latest?.quotes.keys() || []), ...(prior?.quotes.keys() || [])]);
    const median = values => {
      const sorted = values.slice().sort((a,b) => a-b);
      const middle = Math.floor(sorted.length / 2);
      if (sorted.length % 2) return sorted[middle];
      const lower = sorted[middle-1], upper = sorted[middle];
      const difference = upper - lower;
      return Number.isFinite(difference) ? lower + difference / 2 : lower / 2 + upper / 2;
    };
    const changes = (a,b) => {
      const move = (a.price / b.price - 1) * 100;
      return Number.isFinite(move) ? move : null;
    };
    const rows = [];
    for (const ticker of byTicker) {
      const quote = latest?.quotes.get(ticker);
      const previous = prior?.quotes.get(ticker);
      if (!quote || !previous || quote.source !== previous.source) continue;
      const changePct = changes(quote, previous);
      if (changePct === null) continue;
      const baseline = [];
      for (let i = 1; i < days.length - 1; i++) {
        const left = days[i-1].quotes.get(ticker);
        const right = days[i].quotes.get(ticker);
        if (!left || !right || left.source !== quote.source || right.source !== quote.source) continue;
        const move = changes(right,left);
        if (move !== null) baseline.push(move);
      }
      const center = baseline.length >= 10 ? median(baseline) : null;
      const mad = center === null ? null : median(baseline.map(value => Math.abs(value - center)));
      const score = quote.source && mad > 0 ? 0.67448975 * (changePct-center) / mad : null;
      const anomalyStatus = !quote.source ? "missing_source" : baseline.length < 10 ? "insufficient_baseline" :
        mad === 0 ? "constant_baseline" : !Number.isFinite(score) ? "numeric_out_of_range" : "available";
      const anomalyScore = anomalyStatus === "available" ? score : null;
      rows.push({ticker, sector: typeof references?.[ticker]?.sector === "string" ? references[ticker].sector : null,
        price: quote.price, changePct, asOf: quote.asOf, previousAsOf: previous.asOf, source: quote.source,
        baselineCount: baseline.length, anomalyStatus, anomalyScore,
        unusual: anomalyScore !== null && Math.abs(anomalyScore) >= 3.5});
    }
    rows.sort((a,b) => Number(b.unusual)-Number(a.unusual) || Math.abs(b.changePct)-Math.abs(a.changePct) || a.ticker.localeCompare(b.ticker));
    const quoteDate = latest?.date ?? null;
    return {quoteDate, previousDate: prior?.date ?? null, observedSymbols: byTicker.size, paired: rows.length,
      capabilities: alphaCapabilities,
      status: [...(latest?.quotes.values() || [])].some(quote => quote.source === "Synthetic demonstration quotes") ? "sample" :
        rows.length === 0 ? "incomplete" :
        rows.length < byTicker.size || rows.some(row => !row.source) ? "incomplete" : "available", rows};
  }

  function parseScreen(query) {
    if (typeof query !== "string" || !query.trim() || query.length > 180) throw Error("Enter up to 180 characters of screening criteria.");
    const clauses = query.trim().match(/(?:[^"\s]+|"[^"]*")+/g);
    if (!clauses || clauses.join(" ").replace(/\s+/g," ") !== query.trim().replace(/\s+/g," ")) throw Error("Check your quotation marks.");
    const groups = [[]];
    for (const token of clauses) {
      if (token.toLowerCase() === "and") groups.push([]);
      else groups.at(-1).push(token);
    }
    if (groups.length > 4) throw Error("Use up to four filters joined by and.");
    return groups.map(tokens => {
      const clause = tokens.join(" ");
      if (/^unusual moves?$/i.test(clause)) return {field:"unusual", operator:"is", value:true};
      const sector = /^sector "([^"]{1,60})"$/i.exec(clause);
      if (sector) return {field:"sector", operator:"is", value:sector[1]};
      const match = /^(price|gain|loss|absolute move) (above|below) (\d+(?:\.\d{1,4})?)\s*(KES|%)$/i.exec(clause);
      if (!match) throw Error('Use price above 20 KES, gain above 2%, loss above 2%, absolute move above 2%, unusual moves, or sector "Banking".');
      const [,field,operator,number,unit] = match.map(token => token.toLowerCase());
      const value = Number(number);
      if ((field === "price") !== (unit === "kes") || value > 1e8) throw Error("Use KES for price and % for moves.");
      return {field, operator, value};
    });
  }

  function screenRadar(report, query) {
    const filters = parseScreen(query);
    const rows = report.rows.filter(row => filters.every(({field,operator,value}) => {
      if (field === "unusual") return row.unusual;
      if (field === "sector") return row.sector?.toLowerCase() === value.toLowerCase();
      if ((field === "gain" && row.changePct <= 0) || (field === "loss" && row.changePct >= 0)) return false;
      const observed = field === "price" ? row.price : Math.abs(row.changePct);
      return operator === "above" ? observed > value : observed < value;
    }));
    return {filters, rows};
  }

  const alphaCapabilities = [
    {id:"equity-quotes", status:"delayed", note:"Dated, saved observations. Coverage varies by symbol and session."},
    {id:"fundamentals", status:"incomplete", note:"No verified point-in-time company statement series connected."},
    {id:"corporate-actions", status:"incomplete", note:"Manual ledger entries exist. Screening prices lack verified corporate-action adjustments."},
    {id:"historical-fx", status:"incomplete", note:"A dated FX reference may exist. Historical attribution needs a point-in-time series."},
    {id:"execution-depth", status:"externally_restricted", note:"Saved order-book snapshots only. A licensed continuous feed is required for execution replay."},
    {id:"non-equity-markets", status:"unsupported", note:"No structured Treasury, fund or macroeconomic feeds connected."}
  ];

  return {
    radar, screenRadar, parseScreen, alphaCapabilities,
    observedSessions: observedSessions,
    snapshotsByDate: snapshotsByDate,
    MAX_SUPPORTED_QUOTE_PRICE: MAX_SUPPORTED_QUOTE_PRICE,
    filterSeriesByRange: filterSeriesByRange,
    snapshotProvenance: snapshotProvenance,
    statusText: statusText
  };
});
