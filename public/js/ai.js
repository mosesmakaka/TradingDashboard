/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : public/js/ai.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
/* Portfolio questions are answered from the current view, entirely on device. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); }
  else { root.NSE = root.NSE || {}; root.NSE.ai = factory(); }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var QUICK = [
    "What changed since the previous snapshot?",
    "Which holding is my largest?",
    "How much did I pay in fees?",
    "How much cash do I hold?",
    "Which records should I check?"
  ];

  function answer(question, model, dates, calc, fmt) {
    var words = question.toUpperCase().match(/[A-Z0-9]+/g) || [];
    var holding = model.rows.find(function (row) { return words.includes(row.ticker.toUpperCase()); });
    var top = model.conc.top;
    if (/\b(changed?|daily|yesterday|previous|day)\b/i.test(question)) {
      var observations = calc.dailyComparisons(model.trades, dates, holding && holding.ticker);
      var last = observations[observations.length - 1];
      var subject = holding ? holding.ticker + " share price" : "Holdings value";
      if (!last || !last.previousDate) { return "A comparison needs two saved quote dates."; }
      var period = last.previousDate + " to " + last.date;
      if (last.delta === null) { return subject + " cannot be compared from " + period + " because a comparable valuation is missing."; }
      var movement = last.delta === 0 ? "was unchanged" : (last.delta > 0 ? "rose by " : "fell by ") + fmt.money(Math.abs(last.delta));
      return subject + " " + movement + " from " + period + ", ending at " + fmt.money(last.value) + "." +
        (holding ? "" : " This compares holdings on each date, so recorded purchases and sales can affect the change.");
    }
    var category = /\bfees?\b/i.test(question) ? "fees" : /\bcash\b/i.test(question) ? "cash" : /\b(risk|largest|concentration)\b/i.test(question) ? "concentration" : "";
    if (category && !(holding && category === "concentration" && holding !== top)) {
      var note = model.notes.find(function (item) { return item.id === category; });
      if (note) { return note.title + "\n" + note.body; }
      if (category === "concentration" && !top) { return "There are no open stock positions in this portfolio."; }
    }
    if (/\b(check|records?|receipts?|stale)\b/i.test(question)) {
      var issues = model.notes.filter(function (note) { return note.area === "Records" || note.area === "Data"; });
      var lines = issues.map(function (note) { return "- " + note.title; });
      if (model.missingQuotes && model.missingQuotes.length) { lines.push("- Missing quotes for " + model.missingQuotes.join(", ") + "."); }
      return lines.length ? lines.join("\n") : "The saved data has no flagged records or quotes.";
    }
    if (holding) {
      return holding.ticker + " · " + holding.shares + " shares valued at " + fmt.money(holding.val) +
        " (" + fmt.pct(holding.weight) + " of holdings). " + (holding.estimated ? "The price is estimated from a recorded trade." :
          "Saved share price: " + fmt.money(holding.px) + " on " + (holding.quoteDate || model.asOf) + ".");
    }
    return "I can explain daily changes, concentration, fees, cash and flagged records. Choose a question above, or enter a ticker you hold.";
  }

  return { QUICK: QUICK, answer: answer };
});
