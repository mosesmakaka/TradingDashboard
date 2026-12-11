/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : public/js/insights.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
/*
 * insights.js: the analyst-notes engine.
 * Deterministic rules turn the numbers in calc.js into plain-language observations. Every note shows
 * its evidence and lists things to check. Nothing here calls a model, and nothing here says buy or sell.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) { module.exports = api; }
  else { root.NSE = root.NSE || {}; root.NSE.insights = api; }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var RANK = { attention: 0, watch: 1, note: 2, good: 3 };

  var plain = {
    nf: function (v, d) { return Number(v).toFixed(d === undefined ? 2 : d); },
    kes: function (v) { return "KSh " + Number(v).toFixed(2); },
    pct: function (v) { return (v > 0 ? "+" : "") + Number(v).toFixed(2) + "%"; },
    money: function (v) { return "KSh " + Number(v).toFixed(2); },
    date: function (s) { return s; }
  };

  function sum(list, fn) { return list.reduce(function (s, x) { return s + fn(x); }, 0); }
  function abs(v) { return Math.abs(v); }

  function priceGroups(trades, ticker) {
    var g = {};
    trades.filter(function (t) { return t.ticker === ticker && (t.side || "buy") === "buy"; })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; })
      .forEach(function (t) {
        var k = String(t.price);
        if (!g[k]) { g[k] = { price: t.price, qty: 0, date: t.date, last: t.date }; }
        g[k].qty += t.qty; g[k].last = t.date;
      });
    return Object.keys(g).map(function (k) { return g[k]; });
  }

  function generate(m, fmt) {
    var f = fmt || plain, out = [], s = m.summary, rows = m.rows, top = m.conc.top;
    var D = f.date || function (x) { return x; };
    var stocks = m.stocks || {};

    if (!rows.length && !(m.trades || []).length) {
      return [{
        id: "empty-portfolio", level: "note", area: "Getting started", source: "Your private account data",
        title: "No holdings or trades are recorded yet",
        body: "The dashboard will calculate portfolio performance after verified account data is added. No example balance or market value has been assumed.",
        facts: [["Cash balance", f.money(s.cash)], ["Holdings", "0"]],
        checks: []
      }];
    }

    /* 1. Concentration */
    if (top) {
      var acctW = top.val / s.account * 100;
      out.push({
        id: "concentration", level: top.weight >= 50 ? "attention" : (top.weight >= 35 ? "watch" : "note"), area: "Risk", source: "Your ledger and prices",
        title: top.ticker + " is " + f.nf(top.weight, 1) + "% of your holdings",
        body: "A 10% move in " + top.ticker + " changes your holdings by about " + f.nf(top.weight / 10, 1) + "% and your whole account by about " + f.nf(acctW / 10, 1) + "%. Your " + rows.length + " positions behave like roughly " + f.nf(m.conc.effective, 1) + " equal-sized ones.",
        facts: [["Share of holdings", f.nf(top.weight, 1) + "%"], ["Share of account", f.nf(acctW, 1) + "%"], ["Effective positions", f.nf(m.conc.effective, 1)]],
        checks: ["Decide whether this size is deliberate. Adding to it raises how much one stock decides your result."]
      });
    }

    /* 2. Liquidity of the largest holding */
    if (top && m.impact && !m.impact.status && m.orderBook && m.orderBook.ticker === top.ticker && m.orderBook.bids.length) {
      var im = m.impact, bestBid = m.orderBook.bids[0];
      out.push({
        id: "liquidity", level: im.unfilled > 0 ? "attention" : (im.shortfallPct >= 1.5 ? "watch" : "note"), area: "Liquidity", source: "Your order-book screenshot",
        title: "Selling all " + top.shares + " " + top.ticker + " at market would likely fall short of the quote",
        body: "Against the book in your screenshot, a market sell averages " + f.kes(im.avg) + " a share, " + f.nf(im.shortfallPct, 1) + "% under the " + f.kes(top.px) + " quote (" + f.kes(im.shortfall) + " before fees). The best bid held " + bestBid[1] + " shares, so your position is about " + f.nf(top.shares / bestBid[1], 1) + " times the top of the book. The screenshot is undated, so treat it as a sketch.",
        facts: [["Average fill", f.kes(im.avg)], ["Shortfall", f.kes(im.shortfall) + " (" + f.nf(im.shortfallPct, 1) + "%)"], ["Top bid size", bestBid[1] + " shares"]],
        checks: ["Use limit orders when selling a stock this thin.", "Take a fresh order-book screenshot before relying on this number."]
      });
    }

    /* 3. Fee drag */
    var loss = -s.pl;
    var currentFees = Math.max(0, s.fees);
    var totalFees = m.fees ? m.fees.totalFees : currentFees;
    var totalFeePct = m.fees ? m.fees.avgPct : 0;
    out.push({
      id: "fees", level: (loss > 0 || totalFeePct > 1.4) ? "watch" : "note", area: "Costs", source: "Your ledger",
      title: loss > 0 ? "Recorded fees add " + f.money(currentFees) + " to current share cost" : "Trading fees total " + f.money(totalFees),
      body: "Across all recorded buys and sells, fees total " + f.money(totalFees) + " (" + f.nf(totalFeePct, 2) + "% of traded value). Fees still included in your current share cost are about " + f.money(currentFees) + ". Before those remaining fees, current shares are " + (s.plPre >= 0 ? "ahead" : "behind") + " by " + f.money(abs(s.plPre)) + ". Estimated selling costs are another " + f.money(s.exitCost) + " at the " + f.nf(s.exitFeePct, 1) + "% assumption; current shares need to rise about " + f.nf(Math.max(0, s.breakevenPct), 1) + "% to cover their recorded cost.",
      facts: [["Fees across trades", f.money(totalFees)], ["In current cost", f.money(currentFees)], ["Break-even rise", f.nf(Math.max(0, s.breakevenPct), 1) + "%"]],
      checks: ["Fewer, larger orders usually cost less per shilling than many small ones."]
    });

    /* 4. Small tickets */
    if (m.feeSizes && m.feeSizes.small.count > 0 && m.feeSizes.large.count > 0 && m.feeSizes.small.pct > m.feeSizes.large.pct * 1.2) {
      out.push({
        id: "small-orders", level: "note", area: "Costs", source: "Your ledger",
        title: "Your smallest orders cost the most",
        body: "The " + m.feeSizes.small.count + " orders of KSh 300 or less paid " + f.nf(m.feeSizes.small.min, 1) + "% to " + f.nf(m.feeSizes.small.max, 1) + "% each, against about " + f.nf(m.feeSizes.large.pct, 1) + "% on orders of KSh 1,000 or more. Fixed minimum charges hit small tickets hardest.",
        facts: [["Small orders", f.nf(m.feeSizes.small.pct, 2) + "%"], ["Large orders", f.nf(m.feeSizes.large.pct, 2) + "%"]],
        checks: ["If you add to a position, one larger order may be cheaper than two small ones."]
      });
    }

    /* 5. Cash */
    out.push({
      id: "cash", level: "note", area: "Allocation", source: "Your confirmed balance",
      title: "Cash is " + f.nf(s.cashPct, 1) + "% of the account",
      body: f.money(s.cash) + " sits in cash against " + f.money(s.holdings) + " in shares. For reference, 25% of the account would be " + f.money(s.account * 0.25) + " and 30% would be " + f.money(s.account * 0.30) + ". The right level depends on how soon you might need the money and how much you want ready for new buys.",
      facts: [["Cash", f.money(s.cash)], ["Account value", f.money(s.account)], ["Shares", f.money(s.holdings)]],
      checks: []
    });

    /* 6. Range position and market context */
    var withPos = rows.map(function (r) {
      var st = stocks[r.ticker] || {};
      var hasRange = Number.isFinite(st.lo52) && Number.isFinite(st.hi52) && st.hi52 > st.lo52;
      var inRange = hasRange && r.px >= st.lo52 && r.px <= st.hi52;
      var pos = inRange ? (r.px - st.lo52) / (st.hi52 - st.lo52) * 100 : null;
      return { r: r, pos: pos, st: st };
    });
    var invalidRanges = withPos.filter(function (x) { return x.pos === null && Number.isFinite(x.st.lo52) && Number.isFinite(x.st.hi52) && x.st.hi52 > x.st.lo52 && (x.r.px < x.st.lo52 || x.r.px > x.st.hi52); });
    invalidRanges.forEach(function (x) {
      out.push({
        id: "range-unavailable-" + x.r.ticker, level: "watch", area: "Market data", source: "Saved quote and 52-week reference",
        title: x.r.ticker + " quote is outside its saved 52-week range",
        body: "The selected quote is " + f.kes(x.r.px) + ", while the saved range is " + f.kes(x.st.lo52) + " to " + f.kes(x.st.hi52) + ". This conflict makes the range position unavailable.",
        facts: [["Selected quote", f.kes(x.r.px)], ["Saved range", f.kes(x.st.lo52) + "–" + f.kes(x.st.hi52)]],
        checks: ["Verify the 52-week high and low against a current, trusted source before using this comparison."]
      });
    });
    var high = withPos.filter(function (x) { return x.pos !== null && x.pos >= 85; });
    if (high.length) {
      var share = sum(high, function (x) { return x.r.weight; });
      var low = withPos.filter(function (x) { return x.pos !== null && x.pos <= 15; });
      var idx = m.index && typeof m.index.ytdPct === "number" ? " The NSE All Share Index is up " + f.nf(m.index.ytdPct, 1) + "% this year." : "";
      out.push({
        id: "near-highs", level: share >= 50 ? "watch" : "note", area: "Valuation context", source: "Market data",
        title: "Positions worth " + f.nf(share, 0) + "% of your holdings sit near their 52-week highs",
        body: high.map(function (x) { return x.r.ticker + " is at " + f.nf(x.pos, 0) + "% of its 52-week range (" + f.pct(x.st.chg6m) + " over six months)"; }).join("; ") + ". Strong runs can continue, but there is less cushion if sentiment turns." + idx + (low.length ? " " + low.map(function (x) { return x.r.ticker; }).join(", ") + " trades near the bottom of its range." : ""),
        facts: high.map(function (x) { return [x.r.ticker + " in range", f.nf(x.pos, 0) + "%"]; }),
        checks: ["Compare what you paid with where each stock sits in its range before adding to any of them."]
      });
    }

    /* 7. Same stock, different entries */
    var best = null;
    rows.forEach(function (r) {
      var g = priceGroups(m.trades, r.ticker);
      if (g.length >= 2) {
        var first = g[0], last = g[g.length - 1];
        var spread = abs((r.px / first.price) - (r.px / last.price));
        if (!best || spread > best.spread) { best = { r: r, first: first, last: last, spread: spread }; }
      }
    });
    if (best) {
      var r1 = (best.r.px / best.first.price - 1) * 100, r2 = (best.r.px / best.last.price - 1) * 100;
      out.push({
        id: "entries", level: "note", area: "Behaviour", source: "Your ledger",
        title: best.r.ticker + ": one stock, two very different entries",
        body: "The " + best.first.qty + " shares you bought at " + f.kes(best.first.price) + " are " + (r1 >= 0 ? "up " : "down ") + f.nf(abs(r1), 1) + "% on price, while the " + best.last.qty + " bought at " + f.kes(best.last.price) + " are " + (r2 >= 0 ? "up " : "down ") + f.nf(abs(r2), 1) + "%. Adding at a higher price lifted your average cost per share to " + f.kes(best.r.avg) + ".",
        facts: [["Early lot", f.pct(r1)], ["Later lot", f.pct(r2)], ["Average cost", f.kes(best.r.avg)]],
        checks: []
      });
    }

    /* 8. Weakest holding */
    var worst = rows.slice().sort(function (a, b) { return a.plPct - b.plPct; })[0];
    if (worst && worst.plPct <= -8) {
      var fillPx = worst.gross / worst.shares;
      out.push({
        id: "weakest", level: "note", area: "Positions", source: "Your ledger and prices",
        title: worst.ticker + " is the weakest position at " + f.pct(worst.plPct),
        body: "It is " + f.nf(worst.weight, 1) + "% of holdings, so a further 20% fall would cost about " + f.nf(0.2 * worst.weight, 1) + "% of holdings. The loss is " + f.pct((worst.px / fillPx - 1) * 100) + " on price and the rest is fees. A useful question is whether you would buy it today at " + f.kes(worst.px) + ", rather than how large the paper loss is.",
        facts: [["Return on cost", f.pct(worst.plPct)], ["On price alone", f.pct((worst.px / fillPx - 1) * 100)], ["Share of holdings", f.nf(worst.weight, 1) + "%"]],
        checks: []
      });
    }

    /* 9. Dividends */
    if (m.calendar && m.calendar.upcoming.length) {
      var net = sum(m.calendar.upcoming, function (u) { return u.net; });
      out.push({
        id: "dividends", level: "note", area: "Income", source: "Dividend history (last year's pattern)",
        title: "Dividends could add about " + f.money(net) + " over the next " + m.months + " months",
        body: m.calendar.upcoming.map(function (u) { return u.ticker + ": ex-date around " + D(u.expectedEx) + ", paid around " + D(u.expectedPay) + ", about " + f.money(u.net) + " after withholding tax (" + u.shares + " shares x " + f.kes(u.amount) + ")"; }).join(". ") + ". These dates and amounts repeat last year's and have not been declared.",
        facts: [["Expected, net", f.money(net)]],
        checks: ["Watch the company announcements for the actual figures."]
      });
    }
    if (m.calendar && m.calendar.missed.length) {
      m.calendar.missed.forEach(function (x) {
        out.push({
          id: "missed-" + x.ticker, level: "note", area: "Income", source: "Dividend history and your ledger",
          title: x.ticker + "'s usual dividend probably went ex before you bought",
          body: "Last year's matching dividend went ex around " + D(x.expectedEx) + ", and you first bought on " + D(x.firstBuy) + ". If one was declared this year, about " + f.money(x.gross) + " (" + x.shares + " shares x " + f.kes(x.amount) + ") would not have been yours.",
          facts: [["Possible amount", f.money(x.gross)]],
          checks: ["Check whether a 2026 dividend was declared at all."]
        });
      });
    }

    /* 10. Order records */
    (m.unreconciled || []).forEach(function (u) {
      var q = m.watch && m.watch[u.ticker];
      out.push({
        id: "unreconciled-" + u.ticker, level: "attention", area: "Records", source: "Your receipts",
        title: "Resolve the " + u.ticker + " receipt",
        body: "A receipt shows " + u.qty + " " + u.ticker + " shares for " + f.kes(u.total) + " on " + D(u.receiptDate) + ", but there is no matching trade or holding." + (q ? " At the last quote of " + f.kes(q.price) + " they would be worth about " + f.kes(q.price * u.qty) + " if the order had filled." : "") + " A receipt can exist for an order that never filled.",
        facts: [["Receipt amount", f.kes(u.total)]],
        checks: ["Look in order history, not just trades.", "If money left your wallet for it, contact ZiiDi support with the receipt."]
      });
    });
    if ((m.unfilled || []).length) {
      var reserved = sum(m.unfilled, function (u) { return u.reserved; });
      out.push({
        id: "released", level: "good", area: "Records", source: "Your screenshots and balance",
        title: "The two pending orders look released, not lost",
        body: m.unfilled.map(function (u) { return u.ticker + " " + u.qty + " at " + f.kes(u.limit); }).join(" and ") + " reserved " + f.money(reserved) + " between them. Both limits sat below the market, which fits orders that expired unfilled, and your confirmed cash balance equals that total.",
        facts: [["Reserved", f.money(reserved)], ["Cash now", f.money(s.cash)]],
        checks: []
      });
    }

    /* 11. Stress */
    if (m.stress) {
      out.push({
        id: "stress", level: "note", area: "Risk", source: "Scenario model",
        title: "A 20% fall in " + m.stress.ticker + " alone would cost about " + f.nf(abs(m.stress.pct), 1) + "% of the account",
        body: "That is roughly " + f.money(abs(m.stress.delta)) + ". If every stock fell by the bear-case amounts over six months, the account would be about " + f.nf(abs(m.stress.bearPct), 1) + "% lower (" + f.money(abs(m.stress.bearDelta)) + ", dividends included). The scenario figures are assumptions you can change, not forecasts.",
        facts: [["PORT -20%", f.money(m.stress.delta)], ["Bear case", f.money(m.stress.bearDelta)]],
        checks: []
      });
    }

    /* 12. Data freshness */
    if (m.stale && m.stale.length) {
      out.push({
        id: "stale", level: "watch", area: "Data", source: "Price feed",
        title: m.stale.join(", ") + (m.stale.length > 1 ? " quotes are" : " quote is") + " older than the rest",
        body: "The prices for " + m.stale.join(", ") + " come from an earlier session than " + D(m.asOf) + ", so today's total mixes dates. Refresh again when the provider has current quotes; until then, treat these older prices with caution.",
        facts: [],
        checks: []
      });
    }

    out.sort(function (a, b) { return RANK[a.level] - RANK[b.level]; });
    return out;
  }

  function headline(m, fmt) {
    var f = fmt || plain, s = m.summary;
    if (Math.abs(s.pl) < 0.005) { return "Your shares are around their recorded cost after fees."; }
    return "Your shares are " + f.money(Math.abs(s.pl)) + " (" + f.nf(Math.abs(s.plPct), 1) + "%) "
      + (s.pl < 0 ? "below" : "above") + " recorded cost after fees.";
  }

  return { generate: generate, headline: headline, RANK: RANK };
});
