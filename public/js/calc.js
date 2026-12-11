/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : public/js/calc.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
/*
 * calc.js: pure portfolio maths. No DOM access, so it runs in the browser and in Node tests.
 * Accounting method: average cost. Fees on buys are capitalised into cost; fees on sells
 * reduce proceeds. All money is in Kenyan shillings (KSh) until the UI converts it.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) { module.exports = api; }
  else { root.NSE = root.NSE || {}; root.NSE.calc = api; }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Keep valuation marks within the product's existing accepted trade-price
  // range; this is not an exchange-issued price ceiling.
  var MAX_SUPPORTED_QUOTE_PRICE = 100000000;

  function sum(list, fn) {
    return list.reduce(function (s, x) { return s + (fn ? fn(x) : x); }, 0);
  }
  function byDate(a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); }

  /* ---------- dates (ISO yyyy-mm-dd, UTC) ---------- */
  function toDate(s) { return new Date(s + "T00:00:00Z"); }
  function toIso(d) { return d.toISOString().slice(0, 10); }
  function addDays(s, n) { var d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return toIso(d); }
  function addYears(s, n) { var d = toDate(s); d.setUTCFullYear(d.getUTCFullYear() + n); return toIso(d); }
  function addMonths(s, n) {
    var d = toDate(s), day = d.getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
    var last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return toIso(d);
  }
  function dayNumber(s) { return toDate(s).getTime() / 864e5; }

  /* ---------- positions ---------- */
  function lastTradePrice(trades, ticker) {
    var t = trades.filter(function (x) { return x.ticker === ticker; }).sort(byDate);
    return t.length ? t[t.length - 1].price : 0;
  }

  function recoverablePreviousClose(price, previous) {
    if (!Number.isFinite(previous) || previous <= 0 || previous > MAX_SUPPORTED_QUOTE_PRICE) { return false; }
    var delta = price - previous, reconstructed = price - delta;
    var tolerance = Number.EPSILON * Math.abs(previous);
    return Number.isFinite(reconstructed) && Math.abs(reconstructed - previous) <= tolerance;
  }
  function normalizeQuoteChange(quote) {
    if (!quote || !Number.isFinite(quote.price) || quote.price <= 0) { return quote; }
    if (quote.price > MAX_SUPPORTED_QUOTE_PRICE) {
      return Object.assign({}, quote, { change: undefined, changePct: undefined });
    }
    // Keep the usable current mark but suppress movement metadata unless its
    // implied prior close is also in range and numerically resolvable.
    if (Number.isFinite(quote.change)) {
      var previous = quote.price - quote.change;
      var changePct = quote.change / previous * 100;
      if (Math.abs(quote.change) <= MAX_SUPPORTED_QUOTE_PRICE && Number.isFinite(previous) && previous > 0 && previous <= MAX_SUPPORTED_QUOTE_PRICE
        && (quote.change === 0 || previous !== quote.price) && Number.isFinite(changePct)) {
        return Object.assign({}, quote, { changePct: changePct });
      }
      return Object.assign({}, quote, { change: undefined, changePct: undefined });
    }
    if (Number.isFinite(quote.changePct) && quote.changePct > -100) {
      var prior = quote.price / (1 + quote.changePct / 100);
      var delta = quote.price - prior;
      if (recoverablePreviousClose(quote.price, prior)
        && Number.isFinite(delta) && Math.abs(delta) <= MAX_SUPPORTED_QUOTE_PRICE && (quote.changePct === 0 || delta !== 0)) {
        return Object.assign({}, quote, { change: delta });
      }
      return Object.assign({}, quote, { change: undefined, changePct: undefined });
    }
    if (Number.isFinite(quote.changePct) && quote.changePct <= -100) {
      return Object.assign({}, quote, { change: undefined, changePct: undefined });
    }
    return quote;
  }

  function buildPositions(trades, quotes) {
    var book = {}, order = [];
    trades.slice().sort(byDate).forEach(function (t) {
      var p = book[t.ticker];
      if (!p) { p = book[t.ticker] = { ticker: t.ticker, shares: 0, cost: 0, gross: 0, realized: 0 }; order.push(t.ticker); }
      if ((t.side || "buy") === "buy") {
        p.shares += t.qty; p.cost += t.total; p.gross += t.qty * t.price;
      } else {
        var frac = p.shares > 0 ? Math.min(1, t.qty / p.shares) : 0;
        var costOut = p.cost * frac;
        p.realized += t.total - costOut;
        p.cost -= costOut; p.gross -= p.gross * frac; p.shares -= t.qty;
      }
    });
    var rows = [], realized = 0;
    order.forEach(function (tk) {
      var p = book[tk]; realized += p.realized;
      if (p.shares <= 0) { return; }
      var q = normalizeQuoteChange(quotes && quotes[tk]) || {};
      var hasPrice = typeof q.price === "number" && Number.isFinite(q.price) && q.price > 0 && q.price <= MAX_SUPPORTED_QUOTE_PRICE;
      var px = hasPrice ? q.price : lastTradePrice(trades, tk);
      var val = p.shares * px;
      rows.push({
        ticker: tk, shares: p.shares, cost: p.cost, gross: p.gross, fees: p.cost - p.gross,
        avg: p.cost / p.shares, px: px, val: val, pl: val - p.cost,
        plPct: p.cost ? (val / p.cost - 1) * 100 : 0, plPre: val - p.gross,
        change: typeof q.change === "number" ? q.change : null,
        changePct: typeof q.changePct === "number" ? q.changePct : null,
        quoteDate: q.asOf ? String(q.asOf).slice(0, 10) : null,
        quoteTimestamp: q.asOf || null, estimated: !hasPrice
      });
    });
    var tv = sum(rows, function (r) { return r.val; });
    rows.forEach(function (r) { r.weight = tv ? r.val / tv * 100 : 0; });
    rows.sort(function (a, b) { return b.val - a.val; });
    return { rows: rows, realized: realized };
  }

  function summarize(rows, cash, opts) {
    opts = opts || {};
    var exit = (opts.exitFeePct === undefined ? 1.6 : opts.exitFeePct) / 100;
    var holdings = sum(rows, function (r) { return r.val; });
    var cost = sum(rows, function (r) { return r.cost; });
    var gross = sum(rows, function (r) { return r.gross; });
    var account = holdings + cash;
    var netLiq = holdings * (1 - exit);
    return {
      holdings: holdings, cost: cost, gross: gross, fees: cost - gross,
      pl: holdings - cost, plPct: cost ? (holdings / cost - 1) * 100 : 0,
      plPre: holdings - gross, plPrePct: gross ? (holdings / gross - 1) * 100 : 0,
      cash: cash, account: account, cashPct: account ? cash / account * 100 : 0,
      exitFeePct: exit * 100, exitCost: holdings * exit, netLiq: netLiq, netLiqPl: netLiq - cost,
      breakevenPct: netLiq > 0 ? (cost / netLiq - 1) * 100 : 0
    };
  }

  function dayChange(rows) {
    var priced = rows.filter(function (r) { return r.change !== null; });
    var excluded = rows.filter(function (r) { return r.change === null; }).map(function (r) { return r.ticker; });
    var value = sum(priced, function (r) { return r.shares * r.change; });
    var prev = sum(priced, function (r) { return r.shares * (r.px - r.change); });
    return { value: value, pct: prev ? value / prev * 100 : 0, excluded: excluded, count: priced.length };
  }

  /* ---------- allocation and concentration ---------- */
  function concentration(rows) {
    var hhi = sum(rows, function (r) { return Math.pow(r.weight / 100, 2); });
    return { top: rows[0] || null, hhi: hhi, effective: hhi ? 1 / hhi : 0 };
  }

  function sectorExposure(rows, stocks, cash) {
    var map = {};
    rows.forEach(function (r) {
      var s = (stocks[r.ticker] && stocks[r.ticker].sector) || "Not classified";
      map[s] = (map[s] || 0) + r.val;
    });
    var out = Object.keys(map).map(function (k) { return { sector: k, value: map[k] }; });
    out.sort(function (a, b) { return b.value - a.value; });
    if (cash > 0) { out.push({ sector: "Cash", value: cash }); }
    return out;
  }

  function rangePosition(px, lo, hi) {
    if (!Number.isFinite(px) || !Number.isFinite(lo) || !Number.isFinite(hi) || !(hi > lo) || px < lo || px > hi) { return null; }
    return (px - lo) / (hi - lo) * 100;
  }

  /* ---------- P/L bridge ---------- */
  function waterfall(rows, s) {
    var steps = [{ label: "Fees", value: -s.fees, kind: "fees" }];
    rows.forEach(function (r) { steps.push({ label: r.ticker, value: r.plPre, kind: "price" }); });
    var run = 0, out = [];
    steps.forEach(function (st) {
      out.push({ label: st.label, kind: st.kind, start: run, end: run + st.value, value: st.value });
      run += st.value;
    });
    out.push({ label: "Net", kind: "total", start: 0, end: run, value: run });
    return out;
  }

  /* ---------- history ---------- */
  function priceForSession(quote, date) {
    if (!quote || !Number.isFinite(quote.price) || quote.price <= 0) { return null; }
    if (quote.asOf) {
      var time = Date.parse(quote.asOf);
      var nairobi = new Date(time + 3 * 60 * 60 * 1000);
      if (!Number.isFinite(nairobi.getTime()) || nairobi.toISOString().slice(0, 10) !== date) { return null; }
    }
    return quote.price;
  }

  function valueSeries(trades, snaps, source) {
    var bySnapshotDate = {};
    snaps.slice().sort(byDate).forEach(function (snapshot) {
      if (source && snapshot.source !== source) { return; }
      bySnapshotDate[snapshot.date] = snapshot;
    });
    return Object.keys(bySnapshotDate).sort().map(function (date) {
      var s = bySnapshotDate[date];
      var tr = trades.filter(function (t) { return t.date <= s.date; });
      if (!tr.length) { return null; }
      var res = buildPositions(tr, s.quotes);
      if (!res.rows.length || res.rows.some(function (r) { return priceForSession((s.quotes || {})[r.ticker], s.date) === null; })) { return null; }
      return {
        date: s.date, label: s.label, asOf: s.asOf || s.timestamp || null,
        source: s.source || null, cachedAt: s.cachedAt || null,
        value: sum(res.rows, function (r) { return r.val; }), cost: sum(res.rows, function (r) { return r.cost; })
      };
    }).filter(Boolean);
  }

  // Input snapshots are in ascending order, one observation per quoted date.
  function dailyComparisons(trades, snapshots, ticker) {
    var ordered = trades.slice().sort(byDate);
    var quantities = new Map(), nextTrade = 0, previous = null;
    return snapshots.map(function (snapshot) {
      while (nextTrade < ordered.length && ordered[nextTrade].date <= snapshot.date) {
        var trade = ordered[nextTrade++];
        var quantity = (quantities.get(trade.ticker) || 0) + (trade.side === "sell" ? -trade.qty : trade.qty);
        if (quantity > 0) { quantities.set(trade.ticker, quantity); }
        else { quantities.delete(trade.ticker); }
      }
      function price(symbol) {
        return priceForSession((snapshot.quotes || {})[symbol], snapshot.date);
      }
      var value = null;
      if (ticker) { value = price(ticker); }
      else if (nextTrade) {
        value = 0;
        quantities.forEach(function (qty, symbol) {
          var px = price(symbol);
          value = px === null || value === null ? null : value + qty * px;
        });
      }
      var delta = value !== null && previous && previous.value !== null ? value - previous.value : null;
      var row = { date: snapshot.date, value: value, previousDate: previous && previous.date,
        delta: delta, percent: delta !== null && previous.value > 0 ? 100 * delta / previous.value : null };
      previous = row;
      return row;
    });
  }

  function cumulativeBuys(trades) {
    var run = 0, out = [], idx = {};
    trades.slice().sort(byDate).forEach(function (t) {
      if ((t.side || "buy") !== "buy") { return; }
      run += t.total;
      if (idx[t.date] === undefined) { idx[t.date] = out.length; out.push({ date: t.date, cum: run, added: t.total }); }
      else { var o = out[idx[t.date]]; o.cum = run; o.added += t.total; }
    });
    return out;
  }

  /* ---------- fees ---------- */
  function feeStats(trades) {
    var rows = trades.slice().sort(byDate).map(function (t) {
      var side = t.side || "buy", gross = t.qty * t.price;
      var fee = side === "buy" ? t.total - gross : gross - t.total;
      return { id: t.id, date: t.date, ticker: t.ticker, side: side, qty: t.qty, price: t.price, gross: gross, fee: fee, feePct: gross ? fee / gross * 100 : 0, total: t.total };
    });
    var totalFees = sum(rows, function (r) { return r.fee; });
    var totalGross = sum(rows, function (r) { return r.gross; });
    return { rows: rows, totalFees: totalFees, totalGross: totalGross, avgPct: totalGross ? totalFees / totalGross * 100 : 0 };
  }

  /* Average fee % on orders at or below `small` versus at or above `large` (zero-fee orders are ignored). */
  function feeBySize(rows, small, large) {
    function agg(list) {
      var f = sum(list, function (r) { return r.fee; }), g = sum(list, function (r) { return r.gross; });
      return { count: list.length, pct: g ? f / g * 100 : 0, min: list.length ? Math.min.apply(null, list.map(function (r) { return r.feePct; })) : 0, max: list.length ? Math.max.apply(null, list.map(function (r) { return r.feePct; })) : 0 };
    }
    var paid = rows.filter(function (r) { return r.fee > 0.005; });
    return {
      small: agg(paid.filter(function (r) { return r.gross <= small; })),
      large: agg(paid.filter(function (r) { return r.gross >= large; }))
    };
  }

  /* ---------- liquidity ---------- */
  function safeMoneyRange(value) {
    return Number.isFinite(value) && Number.isSafeInteger(Math.round(value * 100));
  }

  function sellImpact(bids, qty, ref) {
    var left = qty, proceeds = 0, filled = 0, levels = [];
    bids.slice().sort(function (a, b) { return b[0] - a[0]; }).forEach(function (b) {
      if (left > 0) {
        var k = Math.min(left, b[1]);
        var nextProceeds = proceeds + k * b[0];
        if (!safeMoneyRange(nextProceeds)) { proceeds = NaN; return; }
        proceeds = nextProceeds; filled += k; left -= k; levels.push({ price: b[0], qty: k });
      }
    });
    if (!Number.isFinite(proceeds)) { return { status: "numeric_out_of_range" }; }
    var base = ref * filled;
    var shortfall = base - proceeds;
    var shortfallPct = base ? shortfall / base * 100 : 0;
    if (!safeMoneyRange(base) || !safeMoneyRange(shortfall) || !Number.isFinite(shortfallPct)) {
      return { status: "numeric_out_of_range" };
    }
    return {
      qty: qty, filled: filled, unfilled: left, proceeds: proceeds,
      avg: filled ? proceeds / filled : 0, shortfall: shortfall,
      shortfallPct: shortfallPct, levels: levels
    };
  }

  function depthSeries(bids) {
    var run = 0;
    return bids.slice().sort(function (a, b) { return b[0] - a[0]; }).map(function (b) {
      run += b[1]; return { price: b[0], qty: b[1], cum: run };
    });
  }

  /* ---------- dividends ---------- */
  function dividendCalendar(rows, stocks, trades, asOf, months, wht) {
    var end = addMonths(asOf, months), floor = addDays(asOf, -60), upcoming = [], missed = [];
    rows.forEach(function (r) {
      var divs = (stocks[r.ticker] && stocks[r.ticker].dividends) || [];
      var buys = trades.filter(function (t) { return t.ticker === r.ticker && (t.side || "buy") === "buy"; }).map(function (t) { return t.date; }).sort();
      var firstBuy = buys.length ? buys[0] : null;
      divs.forEach(function (d) {
        var exp = addYears(d.ex, 1), pay = addYears(d.pay, 1);
        var gross = r.shares * d.amount;
        if (exp > asOf && exp <= end) {
          var pm = 0;
          while (pm < 60 && addMonths(asOf, pm) < pay) { pm++; }
          upcoming.push({ ticker: r.ticker, expectedEx: exp, expectedPay: pay, amount: d.amount, shares: r.shares, gross: gross, net: gross * (1 - wht / 100), payMonth: pm, basedOn: d.ex });
        } else if (exp <= asOf && exp > floor && firstBuy && firstBuy > exp) {
          missed.push({ ticker: r.ticker, expectedEx: exp, amount: d.amount, shares: r.shares, gross: gross, firstBuy: firstBuy });
        }
      });
    });
    upcoming.sort(function (a, b) { return a.expectedEx < b.expectedEx ? -1 : 1; });
    return { upcoming: upcoming, missed: missed, end: end };
  }

  /* ---------- scenarios ---------- */
  function scenarioPath(rows, shock, months, events, cash) {
    if (!Number.isInteger(months) || months < 0) { return []; }
    var out = [];
    var horizon = months || 1;
    for (var m = 0; m <= months; m++) {
      var v = sum(rows, function (r) { return r.shares * r.px * (1 + ((shock[r.ticker] || 0) / 100) * m / horizon); });
      var d = sum((events || []).filter(function (e) { return m >= e.payMonth; }), function (e) { return e.net; });
      out.push({ month: m, holdings: v, dividends: d, total: v + d, account: v + d + cash });
    }
    return out;
  }

  /* Change in account value when the largest holding moves by `a` % and everything else by `b` %. */
  function sensitivity(rows, cash, aList, bList) {
    var top = rows[0], rest = sum(rows.slice(1), function (r) { return r.val; });
    var account = sum(rows, function (r) { return r.val; }) + cash;
    return {
      ticker: top ? top.ticker : "", account: account,
      cells: aList.map(function (a) {
        return bList.map(function (b) {
          var delta = (top ? top.val * a / 100 : 0) + rest * b / 100;
          return { a: a, b: b, delta: delta, pct: account ? delta / account * 100 : 0 };
        });
      })
    };
  }

  function round(v, d) { var m = Math.pow(10, d === undefined ? 2 : d); return Math.round((v + Number.EPSILON) * m) / m; }

  return {
    sum: sum, round: round, addDays: addDays, addMonths: addMonths, addYears: addYears, dayNumber: dayNumber,
    normalizeQuoteChange: normalizeQuoteChange, buildPositions: buildPositions, summarize: summarize, dayChange: dayChange, concentration: concentration,
    sectorExposure: sectorExposure, rangePosition: rangePosition, waterfall: waterfall, priceForSession: priceForSession, valueSeries: valueSeries, dailyComparisons: dailyComparisons,
    cumulativeBuys: cumulativeBuys, feeStats: feeStats, feeBySize: feeBySize, sellImpact: sellImpact,
    depthSeries: depthSeries, dividendCalendar: dividendCalendar, scenarioPath: scenarioPath, sensitivity: sensitivity
  };
});
