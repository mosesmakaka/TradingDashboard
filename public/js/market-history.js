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
 * market-history.js: period selection and provenance for stored price history.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) { module.exports = api; }
  else { root.NSE = root.NSE || {}; root.NSE.marketHistory = api; }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var PERIODS = { "7d": 7, "30d": 30, all: null };

  function filterSeries(series, period) {
    if (!Object.prototype.hasOwnProperty.call(PERIODS, period)) { return series.slice(); }
    var days = PERIODS[period];
    if (days === undefined || days === null || !series.length) { return series.slice(); }
    var last = series.reduce(function (latest, point) {
      return point.date > latest ? point.date : latest;
    }, series[0].date);
    var end = Date.parse(last + "T00:00:00Z");
    if (!isFinite(end)) { return series.slice(); }
    var cutoff = new Date(end - days * 864e5).toISOString().slice(0, 10);
    return series.filter(function (point) { return point.date >= cutoff && point.date <= last; });
  }

  function bindPeriodButtons(host, onSelect) {
    host.addEventListener("click", function (event) {
      var button = event.target;
      while (button && button !== host && !(button.getAttribute && button.getAttribute("data-period"))) {
        button = button.parentNode;
      }
      if (!button || button === host) { return; }
      var period = button.getAttribute("data-period");
      if (!Object.prototype.hasOwnProperty.call(PERIODS, period)) { return; }
      Array.prototype.forEach.call(host.querySelectorAll("[data-period]"), function (item) {
        item.setAttribute("aria-pressed", item === button ? "true" : "false");
      });
      onSelect(period);
    });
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
      ? "MansaAPI updates about every 30 minutes during market hours; this is not tick-by-tick data."
      : "MansaAPI refresh is not configured; this is stored snapshot data, not live.");
  }

  return {
    filterSeries: filterSeries,
    bindPeriodButtons: bindPeriodButtons,
    snapshotProvenance: snapshotProvenance,
    statusText: statusText
  };
});
