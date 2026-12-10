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

  function snapshotsByDate(snapshots, include) {
    var byDate = {};
    snapshots.filter(function (snapshot) { return !include || include(snapshot); })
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

  return {
    snapshotsByDate: snapshotsByDate,
    filterSeriesByRange: filterSeriesByRange,
    snapshotProvenance: snapshotProvenance,
    statusText: statusText
  };
});
