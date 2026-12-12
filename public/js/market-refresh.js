/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : public/js/market-refresh.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) { module.exports = api; }
  else { root.NSE = root.NSE || {}; root.NSE.marketRefresh = api; }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function isRecord(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }

  function isValidQuoteMap(snapshot) {
    var quotes = snapshot.quotes;
    if (!isRecord(quotes)) { return false; }
    if (Object.keys(quotes).length === 0) { return true; }
    return Object.entries(quotes).every(function (entry) {
      var ticker = entry[0], quote = entry[1];
      if (!ticker || ticker.length > 40 || !isRecord(quote) ||
          typeof quote.price !== "number" || !Number.isFinite(quote.price) ||
          quote.price <= 0 || quote.price > 100000000) { return false; }
      return quote.asOf === undefined || (typeof quote.asOf === "string" && Number.isFinite(Date.parse(quote.asOf)));
    });
  }

  function isValidPayload(data) {
    if (!isRecord(data) || !isRecord(data.prices) || !isRecord(data.prices.stocks) ||
        !Array.isArray(data.prices.snapshots) || data.prices.snapshots.length === 0 ||
        !isRecord(data.report) || typeof data.report.cachedAt !== "string" ||
        !Number.isFinite(Date.parse(data.report.cachedAt))) { return false; }
    var newestQuoteDate = null;
    var snapshotsAreValid = data.prices.snapshots.every(function (snapshot) {
      if (!isRecord(snapshot) || typeof snapshot.date !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(snapshot.date) || !isValidQuoteMap(snapshot)) { return false; }
      var time = Date.parse(snapshot.date);
      if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== snapshot.date) { return false; }
      if (Object.keys(snapshot.quotes).length > 0 && (!newestQuoteDate || snapshot.date > newestQuoteDate)) {
        newestQuoteDate = snapshot.date;
      }
      return true;
    });
    if (!snapshotsAreValid || !newestQuoteDate) { return false; }
    return data.prices.snapshots.every(function (snapshot) {
      if (Object.keys(snapshot.quotes).length > 0 || snapshot.date < newestQuoteDate) { return true; }
      return snapshot.label === "No account prices yet" && snapshot.source === "Shared market reference data";
    });
  }

  async function parseRefreshResponse(response) {
    if (response.status === 401 || response.redirected) { throw new Error("Sign in again to refresh prices."); }
    var data = await response.json();
    if (!response.ok) { throw new Error(data.error || "Quote refresh failed."); }
    if (!isValidPayload(data)) { throw new Error("The quote service returned an invalid price response."); }
    return data;
  }

  return { isValidPayload: isValidPayload, parseRefreshResponse: parseRefreshResponse };
});
