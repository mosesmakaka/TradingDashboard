/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : public/js/app.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
/*
 * app.js: loads the data, builds one model from it, and renders every section.
 * Data comes from data/portfolio.json and data/prices.json (or inline JSON in the standalone build).
 */
(function () {
  "use strict";

  var calc = NSE.calc, insightsLib = NSE.insights, charts = NSE.charts, history = NSE.marketHistory, ai = NSE.ai;
  var STORE = "nse-portfolio-v2";
  var MARKET_SOURCES = ["MansaAPI Nairobi Securities Exchange", "RapidAPI Nairobi Securities Exchange"];
  function isMarketSnapshot(snapshot) { return MARKET_SOURCES.indexOf(snapshot.source) !== -1; }
  var D = { portfolio: null, prices: null };
  var state = { cur: "KES", exitFee: 1.6, wht: 5, divOn: true, shocks: null, checks: {}, sellN: null, theme: "system", density: "comfortable", colorblind: false, motion: "system", calmMode: false, watchlist: null, holdingSearch: "", holdingSort: "value", instrumentSearch: "", historyRange: "all" };
  var backend = { kind: "none", ai: false, refresh: false, label: "" };
  var installPrompt = null, swRegistration = null, activateOnUpdate = false, pwaDismissed = false, motionObserver = null, motionPreference = null, motionPreferenceListener = null;
  var model = null;
  var mpesaDraftCsv = "";
  var mpesaDraft = null;
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var FX_SYM = { KES: "KSh ", USD: "$", EUR: "\u20AC" };
  var LEVEL_LABEL = { attention: "Needs attention", watch: "Worth watching", note: "For information", good: "Good news" };

  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    installPrompt = event;
    renderPwaStatus();
  });
  window.addEventListener("appinstalled", function () {
    installPrompt = null;
    renderPwaStatus();
  });
  window.addEventListener("online", renderPwaStatus);
  window.addEventListener("offline", renderPwaStatus);
  $("#installBtn").addEventListener("click", async function () {
    if (!installPrompt) {
      $("#pwaMessage").textContent = "In Safari, open the Share menu and choose Add to Home Screen. Private data is not stored offline.";
      return;
    }
    var prompt = installPrompt;
    installPrompt = null;
    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch (error) {
      console.error("The install prompt could not be completed:", error);
    }
    renderPwaStatus();
  });
  $("#updateBtn").addEventListener("click", function () {
    if (!swRegistration || !swRegistration.waiting) { return; }
    activateOnUpdate = true;
    swRegistration.waiting.postMessage({ type: "SKIP_WAITING" });
  });
  $("#dismissPwaBtn").addEventListener("click", function () {
    pwaDismissed = true;
    renderPwaStatus();
  });

  /* ---------- small helpers ---------- */
  function $(s) { return document.querySelector(s); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function esc(s) { return charts.esc(s); }
  function nf(v, d) { return new Intl.NumberFormat("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v); }
  function rate() {
    if (state.cur === "KES") { return 1; }
    var k = D.prices.fx && D.prices.fx.kesPer && D.prices.fx.kesPer[state.cur];
    return k ? 1 / k : 1;
  }
  function conv(v) { return v * rate(); }
  function sgn(x, plus) { return x < 0 ? "\u2212" : (plus && x > 0 ? "+" : ""); }
  function money(v, o) {
    o = o || {};
    var x = conv(v), d = o.d === undefined ? 2 : o.d;
    var neg = x < 0 && Math.abs(x) >= Math.pow(10, -d) / 2;
    return (neg ? "\u2212" : (o.plus && x > 0 ? "+" : "")) + FX_SYM[state.cur] + nf(Math.abs(x), d);
  }
  function numFmt(vDisplay, plus, d) {
    var x = vDisplay, dd = d === undefined ? 2 : d;
    return sgn(x, plus && Math.abs(x) >= 0.005) + nf(Math.abs(x), dd);
  }
  function pct(v, plus) {
    var x = Math.abs(v) < 0.005 ? 0 : v;
    return (x < 0 ? "\u2212" : (plus !== false && x > 0 ? "+" : "")) + nf(Math.abs(x), 2) + "%";
  }
  function kes(v) { return "KSh " + nf(v, 2); }
  function cls(v) { return v > 0.005 ? "pos" : (v < -0.005 ? "neg" : ""); }
  function tcol(t) { return "var(--t-" + t.toLowerCase() + ")"; }
  function dLabel(iso) { return (+iso.slice(8, 10)) + " " + MON[+iso.slice(5, 7) - 1]; }
  function longDate(iso) {
    var d = new Date(iso + "T00:00:00Z");
    return DOW[d.getUTCDay()] + " " + (+iso.slice(8, 10)) + " " + MON[+iso.slice(5, 7) - 1] + " " + iso.slice(0, 4);
  }
  function width(el) { return Math.max(300, Math.floor(el.clientWidth || 340)); }
  function dFull(iso) { return (+iso.slice(8, 10)) + " " + MON[+iso.slice(5, 7) - 1] + " " + iso.slice(0, 4); }
  function historyTicks(points, chartWidth) {
    var maxTicks = Math.max(2, Math.floor(chartWidth / 105));
    var count = Math.min(points.length, maxTicks);
    var days = points.length > 1 ? calc.dayNumber(points[points.length - 1].date) - calc.dayNumber(points[0].date) : 0;
    var ticks = [];
    for (var i = 0; i < count; i++) {
      var index = count === 1 ? 0 : Math.round(i * (points.length - 1) / (count - 1));
      var point = points[index];
      var label = days > 45 ? MON[+point.date.slice(5, 7) - 1] + " '" + point.date.slice(2, 4) : dLabel(point.date);
      ticks.push({
        x: calc.dayNumber(point.date),
        l: label,
        a: index === 0 ? "start" : (index === points.length - 1 ? "end" : "middle")
      });
    }
    return ticks;
  }
  function fmtF() {
    return { nf: nf, kes: kes, pct: function (v) { return pct(v); }, money: function (v) { return money(v); }, date: dFull };
  }
  function mdLite(text) {
    function inline(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>"); }
    var html = "", inList = false;
    String(text).split(/\n/).forEach(function (l) {
      var m = l.match(/^\s*[-*\u2022]\s+(.*)$/);
      if (m) { if (!inList) { html += "<ul>"; inList = true; } html += "<li>" + inline(m[1]) + "</li>"; }
      else { if (inList) { html += "</ul>"; inList = false; } if (l.trim()) { html += "<p>" + inline(l) + "</p>"; } }
    });
    return html + (inList ? "</ul>" : "");
  }

  /* ---------- persistence ---------- */
  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ cur: state.cur, exitFee: state.exitFee, wht: state.wht, divOn: state.divOn, shocks: state.shocks, checks: state.checks, sellN: state.sellN, theme: state.theme, density: state.density, colorblind: state.colorblind, motion: state.motion, calmMode: state.calmMode, watchlist: state.watchlist, holdingSort: state.holdingSort, historyRange: state.historyRange }));
    } catch (e) { /* storage unavailable */ }
  }
  function snapshotsByDate() { return history.snapshotsByDate(D.prices.snapshots); }
  function marketSnapshotsByDate() { return history.snapshotsByDate(D.prices.snapshots, isMarketSnapshot); }
  function quotedDates() {
    return history.snapshotsByDate(D.prices.snapshots, function (snapshot) {
      return Object.keys(snapshot.quotes || {}).length > 0;
    });
  }
  function latestSnapshot() {
    var dates = quotedDates();
    return dates.length ? dates[dates.length - 1] : snapshotsByDate().slice(-1)[0];
  }
  function formatSnapshotTime(snapshot) {
    var value = snapshot && (snapshot.asOf || snapshot.timestamp);
    if (!value || (typeof value === "string" && !/[T ]\d{2}:\d{2}/.test(value))) { return ""; }
    var date = new Date(value);
    if (!Number.isFinite(date.getTime())) { return ""; }
    return new Intl.DateTimeFormat("en-KE", {
      timeZone: "Africa/Nairobi", day: "numeric", month: "short", year: "numeric",
      hour: "numeric", minute: "2-digit", timeZoneName: "short"
    }).format(date);
  }
  function initState() {
    var a = D.portfolio.assumptions, latest = latestSnapshot();
    state.exitFee = a.exitFeePct; state.wht = a.withholdingTaxPct; state.divOn = a.includeDividends; state.shocks = clone(a.shocks);
    state.watchlist = Object.keys(D.prices.watch || {});
    try {
      var s = JSON.parse(localStorage.getItem(STORE) || "null");
      if (s && typeof s === "object") {
        if (s.cur && FX_SYM[s.cur]) { state.cur = s.cur; }
        ["exitFee", "wht"].forEach(function (k) { if (typeof s[k] === "number") { state[k] = s[k]; } });
        if (typeof s.divOn === "boolean") { state.divOn = s.divOn; }
        if (s.shocks) { ["bear", "base", "bull"].forEach(function (k) { if (s.shocks[k]) { Object.assign(state.shocks[k], s.shocks[k]); } }); }
        if (s.checks) { state.checks = s.checks; }
        if (typeof s.sellN === "number") { state.sellN = s.sellN; }
        if (["system", "light", "dark"].indexOf(s.theme) >= 0) { state.theme = s.theme; }
        if (["comfortable", "compact"].indexOf(s.density) >= 0) { state.density = s.density; }
        if (typeof s.colorblind === "boolean") { state.colorblind = s.colorblind; }
        if (["system", "reduced", "off"].indexOf(s.motion) >= 0) { state.motion = s.motion; }
        if (typeof s.calmMode === "boolean") { state.calmMode = s.calmMode; }
        if (Array.isArray(s.watchlist)) { state.watchlist = s.watchlist.filter(function (t) { return /^[A-Z0-9.-]{1,12}$/.test(t); }); }
        if (["value", "pl", "weight", "ticker"].indexOf(s.holdingSort) >= 0) { state.holdingSort = s.holdingSort; }
        if (["1m", "3m", "6m", "1y", "all"].indexOf(s.historyRange) >= 0) { state.historyRange = s.historyRange; }
      }
    } catch (e) { /* ignore */ }
    applyDisplaySettings();
  }

  function applyDisplaySettings() {
    var root = document.documentElement;
    if (state.theme === "system") { root.removeAttribute("data-theme"); }
    else { root.setAttribute("data-theme", state.theme); }
    root.setAttribute("data-colorblind", state.colorblind ? "true" : "false");
    root.setAttribute("data-motion", state.motion);
    document.body.setAttribute("data-density", state.density);
    document.body.setAttribute("data-calm", state.calmMode ? "true" : "false");
    var dark = state.theme === "dark" || (state.theme === "system" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    var themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) { themeColor.setAttribute("content", dark ? "#0c131b" : "#f3f6f5"); }
  }

  /* ---------- model ---------- */
  function currentSnap() {
    return latestSnapshot();
  }

  function buildModel() {
    var P = D.portfolio, X = D.prices, snap = currentSnap();
    var rows = calc.buildPositions(P.trades, snap.quotes).rows;
    var cash = P.account.cash;
    var s = calc.summarize(rows, cash, { exitFeePct: state.exitFee });
    var conc = calc.concentration(rows);
    var fees = calc.feeStats(P.trades);
    var months = P.assumptions.scenarioMonths, asOf = snap.date;
    var cal = calc.dividendCalendar(rows, X.stocks, P.trades, asOf, months, state.wht);
    var events = state.divOn ? cal.upcoming : [];
    var scen = {
      bear: calc.scenarioPath(rows, state.shocks.bear, months, events, cash),
      base: calc.scenarioPath(rows, state.shocks.base, months, events, cash),
      bull: calc.scenarioPath(rows, state.shocks.bull, months, events, cash)
    };
    var book = P.orderBook, top = conc.top;
    var impact = (top && book && top.ticker === book.ticker) ? calc.sellImpact(book.bids, top.shares, top.px) : null;
    var sens = calc.sensitivity(rows, cash, [-30, -20, -10, 0, 10, 20], [-10, -5, 0, 5, 10]);
    var stale = rows.filter(function (r) { return r.quoteDate && r.quoteDate !== asOf; }).map(function (r) { return r.ticker; });
    var missingQuotes = rows.filter(function (r) { return r.estimated; }).map(function (r) { return r.ticker; });
    var m20 = null;
    sens.cells.forEach(function (row) { row.forEach(function (c) { if (c.a === -20 && c.b === 0) { m20 = c; } }); });
    var bearEnd = scen.bear[months];
    var m = {
      snap: snap, asOf: asOf, rows: rows, summary: s, conc: conc, fees: fees, feeSizes: calc.feeBySize(fees.rows, 300, 1000),
      day: calc.dayChange(rows), calendar: cal, months: months, scen: scen, orderBook: book, impact: impact, sens: sens, stale: stale, missingQuotes: missingQuotes,
      stocks: X.stocks, index: X.index, trades: P.trades, unreconciled: P.unreconciled || [], unfilled: P.unfilledOrders || [], watch: X.watch || {},
      series: calc.valueSeries(P.trades, marketSnapshotsByDate()),
      stress: (sens.ticker && m20) ? { ticker: sens.ticker, pct: m20.pct, delta: m20.delta, bearDelta: bearEnd.account - s.account, bearPct: (bearEnd.account / s.account - 1) * 100 } : null,
      scenarioSummary: {
        bear: { account: scen.bear[months].account, changePct: (scen.bear[months].account / s.account - 1) * 100 },
        base: { account: scen.base[months].account, changePct: (scen.base[months].account / s.account - 1) * 100 },
        bull: { account: scen.bull[months].account, changePct: (scen.bull[months].account / s.account - 1) * 100 }
      }
    };
    m.notes = insightsLib.generate(m, fmtF());
    return m;
  }

  /* ---------- sections ---------- */
  function renderBar() {
    var m = model, snap = m.snap;
    $("#acctName").textContent = D.portfolio.account.name + " on the " + D.portfolio.account.exchange.replace(/ \(NSE\)/, "");
    var chip = $("#freshness");
    chip.textContent = "Latest · " + dLabel(snap.date);
    chip.className = "chip" + (m.stale.length || m.missingQuotes.length ? " stale" : "");
    var timestamp = snap.asOf || snap.timestamp;
    var formattedTime = formatSnapshotTime(snap);
    $("#snapshotTime").textContent = formattedTime ? "Latest provider time: " + formattedTime : "";
    var provenance = timestamp ? " Provider timestamp: " + esc(timestamp) + "." : "";
    var cacheNote = snap.cachedAt ? " Shared quote cache fetched at " + esc(snap.cachedAt) + "." : "";
    var cadenceNote = isMarketSnapshot(snap)
      ? " Quotes are cached here for up to 30 minutes; this is not a tick-by-tick feed."
      : " These are dated snapshots, not a live stream.";
    var b = "<b>Latest available snapshot · " + longDate(snap.date) + ", " + esc(snap.label.toLowerCase()) + ".</b> " + esc(snap.source) + "." + provenance + cacheNote + cadenceNote
      + (m.stale.length ? " Quotes for " + esc(m.stale.join(", ")) + " are from an earlier session." : "")
      + (m.missingQuotes.length ? (isMarketSnapshot(snap) ? " The market API did not return a quote for " : " No quote is recorded for ") + esc(m.missingQuotes.join(", ")) + "; the displayed value uses the last recorded trade price and is estimated." : "");
    $("#banner").innerHTML = b;
    $("#bannerSummary").textContent = longDate(snap.date) + " · " + snap.source + (m.missingQuotes.length ? " · " + m.missingQuotes.length + " estimated" : (m.stale.length ? " · older quotes present" : " · quote coverage complete"));
    chip.setAttribute("aria-label", "Latest available stored price snapshot dated " + longDate(snap.date) + (formattedTime ? "; provider time " + formattedTime : "") + (m.stale.length ? "; some stock quotes are older" : "") + (m.missingQuotes.length ? "; no quote for " + m.missingQuotes.join(", ") + ", displayed values are estimates" : ""));
    var feedNote = backend.marketData && backend.marketData.available
      ? "NSE quote refresh keeps the provider's timestamp and shared-cache time; each snapshot is stored to your account."
      : "This page uses only its stored price snapshots; refresh is unavailable until the server is configured.";
    $("#footNote").innerHTML = "Prices are snapshots, not a tick-by-tick stream. " + feedNote + " When a quote is missing, the last recorded trade price is shown as an estimate. This is decision support, not financial advice; small NSE stocks can be thin and scenario figures are assumptions, not predictions.";
  }

  function renderHero() {
    var m = model, s = m.summary;
    $("#heroVal").textContent = money(s.account);
    var balanceMix = $("#balanceMix");
    balanceMix.hidden = s.account <= 0 || s.cash < 0 || s.holdings < 0;
    if (!balanceMix.hidden) { balanceMix.firstElementChild.style.width = (100 - s.cashPct) + "%"; }
    $("#heroSplit").textContent = money(s.holdings) + " in shares and " + money(s.cash) + " in cash (" + nf(s.cashPct, 1) + "%)"
      + (m.missingQuotes.length ? " · estimated price for " + m.missingQuotes.join(", ") : "");
    var pl = $("#heroPL");
    pl.className = "hero-pl num " + cls(s.pl);
    pl.textContent = "Shares " + money(s.pl, { plus: true }) + " (" + pct(s.plPct) + ") against the " + money(s.cost) + " paid";
    var since = $("#heroSince"), first = m.series[0];
    if (first && m.series.length > 1) {
      var d = s.holdings - first.value;
      since.textContent = "Shares are " + (d >= 0 ? "up " : "down ") + money(Math.abs(d)) + " (" + pct(Math.abs(d / first.value * 100), false) + ") since " + dLabel(first.date) + ", when they were worth " + money(first.value);
    } else { since.textContent = ""; }
    heroChart();
  }

  function renderDailyChanges() {
    var select = $("#dailyInstrument"), selected = select.value;
    var dates = quotedDates();
    var tickers = Array.from(new Set(D.portfolio.trades.map(function (trade) { return trade.ticker; }))).sort();
    if (select.options.length !== tickers.length + 1 || tickers.some(function (ticker, i) { return select.options[i + 1].value !== ticker; })) {
      select.replaceChildren(new Option("Share holdings", ""));
      tickers.forEach(function (ticker) { select.add(new Option(ticker + " · price per share", ticker)); });
      select.value = tickers.includes(selected) ? selected : "";
    }
    var rows = calc.dailyComparisons(D.portfolio.trades, dates, select.value);
    var last = rows[rows.length - 1], delta = $("#dailyDelta"), period = $("#dailyPeriod");
    $("#dailyValue").textContent = last && last.value !== null ? money(last.value) : "—";
    delta.textContent = last && last.delta !== null ? money(last.delta, { plus: true }) +
      (last.percent === null ? "" : " (" + pct(last.percent) + ")") : "—";
    delta.className = "num " + (last && last.delta !== null ? cls(last.delta) : "");
    period.textContent = last && last.previousDate ? dFull(last.previousDate) + " to " + dFull(last.date) :
      last ? "First saved date · " + dFull(last.date) : "Waiting for dated quotes";
    $("#dailyNote").textContent = select.value ? "Changes use the recorded price per share on each date." :
      "Share values include buys and sells recorded by each date. Cash is excluded.";
    $("#dailyCoverage").textContent = !select.value && !D.portfolio.trades.length ? "Add a trade to see daily holdings values." :
      !last || !last.previousDate ? "Two dated quotes are needed for a comparison." :
      last.delta === null ? "A comparable value is unavailable for one or both dates." : "";
    $("#dailyHistory").hidden = !rows.length;
    $("#dailyRows").innerHTML = rows.slice().reverse().map(function (row) {
      return '<tr><th scope="row">' + esc(dFull(row.date)) + '</th><td class="num">' +
        (row.value === null ? 'Unavailable' : money(row.value)) + '</td><td class="num ' + cls(row.delta) + '">' +
        (row.delta === null ? '—' : money(row.delta, { plus: true })) + '</td><td class="num ' + cls(row.delta) + '">' +
        (row.percent === null ? '—' : pct(row.percent)) + '</td></tr>';
    }).join("");
  }

  function renderPulse() {
    var m = model, s = m.summary, top = m.conc.top;
    var returnValue = s.plPct, returnBar = $("#pulseReturnBar");
    var returnWidth = Math.min(50, Math.abs(returnValue));
    returnBar.style.width = returnWidth + "%";
    returnBar.style.left = returnValue < 0 ? (50 - returnWidth) + "%" : "50%";
    returnBar.className = returnValue < 0 ? "neg" : "pos";
    $("#pulseReturn").textContent = pct(returnValue);
    $("#pulseReturn").className = "pulse-value num " + cls(returnValue);
    $("#pulseReturnGauge").setAttribute("aria-label", "Share return on recorded cost: " + pct(returnValue) + ". The gauge is scaled to plus or minus 50 percent.");
    $("#pulseReturnNote").textContent = "Recorded trade fees total " + money(m.fees.totalFees) + "; selling-cost estimate is shown separately.";

    var accountShare = s.account > 0 && top ? top.val / s.account * 100 : 0;
    $("#pulseExposure").textContent = top ? top.ticker + " · " + nf(accountShare, 1) + "% of account" : "No stock positions";
    $("#pulseExposure").className = "pulse-value" + (accountShare >= 35 ? " pulse-watch" : "");
    $("#pulseExposureBar").style.transform = "scaleX(" + Math.max(0, Math.min(100, accountShare)) / 100 + ")";
    $("#pulseExposureNote").textContent = top
      ? "A 10% move up or down would change account value by about " + money(top.val * 0.1) + "."
      : "Holdings appear after trades are recorded.";

    var pricedCount = m.rows.filter(function (row) { return !row.estimated; }).length;
    var rowCount = m.rows.length;
    var coverage = rowCount ? pricedCount / rowCount * 100 : 0;
    $("#pulseCoverage").textContent = rowCount ? pricedCount + " of " + rowCount + " positions priced" : "No stock positions";
    $("#pulseCoverage").className = "pulse-value" + (pricedCount < rowCount || m.stale.length ? " pulse-watch" : "");
    $("#pulseCoverageBar").style.transform = "scaleX(" + coverage / 100 + ")";
    $("#pulseCoverageNote").textContent = !rowCount
      ? "No stock quotes are needed yet."
      : (pricedCount < rowCount
        ? "Estimated from last trade: " + m.missingQuotes.join(", ") + "."
        : "Every holding has a quote in this snapshot.") + (m.stale.length ? " Older quote: " + m.stale.join(", ") + "." : "");

    var afterCosts = s.netLiq + s.cash;
    $("#pulseExit").textContent = money(afterCosts, { d: 0 });
    $("#pulseExitNote").textContent = rowCount
      ? "Includes cash; subtracts about " + money(s.exitCost) + " in the assumed " + nf(s.exitFeePct, 1) + "% sale fee."
      : "Cash balance only; no share-sale fee assumed.";
  }

  function heroChart() {
    var m = model, host = $("#chHero"), allPts = m.series, pts = history.filterSeriesByRange(allPts, state.historyRange);
    var chartPanel = host.closest(".hero-chart");
    chartPanel.classList.toggle("awaiting-history", !allPts.length);
    $("#historyData").parentElement.hidden = !allPts.length;
    $("#heroChartTitle").textContent = "Share value history";
    var snaps = marketSnapshotsByDate();
    var latest = snaps[snaps.length - 1];
    var missingChartQuotes = latest
      ? calc.buildPositions(D.portfolio.trades.filter(function (trade) { return trade.date <= latest.date; }), latest.quotes || {}).rows.filter(function (row) { return row.estimated; }).map(function (row) { return row.ticker; })
      : [];
    $("#historyStatus").textContent = latest
      ? history.statusText(latest, backend.marketData) + (missingChartQuotes.length ? " Missing market quotes for " + missingChartQuotes.join(", ") + "; incomplete portfolio values are not plotted." : "")
      : (backend.marketData && backend.marketData.available
        ? "No API price snapshot has been saved yet. Your first complete quote update will appear here."
        : "NSE quote refresh is not configured. This chart will start after it is configured and prices are refreshed.");
    if (!m.series.length) {
      var emptyHistory = missingChartQuotes.length
        ? "No complete portfolio-value point is plotted because the latest market snapshot is missing quotes for " + esc(missingChartQuotes.join(", ")) + ". A point will appear when the API returns prices for every holding."
        : (backend.marketData && backend.marketData.available
          ? "Your first complete market snapshot will start the chart. Each new quote date adds a comparison against recorded investment cost."
          : "Once NSE quote refresh is configured, complete daily snapshots will build this chart against your recorded investment cost.");
      host.innerHTML = '<p class="sub">' + emptyHistory + "</p>";
      $("#historyData").innerHTML = "";
      $("#historyRange").textContent = missingChartQuotes.length
        ? "Waiting for complete market coverage · missing " + missingChartQuotes.join(", ")
        : "No complete API portfolio value snapshots are available yet.";
      return;
    }
    var selectedRange = state.historyRange === "all" ? "All available history" : state.historyRange.toUpperCase();
    $("#historyRange").textContent = pts.length === 1
      ? selectedRange + " · 1 complete API snapshot · " + dFull(pts[0].date) + (state.historyRange === "all" ? ". Later refreshes will extend the history." : ". Choose All to view every stored snapshot.")
      : selectedRange + " · " + pts.length + (state.historyRange === "all" ? " complete API snapshots · " : " of " + allPts.length + " complete API snapshots · ")
        + dFull(pts[0].date) + " to " + dFull(pts[pts.length - 1].date)
        + (state.historyRange === "all" ? "." : ". Earlier snapshots remain available in All.");
    var W = width(host), vals = pts.map(function (p) { return conv(p.value); }), costs = pts.map(function (p) { return conv(p.cost); });
    var all = vals.concat(costs), mn = Math.min.apply(null, all), mx = Math.max.apply(null, all), pad = (mx - mn) * 0.25 || mx * 0.01;
    var x0 = calc.dayNumber(pts[0].date), x1 = calc.dayNumber(pts[pts.length - 1].date);
    if (x0 === x1) { x0 -= 1; x1 += 1; }
    var d = state.cur === "KES" ? 0 : 1;
    host.innerHTML = charts.line({
      w: W, h: 215, x0: x0, x1: x1, yMin: mn - pad, yMax: mx + pad * 0.6,
      aria: "Value of your shares from saved NSE API snapshots compared with your recorded investment cost, showing " + selectedRange,
      xTicks: historyTicks(pts, W),
      series: [
        { pts: pts.map(function (p, i) { return { x: calc.dayNumber(p.date), y: costs[i] }; }), step: true, color: "var(--gold)", dash: true, w: 2 },
        { pts: pts.map(function (p, i) {
          return {
            x: calc.dayNumber(p.date), y: vals[i], l: nf(vals[i], d),
            a: i === 0 ? "start" : (i === pts.length - 1 ? "end" : "middle"),
            t: dLabel(p.date) + (p.asOf ? " · " + p.asOf : "") + " · " + (p.source || p.label || "Stored snapshot")
              + (p.cachedAt ? " · shared cache " + p.cachedAt : "") + ": " + money(p.value)
          };
        }), color: "var(--green)", dots: true }
      ],
      notes: [{ x: x1, y: costs[costs.length - 1], t: "Paid " + nf(costs[costs.length - 1], d), a: "end", dy: -6 }]
    });
    $("#historyData").innerHTML = '<div class="tablewrap"><table style="min-width:0"><thead><tr><th>Date</th><th>Provider time</th><th>Shares value (' + esc(state.cur) + ')</th><th>Cost (' + esc(state.cur) + ')</th><th class="left">Source</th></tr></thead><tbody>' + pts.map(function (p) {
      return "<tr><td>" + esc(dFull(p.date)) + "</td><td>" + esc(formatSnapshotTime({ asOf: p.asOf }) || "Date only") + "</td><td class=\"num\">" + money(p.value) + "</td><td class=\"num\">" + money(p.cost) + "</td><td class=\"left\">" + esc(p.source || p.label || "Stored snapshot") + "</td></tr>";
    }).join("") + "</tbody></table></div>";
  }

  function renderKpis() {
    var m = model, s = m.summary, day = m.day;
    var dayVal = day.count ? money(day.value, { plus: true }) : "n/a";
    var daySub = day.count ? pct(day.pct) + (day.excluded.length ? ", excluding " + day.excluded.join(", ") : "") : "No reported move in this snapshot";
    var items = [
      ["Share-sale proceeds", money(s.netLiq), "After a " + nf(s.exitFeePct, 1) + "% exit-fee assumption", ""],
      ["Shares", money(s.holdings), m.rows.length + " stocks, " + calc.sum(m.rows, function (r) { return r.shares; }) + " shares", ""],
      ["Cash", money(s.cash), nf(s.cashPct, 1) + "% of the account", ""],
      ["Gain or loss on shares", money(s.pl, { plus: true }), pct(s.plPct) + " on cost", cls(s.pl)],
      ["Reported market move", dayVal, daySub, day.count ? cls(day.value) : ""],
      ["Fees paid", money(s.fees), "Without them: " + money(s.plPre, { plus: true }), ""]
    ];
    $("#kpis").innerHTML = items.map(function (i) {
      return "<div><dt>" + i[0] + '</dt><dd class="num ' + i[3] + '">' + i[1] + "<small>" + i[2] + "</small></dd></div>";
    }).join("");
  }

  function renderInsights() {
    var m = model;
    if (!m.rows.length && !m.trades.length) {
      $("#headline").textContent = "Your portfolio is ready when you are. No stock holdings or trades are recorded yet.";
      $("#notes").innerHTML = '<div class="panel empty-state"><h3>No holdings yet</h3><p class="sub">No sample balance or trades have been added. ' + (m.summary.cash ? "Your recorded cash balance is " + money(m.summary.cash) + ". " : "") + 'Market-reference instruments below can be pinned to this device without changing your account.</p></div>';
      $("#moreNotes").hidden = true;
      $("#moreNotesContent").innerHTML = "";
      return;
    }
    $("#headline").textContent = insightsLib.headline(m, fmtF());
    function renderNote(n) {
      var facts = n.facts && n.facts.length ? '<div class="facts num">' + n.facts.map(function (f) { return "<div><span>" + esc(f[0]) + "</span><b>" + esc(f[1]) + "</b></div>"; }).join("") + "</div>" : "";
      var checks = n.checks && n.checks.length ? '<ul class="checks">' + n.checks.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") + "</ul>" : "";
      return '<article class="note-card" data-level="' + n.level + '"><div class="note-head"><span class="pill">' + LEVEL_LABEL[n.level] + '</span><span class="note-area">' + esc(n.area) + "</span></div><h3>" + esc(n.title) + "</h3>" + facts + '<details class="note-details"><summary>Why it matters and what to check</summary><p>' + esc(n.body) + "</p>" + checks + '<span class="src-line">Based on: ' + esc(n.source) + "</span></details></article>";
    }
    var featured = m.notes.slice(0, 3), additional = m.notes.slice(3);
    $("#notes").innerHTML = featured.map(renderNote).join("");
    $("#moreNotes").hidden = !additional.length;
    $("#moreNotesSummary").textContent = "See " + additional.length + " more " + (additional.length === 1 ? "signal" : "signals");
    $("#moreNotesContent").innerHTML = additional.map(renderNote).join("");
  }

  function renderWaterfall() {
    var m = model, host = $("#chWaterfall"), rawSteps = calc.waterfall(m.rows, m.summary);
    var steps = rawSteps.map(function (s) {
      return { label: s.label, kind: s.kind, start: conv(s.start), end: conv(s.end), value: conv(s.value) };
    });
    if (!m.rows.length && !m.summary.fees) {
      host.innerHTML = '<p class="sub">No holdings or fees are recorded yet.</p>';
      $("#waterfallData").innerHTML = '<p class="sub">No contribution data is available yet.</p>';
      return;
    }
    $("#wfSub").textContent = "Net " + money(m.summary.pl, { plus: true }) + ": fees first, then each stock's price move before fees";
    host.innerHTML = charts.waterfall({ w: width(host), h: 270, steps: steps, fmt: function (v) { return numFmt(v, true, 2); }, aria: "Bridge from fees and each stock's price move to the net gain or loss" });
    $("#waterfallData").innerHTML = '<div class="tablewrap"><table><caption class="sr-only">Portfolio value change contributions</caption><thead><tr><th scope="col" class="left">Contribution</th><th scope="col">Change</th><th scope="col">Running total</th></tr></thead><tbody>' +
      rawSteps.map(function (step) {
        return '<tr><th scope="row" class="left">' + esc(step.label) + '</th><td class="num ' + cls(step.value) + '">' + money(step.value, { plus: true }) + '</td><td class="num">' + money(step.end) + '</td></tr>';
      }).join("") + '</tbody></table></div>';
  }

  function renderPlBars() {
    var rows = model.rows, max = Math.max.apply(null, rows.map(function (r) { return Math.abs(r.pl); }).concat([1]));
    $("#plBars").innerHTML = rows.length ? rows.map(function (r) {
      var w = Math.abs(r.pl) / max * 50;
      return '<div class="plrow"><b>' + esc(r.ticker) + '</b><div class="plbar" aria-hidden="true"><i class="' + (r.pl < 0 ? "n" : "p") + '" style="' + (r.pl < 0 ? "right" : "left") + ":50%;width:" + w + '%"></i></div><span class="plval num ' + cls(r.pl) + '">' + money(r.pl, { plus: true }) + " (" + pct(r.plPct) + ")</span></div>";
    }).join("") : '<p class="sub">No stock performance to compare yet.</p>';
    $("#plBarsData").innerHTML = rows.length
      ? '<div class="tablewrap"><table><caption class="sr-only">Gain or loss by stock against recorded cost</caption><thead><tr><th scope="col" class="left">Stock</th><th scope="col">Gain or loss</th><th scope="col">Return</th></tr></thead><tbody>' +
        rows.slice().sort(function (a, b) { return b.pl - a.pl; }).map(function (r) {
          return '<tr><th scope="row" class="left">' + esc(r.ticker) + '</th><td class="num ' + cls(r.pl) + '">' + money(r.pl, { plus: true }) + '</td><td class="num ' + cls(r.plPct) + '">' + pct(r.plPct) + '</td></tr>';
        }).join("") + '</tbody></table></div>'
      : '<p class="sub">No stock performance to compare yet.</p>';
  }

  function renderDeploy() {
    var host = $("#chDeploy"), steps = calc.cumulativeBuys(D.portfolio.trades);
    if (!steps.length) {
      host.innerHTML = '<p class="sub">The contribution history will appear after trades are recorded.</p>';
      $("#deployData").innerHTML = '<p class="sub">No buy contributions are recorded yet.</p>';
      return;
    }
    $("#deployData").innerHTML = '<div class="tablewrap"><table><caption class="sr-only">Cumulative amount paid for shares by date</caption><thead><tr><th scope="col" class="left">Date</th><th scope="col">Paid on date</th><th scope="col">Cumulative paid</th></tr></thead><tbody>' +
      steps.map(function (step) {
        return '<tr><th scope="row" class="left">' + longDate(step.date) + '</th><td class="num">' + money(step.added) + '</td><td class="num">' + money(step.cum) + '</td></tr>';
      }).join("") + '</tbody></table></div>';
    var first = steps[0].date, last = steps[steps.length - 1].date, asOf = model.asOf;
    var x0 = calc.dayNumber(first) - 3, x1 = calc.dayNumber(asOf > last ? asOf : last) + 3;
    var total = steps[steps.length - 1].cum, d = state.cur === "KES" ? 0 : 1;
    var pts = [{ x: x0, y: 0 }];
    steps.forEach(function (st, i) {
      var y = conv(st.cum);
      pts.push({ x: calc.dayNumber(st.date), y: y, l: (i === 0 || i === steps.length - 1 || i === steps.length - 3) ? nf(y, d) : "", a: i === 0 ? "start" : (i === steps.length - 1 ? "end" : "middle"), t: dLabel(st.date) + ": " + money(st.cum) + " paid in total" });
    });
    var tick = [], cur = new Date(x0 * 864e5); cur = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() + 1, 1));
    while (cur.getTime() / 864e5 < x1) { tick.push({ x: cur.getTime() / 864e5, l: MON[cur.getUTCMonth()] }); cur = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() + 1, 1)); }
    var cut = calc.addDays(last, -1), burst = calc.sum(steps.filter(function (s) { return s.date >= cut; }), function (s) { return s.added; });
    host.innerHTML = charts.line({
      w: width(host), h: 240, x0: x0, x1: x1, yMin: 0, yMax: conv(total) * 1.04,
      aria: "Cumulative amount paid for shares by date",
      xTicks: tick, series: [{ pts: pts, color: "var(--green)", step: true, area: true }, { pts: pts.slice(1), color: "var(--green)", dots: true, hidden: true }],
      notes: [
        { x: calc.dayNumber(cut) - 4, y: conv(total) * 0.64, t: nf(burst / total * 100, 0) + "% of the money", a: "end" },
        { x: calc.dayNumber(cut) - 4, y: conv(total) * 0.64, t: "went in on " + dLabel(cut) + " to " + dLabel(last), a: "end", dy: 15 }
      ]
    });
  }

  function renderAllocation() {
    var m = model, s = m.summary, slices = m.rows.map(function (r) { return { label: r.ticker, value: r.val, color: tcol(r.ticker) }; });
    if (!m.rows.length && !s.cash) {
      $("#chDonut").innerHTML = '<p class="sub empty-state">Allocation will appear when this account has holdings or cash.</p>';
      $("#legend").innerHTML = "";
      $("#allocationData").innerHTML = '<p class="sub">No account allocation is recorded yet.</p>';
      $("#sectors").innerHTML = '<p class="sub">No sector exposure is recorded yet.</p>';
      $("#sectorData").innerHTML = '<p class="sub">No sector data is available yet.</p>';
      $("#conc").innerHTML = '<p class="sub">Concentration metrics need at least one holding.</p>';
      return;
    }
    slices.push({ label: "Cash", value: s.cash, color: "var(--t-cash)" });
    $("#chDonut").innerHTML = charts.donut({ size: 220, slices: slices, center: [money(s.account, { d: 0 }), "account"], aria: "Account split between stocks and cash" });
    $("#legend").innerHTML = slices.map(function (x) {
      return '<div><i class="dot" style="background:' + x.color + '"></i><span>' + esc(x.label) + ' <span class="sub num">' + money(x.value) + '</span></span><b class="num">' + nf(s.account > 0 ? x.value / s.account * 100 : 0, 1) + "%</b></div>";
    }).join("");
    var allocationRows = slices.map(function (x) {
      return '<tr><th scope="row" class="left">' + esc(x.label) + '</th><td class="num">' + money(x.value) + '</td><td class="num">' + nf(s.account > 0 ? x.value / s.account * 100 : 0, 1) + '%</td></tr>';
    }).join("");
    $("#allocationData").innerHTML = '<div class="tablewrap"><table><caption class="sr-only">Account allocation by holding and cash</caption><thead><tr><th scope="col" class="left">Asset</th><th scope="col">Value</th><th scope="col">Account weight</th></tr></thead><tbody>' + allocationRows +
      '<tr><th scope="row" class="left">Total account</th><td class="num">' + money(s.account) + '</td><td class="num">' + (s.account > 0 ? '100.0%' : '—') + '</td></tr></tbody></table></div>';
    var sec = calc.sectorExposure(m.rows, m.stocks, s.cash);
    $("#sectors").innerHTML = sec.map(function (x) {
      var p = s.account > 0 ? x.value / s.account * 100 : 0;
      return '<div class="hbar"><span>' + esc(x.sector) + '</span><div class="track" aria-hidden="true"><i class="' + (x.sector === "Cash" ? "cash" : "") + '" style="width:' + p + '%"></i></div><span class="num">' + nf(p, 1) + "%</span></div>";
    }).join("") || '<p class="sub">No sector exposure is recorded yet.</p>';
    $("#sectorData").innerHTML = sec.length
      ? '<div class="tablewrap"><table><caption class="sr-only">Sector exposure as a share of total account value</caption><thead><tr><th scope="col" class="left">Sector</th><th scope="col">Value</th><th scope="col">Account weight</th></tr></thead><tbody>' +
        sec.map(function (x) {
          return '<tr><th scope="row" class="left">' + esc(x.sector) + '</th><td class="num">' + money(x.value) + '</td><td class="num">' + nf(s.account > 0 ? x.value / s.account * 100 : 0, 1) + '%</td></tr>';
        }).join("") + '</tbody></table></div>'
      : '<p class="sub">No sector data is available yet.</p>';
    var c = m.conc, top = c.top;
    if (!top) { $("#conc").innerHTML = '<p class="sub">No stock holdings are recorded. Cash is shown separately.</p>'; return; }
    var two = m.rows.length > 1 ? m.rows[0].weight + m.rows[1].weight : 100;
    var hhi = c.hhi * 10000, equal = 10000 / m.rows.length;
    $("#conc").innerHTML = [
      [top.ticker + ": " + nf(top.weight, 1) + "%", "of share holdings; " + nf(s.account > 0 ? top.val / s.account * 100 : 0, 1) + "% of the whole account"],
      [nf(two, 1) + "%", "of share holdings in the two largest positions"],
      [nf(c.effective, 1) + " of " + m.rows.length, "effective positions, equivalent to this many equal-sized holdings"],
      [nf(hhi, 0), "Herfindahl index of holdings; " + nf(equal, 0) + " is the equal-weight reference for this number of stocks"]
    ].map(function (x) { return '<div class="stat"><b class="num">' + esc(x[0]) + "</b><span>" + x[1] + "</span></div>"; }).join("");
  }

  function renderHoldings() {
    var m = model, s = m.summary, maxW = Math.max.apply(null, m.rows.map(function (r) { return r.weight; })), cn = state.cur === "KES" ? "KSh" : state.cur;
    var query = state.holdingSearch.trim().toLowerCase();
    var rows = m.rows.filter(function (r) {
      var name = (m.stocks[r.ticker] && m.stocks[r.ticker].name) || "";
      return !query || r.ticker.toLowerCase().indexOf(query) >= 0 || name.toLowerCase().indexOf(query) >= 0;
    }).slice();
    rows.sort(function (a, b) {
      var av = state.holdingSort === "pl" ? a.pl : (state.holdingSort === "weight" ? a.weight : (state.holdingSort === "ticker" ? a.ticker : a.val));
      var bv = state.holdingSort === "pl" ? b.pl : (state.holdingSort === "weight" ? b.weight : (state.holdingSort === "ticker" ? b.ticker : b.val));
      if (state.holdingSort === "ticker") { return av < bv ? -1 : (av > bv ? 1 : 0); }
      return bv - av;
    });
    var pricedCount = m.rows.filter(function (row) { return !row.estimated; }).length;
    var rowCount = m.rows.length;
    var staleCount = m.stale.length;
    $("#holdingsMarketValue").textContent = money(s.holdings);
    $("#holdingsMarketNote").textContent = "Shares only · " + money(s.cash) + " cash shown in account value";
    $("#holdingsCost").textContent = money(s.cost);
    $("#holdingsReturn").textContent = money(s.pl, { plus: true });
    $("#holdingsReturn").className = "num " + cls(s.pl);
    $("#holdingsReturnNote").textContent = pct(s.plPct) + " against recorded cost";
    $("#holdingsCoverage").textContent = rowCount ? pricedCount + " / " + rowCount : "—";
    $("#holdingsCoverage").className = "num" + (pricedCount < rowCount || staleCount ? " coverage-warning" : "");
    $("#holdingsCoverageNote").textContent = !rowCount
      ? "No stock positions recorded"
      : (rowCount - pricedCount) + " estimated · " + staleCount + " older quote" + (staleCount === 1 ? "" : "s") + (m.asOf ? " · snapshot " + dFull(m.asOf) : "");
    $("#holdingCount").textContent = query
      ? "Showing " + rows.length + " of " + rowCount + " holdings"
      : rowCount + " holding" + (rowCount === 1 ? "" : "s");
    $("#clearHoldingSearch").hidden = !query;
    var body = rows.map(function (r) {
      var st = m.stocks[r.ticker] || {}, hasRange = Number.isFinite(st.lo52) && Number.isFinite(st.hi52) && st.hi52 > st.lo52;
      var pos = calc.rangePosition(r.px, st.lo52, st.hi52);
      var chg = r.change === null ? "" : ' <span class="' + cls(r.change) + '" title="Provider-reported change per share">(' + numFmt(r.change, true, 2) + (r.changePct === null ? "" : " · " + pct(r.changePct)) + ")</span>";
      var quoteStatus = r.estimated
        ? '<span class="quote-status status-estimated" title="No market quote is available; the displayed price falls back to the last recorded trade price">Estimated · last trade</span>'
        : !r.quoteDate
          ? '<span class="quote-status status-unknown" title="A price is available, but its quote date is not recorded">Date unavailable</span>'
          : r.quoteDate !== m.asOf
            ? '<span class="quote-status status-stale" title="This quote date differs from the latest available portfolio snapshot">' + esc(dLabel(r.quoteDate)) + ' · older</span>'
            : '<span class="quote-status status-current" title="Quote date matches the latest available portfolio snapshot">Snapshot date</span>';
      var m6 = typeof st.chg6m === "number" ? '<span class="' + cls(st.chg6m) + '">' + pct(st.chg6m) + "</span>" : "n/a";
      var range = !hasRange
        ? '<span class="rng num" title="No valid saved 52-week range is available">n/a</span>'
        : pos === null
        ? '<span class="rng num" title="The selected quote is outside the saved 52-week range">' + nf(st.lo52, 2) + "–" + nf(st.hi52, 2) + ' <span class="tag">Check range</span></span>'
        : '<span class="rng num">' + nf(st.lo52, 2) + '<span class="track"><b style="left:' + pos + '%"></b></span>' + nf(st.hi52, 2) + "</span>";
      return "<tr>" +
        '<td class="stk" data-label="Stock"><b>' + r.ticker + '</b><span class="sub">' + esc(st.name || "") + "</span></td>" +
        '<td class="num" data-label="Shares">' + nf(r.shares, 0) + "</td>" +
        '<td class="num" data-label="Average cost (KSh)">' + nf(r.avg, 2) + "</td>" +
        '<td class="num" data-label="Price (KSh)"><span>' + nf(r.px, 2) + chg + "</span></td>" +
        '<td data-label="Quote status">' + quoteStatus + "</td>" +
        '<td class="num" data-label="Value (' + cn + ')">' + numFmt(conv(r.val), false, 2) + "</td>" +
        '<td class="num" data-label="Share of holdings"><span><span class="wbar" style="width:' + (r.weight / maxW * 36) + 'px"></span>' + nf(r.weight, 1) + "%</span></td>" +
        '<td class="num ' + cls(r.pl) + '" data-label="Gain or loss (' + cn + ')">' + numFmt(conv(r.pl), true, 2) + "</td>" +
        '<td class="num ' + cls(r.pl) + '" data-label="Return on cost">' + pct(r.plPct) + "</td>" +
        '<td data-label="52-week range">' + range + "</td>" +
        '<td class="num" data-label="Six months">' + m6 + "</td></tr>";
    }).join("");
    var total = query || !m.rows.length ? "" : '<tr><td class="stk" data-label="Stock"><b>Total shares</b></td><td class="num" data-label="Shares">' + nf(calc.sum(m.rows, function (r) { return r.shares; }), 0) + '</td><td data-label="Average cost"></td><td data-label="Price"></td><td class="num" data-label="Value (' + cn + ')"><b>' + numFmt(conv(s.holdings), false, 2) + '</b></td><td data-label="Quote status">Mixed</td><td class="num" data-label="Share">100%</td><td class="num ' + cls(s.pl) + '" data-label="Gain or loss"><b>' + numFmt(conv(s.pl), true, 2) + '</b></td><td class="num ' + cls(s.pl) + '" data-label="Return"><b>' + pct(s.plPct) + "</b></td><td></td><td></td></tr>";
    var empty = query ? "No holdings match this filter." : "No holdings are recorded yet.";
    $("#holdTable").setAttribute("aria-label", "Portfolio holdings and quote details");
    $("#holdTable").innerHTML = "<caption class=\"sr-only\">Portfolio holdings with share quantity, average cost, saved price, market value, weight, return and reference range</caption><thead><tr><th scope=\"col\">Stock</th><th scope=\"col\">Shares</th><th scope=\"col\">Avg cost (KSh)</th><th scope=\"col\">Price (KSh)</th><th scope=\"col\">Quote status</th><th scope=\"col\">Value (" + cn + ")</th><th scope=\"col\">Share</th><th scope=\"col\">Gain or loss (" + cn + ")</th><th scope=\"col\">Return</th><th scope=\"col\">52-week range (KSh)</th><th scope=\"col\">6 months</th></tr></thead><tbody>" + (body || '<tr><td colspan="11" class="wrap">' + empty + "</td></tr>") + total + "</tbody>";
  }

  function renderWatchlist() {
    var instruments = Object.keys(model.stocks).map(function (ticker) {
      return { ticker: ticker, meta: model.stocks[ticker] || {}, watch: false };
    });
    Object.keys(model.watch).forEach(function (ticker) {
      if (!model.stocks[ticker]) { instruments.push({ ticker: ticker, meta: model.watch[ticker] || {}, watch: true }); }
    });
    instruments.sort(function (a, b) { return a.ticker < b.ticker ? -1 : (a.ticker > b.ticker ? 1 : 0); });
    var query = state.instrumentSearch.trim().toLowerCase();
    var matches = instruments.filter(function (item) {
      return !query || item.ticker.toLowerCase().indexOf(query) >= 0 || String(item.meta.name || "").toLowerCase().indexOf(query) >= 0;
    });
    var snap = model.snap;
    $("#watchAdd").innerHTML = '<option value="">Pin an instrument…</option>' + instruments.filter(function (item) {
      return state.watchlist.indexOf(item.ticker) < 0;
    }).map(function (item) {
      return '<option value="' + esc(item.ticker) + '">' + esc(item.ticker + " · " + (item.meta.name || "Name unavailable")) + "</option>";
    }).join("");
    $("#watchTable").innerHTML = "<thead><tr><th class=\"left\">Instrument</th><th>Saved price (KSh)</th><th>Move</th><th>Quote date</th><th class=\"left\">Reference</th><th>Watchlist</th><th>Explore</th></tr></thead><tbody>" + matches.map(function (item) {
      var q = (snap.quotes && snap.quotes[item.ticker]) || model.watch[item.ticker] || null;
      var date = q && (q.asOf || q.date) || (q ? snap.date : "");
      var price = q && typeof q.price === "number" ? nf(q.price, 2) : "n/a";
      var move = q && typeof q.changePct === "number" ? '<span class="' + cls(q.changePct) + '">' + pct(q.changePct) + "</span>" : "n/a";
      var action = state.watchlist.indexOf(item.ticker) >= 0
        ? '<button type="button" class="btn ghost watch-toggle" data-watch-remove="' + esc(item.ticker) + '">Remove</button>'
        : '<button type="button" class="btn ghost watch-toggle" data-watch-add="' + esc(item.ticker) + '">Add</button>';
      var hasRange = Number.isFinite(item.meta.lo52) && Number.isFinite(item.meta.hi52) && item.meta.hi52 > item.meta.lo52;
      var quoteInRange = hasRange && q && typeof q.price === "number" && q.price >= item.meta.lo52 && q.price <= item.meta.hi52;
      var rangeFact = hasRange
        ? (quoteInRange ? "52-week range KSh " + nf(item.meta.lo52, 2) + "–" + nf(item.meta.hi52, 2) : (q && typeof q.price === "number" ? "52-week range unavailable: saved range conflicts with quote" : "Saved 52-week range KSh " + nf(item.meta.lo52, 2) + "–" + nf(item.meta.hi52, 2)))
        : "";
      var facts = [item.meta.sector || "", rangeFact, q && (q.source || item.watch ? "Saved reference quote" : "")].filter(Boolean).join(" · ");
      var explain = '<button type="button" class="btn ghost watch-toggle" data-explain="' + esc(item.ticker) + '" aria-label="Explain saved data for ' + esc(item.ticker) + '">Explain</button>';
      return '<tr><td class="left" data-label="Instrument"><b>' + esc(item.ticker) + '</b><span class="sub">' + esc(item.meta.name || "Company name unavailable") + "</span></td><td class=\"num\" data-label=\"Saved price (KSh)\">" + price + "</td><td class=\"num\" data-label=\"Move\">" + move + "</td><td data-label=\"Quote date\">" + (date ? esc(date) : "Not recorded") + '</td><td class="left" data-label="Reference">' + esc(facts || "Saved company metadata only") + "</td><td data-label=\"Watchlist\">" + action + "</td><td data-label=\"Explore\">" + explain + "</td></tr>";
    }).join("") + (matches.length ? "" : '<tr><td colspan="7" class="wrap">No saved market-reference instruments match this search.</td></tr>') + "</tbody>";
    $("#watchStatus").textContent = state.watchlist.length + " pinned on this device. Saved quote data only; a missing quote is shown as n/a.";
  }

  function renderScenarios() {
    var m = model, s = m.summary, host = $("#chScen"), mo = m.months, net = 1 - state.exitFee / 100;
    if (!m.rows.length) {
      host.innerHTML = '<p class="sub">Scenarios need at least one holding. Cash remains unchanged by stock-price assumptions.</p>';
      $("#scSub").textContent = "No holdings are available for this scenario.";
      $("#scTable").innerHTML = "";
      $("#scenarioPathData").replaceChildren();
      return;
    }
    function mk(path, color) { return { pts: path.map(function (p) { return { x: p.month, y: conv(p.total), t: calc.addMonths(m.asOf, p.month) + ": " + money(p.total) }; }), color: color }; }
    var bear = mk(m.scen.bear, "var(--red)"), base = mk(m.scen.base, "var(--blue)"), bull = mk(m.scen.bull, "var(--green)");
    var costLine = { pts: [{ x: 0, y: conv(s.cost) }, { x: mo, y: conv(s.cost) }], color: "var(--gold)", dash: true, w: 2 };
    var lo = Math.min(conv(m.scen.bear[mo].total), conv(s.cost)) * 0.985, hi = Math.max(conv(m.scen.bull[mo].total), conv(s.cost)) * 1.015;
    var ticks = []; for (var i = 0; i <= mo; i++) { var iso = calc.addMonths(m.asOf, i); ticks.push({ x: i, l: MON[+iso.slice(5, 7) - 1], a: i === 0 ? "start" : (i === mo ? "end" : "middle") }); }
    host.innerHTML = charts.line({ w: width(host), h: 270, ml: 58, x0: 0, x1: mo, yMin: lo, yMax: hi, xTicks: ticks, series: [bear, base, bull, costLine], band: [0, 2], aria: "Value of shares under bear, base and bull scenarios against what you paid" });
    $("#scSub").textContent = "From " + dLabel(m.asOf) + " to " + dLabel(calc.addMonths(m.asOf, mo)) + ". Each stock moves in a straight line to its end figure. Value of shares plus dividends" + (state.divOn ? " (expected dividends counted)" : " (dividends not counted)") + ".";
    function cell(k, fn, c) { var e = m.scen[k][mo]; return '<td class="num ' + (c ? cls(c(e)) : "") + '">' + fn(e) + "</td>"; }
    function row(label, fn, c) { return "<tr><td>" + label + "</td>" + ["bear", "base", "bull"].map(function (k) { return cell(k, fn, c); }).join("") + "</tr>"; }
    $("#scTable").innerHTML = "<caption class=\"sr-only\">Six-month scenario outcomes at " + dLabel(calc.addMonths(m.asOf, mo)) + "</caption><thead><tr><th scope=\"col\">On " + dLabel(calc.addMonths(m.asOf, mo)) + "</th><th scope=\"col\" class=\"sc-bear\">Bear</th><th scope=\"col\" class=\"sc-base\">Base</th><th scope=\"col\" class=\"sc-bull\">Bull</th></tr></thead><tbody>" +
      row("Value of shares", function (e) { return money(e.holdings); }) +
      row("Dividends, after tax", function (e) { return money(e.dividends); }) +
      row("Cash", function (e) { return money(s.cash); }) +
      row("<b>Account value</b>", function (e) { return "<b>" + money(e.account) + "</b>"; }) +
      row("Account against today", function (e) { return money(e.account - s.account, { plus: true }) + " (" + pct(s.account ? (e.account / s.account - 1) * 100 : 0) + ")"; }, function (e) { return e.account - s.account; }) +
      row("Shares against what you paid", function (e) { return money(e.total - s.cost, { plus: true }) + " (" + pct(s.cost ? (e.total / s.cost - 1) * 100 : 0) + ")"; }, function (e) { return e.total - s.cost; }) +
      row("Same, after exit fee", function (e) { return money(e.holdings * net + e.dividends - s.cost, { plus: true }); }, function (e) { return e.holdings * net + e.dividends - s.cost; }) +
      "</tbody>";
    var pathRows = [];
    for (var month = 0; month <= mo; month++) {
      var date = calc.addMonths(m.asOf, month), cases = ["bear", "base", "bull"];
      pathRows.push('<tr><th scope="row" class="left">' + esc(dLabel(date)) + '</th>' + cases.map(function (k) {
        var point = m.scen[k][month];
        return '<td class="num">' + money(point.total) + '</td><td class="num">' + money(point.account) + '</td>';
      }).join("") + '</tr>');
    }
    $("#scenarioPathData").innerHTML = '<div class="tablewrap"><table><caption class="sr-only">Monthly scenario values: share value plus dividends and total account value</caption><thead><tr><th scope="col" rowspan="2" class="left">Month</th><th scope="colgroup" colspan="2" class="sc-bear">Bear</th><th scope="colgroup" colspan="2" class="sc-base">Base</th><th scope="colgroup" colspan="2" class="sc-bull">Bull</th></tr><tr><th scope="col">Shares + dividends</th><th scope="col">Account</th><th scope="col">Shares + dividends</th><th scope="col">Account</th><th scope="col">Shares + dividends</th><th scope="col">Account</th></tr></thead><tbody>' + pathRows.join("") + '</tbody></table></div>';
  }

  function renderShockTable() {
    var tickers = model.rows.map(function (r) { return r.ticker; });
    $("#shockTable").innerHTML = "<thead><tr><th>Stock</th><th class=\"sc-bear\">Bear %</th><th class=\"sc-base\">Base %</th><th class=\"sc-bull\">Bull %</th></tr></thead><tbody>" + tickers.map(function (t) {
      return "<tr><td><b>" + t + "</b></td>" + ["bear", "base", "bull"].map(function (k) {
        return '<td><input type="number" inputmode="decimal" step="1" data-k="' + k + '" data-t="' + t + '" value="' + (state.shocks[k][t] || 0) + '" aria-label="' + k + " case for " + t + ' in percent"></td>';
      }).join("") + "</tr>";
    }).join("") + "</tbody>";
    $("#exitFee").value = state.exitFee; $("#wht").value = state.wht; $("#divOn").checked = !!state.divOn;
  }

  function renderHeat() {
    var m = model, g = m.sens, maxAbs = 0;
    if (!m.rows.length) { $("#heatSub").textContent = "Stress cells need at least one stock holding."; $("#heat").innerHTML = ""; return; }
    g.cells.forEach(function (r) { r.forEach(function (c) { maxAbs = Math.max(maxAbs, Math.abs(c.pct)); }); });
    $("#heatSub").textContent = "Change in total account value (" + money(g.account) + ") when " + g.ticker + " moves by the amount on the left and every other holding by the amount on top. Cash stays flat.";
    var head = "<thead><tr><th>" + g.ticker + " / rest</th>" + g.cells[0].map(function (c) { return "<th>" + (c.b > 0 ? "+" : (c.b < 0 ? "\u2212" : "")) + Math.abs(c.b) + "%</th>"; }).join("") + "</tr></thead>";
    var body = g.cells.map(function (row) {
      var a = row[0].a;
      return "<tr><td class=\"rowh\">" + (a > 0 ? "+" : (a < 0 ? "\u2212" : "")) + Math.abs(a) + "%</td>" + row.map(function (c) {
        var p = maxAbs ? Math.min(62, Math.abs(c.pct) / maxAbs * 62) : 0, col = c.pct < 0 ? "var(--red)" : "var(--green)";
        return '<td class="num" style="background:color-mix(in srgb,' + col + " " + p + '%,var(--surface))"><b>' + pct(c.pct) + "</b><br><span class=\"sub\">" + money(c.delta, { plus: true, d: 0 }) + "</span></td>";
      }).join("") + "</tr>";
    }).join("");
    $("#heat").innerHTML = head + "<tbody>" + body + "</tbody>";
  }

  function renderDepth() {
    var m = model, book = m.orderBook, host = $("#chDepth");
    if (!m.impact) { host.innerHTML = '<p class="sub">No order book is stored for your largest holding.</p>'; return; }
    var top = m.conc.top, lv = calc.depthSeries(book.bids);
    $("#bookSub").textContent = "Buyers waiting in " + book.ticker + ", from your screenshot taken at " + book.capturedAt + ". Treat it as a sketch.";
    host.innerHTML = charts.depth({ w: width(host), h: 250, levels: lv, ref: top.px, refLabel: "Quote " + nf(top.px, 2), mine: top.shares, mineLabel: "Your " + top.shares + " shares", yMax: Math.max(top.shares * 2, 60), aria: "Cumulative buy orders in the " + book.ticker + " order book compared with your position" });
    var input = $("#sellN");
    if (document.activeElement !== input) { input.value = state.sellN || top.shares; }
    renderSell();
  }

  function renderSell() {
    var m = model, out = $("#sellOut");
    if (!m.impact) { out.textContent = ""; return; }
    var top = m.conc.top, n = Math.max(1, Math.floor(+$("#sellN").value || 0)), r = calc.sellImpact(m.orderBook.bids, n, top.px);
    if (r.unfilled > 0) {
      out.textContent = "The sketch has only " + nf(r.filled, 0) + " shares of buyers, so a market order for " + nf(n, 0) + " would not fully fill. Use a limit order.";
      return;
    }
    out.textContent = "Selling " + nf(n, 0) + " at market would average KSh " + nf(r.avg, 2) + " a share. Against the KSh " + nf(top.px, 2) + " quote that is " + kes(r.shortfall) + " (" + nf(r.shortfallPct, 1) + "%) less, before fees. A limit order avoids it.";
  }

  function renderCosts() {
    var m = model, f = m.fees, s = m.summary, buys = f.rows.filter(function (r) { return r.side === "buy"; });
    var h1 = $("#chFees"), h2 = $("#chScatter"), narrow = width(h1) < 520;
    if (!buys.length) {
      $("#feeSub").textContent = "No buy transactions are recorded.";
      h1.innerHTML = '<p class="sub">Fee comparisons will appear after a buy is recorded.</p>';
      h2.innerHTML = '<p class="sub">There are no recorded buy orders to compare.</p>';
      $("#costStats").innerHTML = '<p class="sub">Cost analysis is not available yet.</p>';
      return;
    }
    $("#feeSub").textContent = "As a percentage of the share cost. The dashed line is your average, " + nf(f.avgPct, 2) + "%.";
    h1.innerHTML = charts.columns({
      w: width(h1), h: 250, aria: "Fee as a percentage of share cost on each buy", valFmt: function (v) { return nf(v, 2); }, yFmt: function (v) { return nf(v, 1); },
      items: buys.map(function (r) { return { l1: r.ticker, l2: narrow ? (+r.date.slice(8, 10)) + "/" + (+r.date.slice(5, 7)) : dLabel(r.date), value: r.feePct, color: r.fee <= 0.005 ? "var(--muted)" : "var(--gold)", tip: r.ticker + " " + dLabel(r.date) + ": fee " + money(r.fee) + " on " + money(r.gross) }; }),
      line: { value: f.avgPct, label: narrow ? "" : "Average " + nf(f.avgPct, 2) + "%" }
    });
    h2.innerHTML = charts.scatter({
      w: width(h2), h: 250, aria: "Order size against fee percentage", xLabel: "Order size (" + (state.cur === "KES" ? "KSh" : state.cur) + ")", xFmt: function (v) { return nf(v, 0); }, yFmt: function (v) { return nf(v, 1) + "%"; },
      points: buys.map(function (r) { return { x: conv(r.gross), y: r.feePct, label: r.ticker, color: r.fee <= 0.005 ? "var(--muted)" : "var(--gold)", t: r.ticker + ": " + money(r.gross) + " order, fee " + nf(r.feePct, 2) + "%" }; }),
      lines: [{ y: f.avgPct, label: "Average" }]
    });
    var round = f.avgPct + state.exitFee;
    $("#costStats").innerHTML = [
      [money(f.totalFees), "paid in fees on " + buys.length + " buys, " + nf(f.avgPct, 2) + "% of what the shares cost"],
      [nf(round, 1) + "%", "estimated round trip: this average on the way in plus your " + nf(state.exitFee, 1) + "% exit-fee assumption"],
      ["+" + nf(Math.max(0, s.breakevenPct), 1) + "%", "rise the shares need from here to return what you paid, after the exit fee"],
      [money(s.exitCost), "what selling everything now would cost at " + nf(state.exitFee, 1) + "%"]
    ].map(function (x) { return '<div class="stat"><b class="num">' + x[0] + "</b><span>" + x[1] + "</span></div>"; }).join("");
  }

  function renderRecords(updateImport) {
    var m = model, P = D.portfolio, X = D.prices, px = {};
    $("#exportTrades").disabled = !P.trades.length;
    m.rows.forEach(function (r) { px[r.ticker] = r.px; });
    var query = ($("#ledgerSearch").value || "").trim().toUpperCase();
    var side = $("#ledgerSide").value || "all";
    var allRows = m.fees.rows.slice().reverse();
    var rows = allRows.filter(function (r) {
      return (!query || r.ticker.toUpperCase().indexOf(query) >= 0)
        && (side === "all" || r.side === side);
    });
    var filteredGross = calc.sum(rows, function (r) { return r.gross; });
    var filteredFees = calc.sum(rows, function (r) { return r.fee; });
    var buys = rows.filter(function (r) { return r.side === "buy"; }).length;
    var sells = rows.length - buys;
    $("#ledgerSummary").innerHTML = [
      [rows.length + " of " + allRows.length, "trades shown"],
      [buys + " buys · " + sells + " sells", "within this view"],
      [money(filteredGross), "gross order value"],
      [money(filteredFees), "recorded fees"]
    ].map(function (item) { return '<div class="stat"><b class="num">' + item[0] + '</b><span>' + item[1] + '</span></div>'; }).join("");
    var body = rows.map(function (r) {
      var worth = r.side === "buy" && px[r.ticker] !== undefined ? r.qty * px[r.ticker] : null, pl = worth === null ? null : worth - r.total;
      return "<tr><td>" + dLabel(r.date) + " " + r.date.slice(0, 4) + "</td><td class=\"left\"><b>" + esc(r.ticker) + "</b></td><td class=\"left\">" + esc(r.side) + "</td><td class=\"num\">" + r.qty + "</td><td class=\"num\">" + nf(r.price, 2) + "</td><td class=\"num\">" + nf(r.fee, 2) + "</td><td class=\"num\">" + nf(r.feePct, 2) + "%</td><td class=\"num\">" + nf(r.total, 2) + "</td><td class=\"num\">" + (worth === null ? "" : nf(worth, 2)) + "</td><td class=\"num " + (pl === null ? "" : cls(pl)) + "\">" + (pl === null ? "" : numFmt(pl, true, 2)) + "</td><td class=\"num " + (pl === null ? "" : cls(pl)) + "\">" + (pl === null ? "" : pct((worth / r.total - 1) * 100)) + "</td></tr>";
    }).join("");
    var tg = m.fees.totalGross, tf = m.fees.totalFees;
    $("#ledger").innerHTML = "<caption class=\"sr-only\">Recorded stock trades, filtered by ticker and trade type</caption><thead><tr><th scope=\"col\">Date</th><th scope=\"col\" class=\"left\">Stock</th><th scope=\"col\" class=\"left\">Side</th><th scope=\"col\">Shares</th><th scope=\"col\">Price</th><th scope=\"col\">Fee</th><th scope=\"col\">Fee %</th><th scope=\"col\">Paid (KSh)</th><th scope=\"col\">Worth now</th><th scope=\"col\">Gain or loss</th><th scope=\"col\">Return</th></tr></thead><tbody>" + (body || '<tr><td colspan="11" class="wrap">' + (allRows.length ? "No trades match these filters." : "No trades recorded yet.") + '</td></tr>') + "</tbody>" + (rows.length ? '<tfoot><tr><td colspan="5">Filtered orders</td><td class="num">' + nf(filteredFees, 2) + '</td><td class="num">' + nf(filteredGross ? filteredFees / filteredGross * 100 : 0, 2) + '%</td><td class="num">' + nf(filteredGross, 2) + '</td><td colspan="3"></td></tr></tfoot>' : "");

    var cal = m.calendar;
    $("#calSub").textContent = "Dates and amounts repeat last year's pattern from the stock pages, applied to the shares you hold. None of this has been declared. Withholding tax of " + nf(state.wht, 0) + "% is deducted.";
    var crow = cal.upcoming.map(function (u) { return "<tr><td class=\"left\"><b>" + u.ticker + "</b></td><td>" + dFull(u.expectedEx) + "</td><td>" + dFull(u.expectedPay) + "</td><td class=\"num\">" + nf(u.amount, 2) + "</td><td class=\"num\">" + u.shares + "</td><td class=\"num\">" + money(u.net) + "</td><td class=\"wrap\">Expected, based on the " + dFull(u.basedOn) + " dividend</td></tr>"; }).join("") +
      cal.missed.map(function (x) { return "<tr><td class=\"left\"><b>" + x.ticker + "</b></td><td>" + dFull(x.expectedEx) + "</td><td></td><td class=\"num\">" + nf(x.amount, 2) + "</td><td class=\"num\">" + x.shares + "</td><td class=\"num\">" + money(0) + "</td><td class=\"wrap\">Likely missed: first bought " + dFull(x.firstBuy) + ", after the usual ex-date (about " + money(x.gross) + " forgone if declared)</td></tr>"; }).join("");
    $("#calendar").innerHTML = "<thead><tr><th>Stock</th><th>Ex-date</th><th>Pay date</th><th>Per share</th><th>Shares</th><th>You would get</th><th class=\"left\">Note</th></tr></thead><tbody>" + (crow || "<tr><td colspan=\"7\" class=\"wrap\">No dividends are expected inside the window.</td></tr>") + "</tbody>";

    var items = P.openItems || [];
    $("#todo").innerHTML = items.map(function (it) {
      var checked = state.checks[it.id] === undefined ? it.status === "resolved" : state.checks[it.id];
      return '<label><input type="checkbox" data-id="' + esc(it.id) + '"' + (checked ? " checked" : "") + "><div><b>" + esc(it.title) + (it.status === "resolved" ? ' <span class="tag" style="background:var(--green-bg);color:var(--green)">Resolved</span>' : "") + "</b><span>" + esc(it.detail) + "</span></div></label>";
    }).join("");

    var orows = (P.unreconciled || []).map(function (u) { return "<tr><td class=\"left\"><b>" + u.ticker + "</b> receipt</td><td class=\"num\">" + u.qty + " shares</td><td class=\"num\">" + nf(u.total, 2) + "</td><td class=\"wrap\">" + esc(u.status) + "</td></tr>"; }).join("") +
      (P.unfilledOrders || []).map(function (u) { return "<tr><td class=\"left\"><b>" + u.ticker + "</b> " + u.side + " limit " + nf(u.limit, 2) + "</td><td class=\"num\">" + u.qty + " shares</td><td class=\"num\">" + nf(u.reserved, 2) + "</td><td class=\"wrap\">" + esc(u.status) + "</td></tr>"; }).join("");
    $("#orders").innerHTML = "<thead><tr><th>Item</th><th>Size</th><th>Amount (KSh)</th><th class=\"left\">Status</th></tr></thead><tbody>" + (orows || '<tr><td colspan="4" class="wrap">No open order or receipt records.</td></tr>') + "</tbody>";
    $("#appSnaps").innerHTML = "<thead><tr><th>Time</th><th>Value (KSh)</th><th>Return shown</th><th class=\"left\">Detail</th></tr></thead><tbody>" + (P.appSnapshots || []).map(function (a) { return "<tr><td>" + esc(a.time) + "</td><td class=\"num\">" + nf(a.value, 2) + "</td><td class=\"num\">" + pct(a.returnPct) + "</td><td class=\"wrap\">" + esc(a.note || "") + "</td></tr>"; }).join("") + "</tbody>";

    var fx = X.fx || {}, idx = X.index, latestPriceSnapshot = latestSnapshot();
    $("#sources").innerHTML = [
      "Trades, cash and order records come from the data saved to this account.",
      "Reference data source: " + esc(X.source) + ". Latest price snapshot: " + esc(latestPriceSnapshot.source || "Source not recorded")
        + ", " + esc(latestPriceSnapshot.date)
        + (latestPriceSnapshot.asOf ? " (provider timestamp " + esc(latestPriceSnapshot.asOf) + ")" : "")
        + (latestPriceSnapshot.cachedAt ? " (shared cache fetched " + esc(latestPriceSnapshot.cachedAt) + ")" : "") + ".",
      backend.marketData && backend.marketData.available
        ? "A single shared market cache is used across accounts; each account stores its own NSE quote snapshot."
        : "NSE quote refresh is not configured. Stored quotes are not updated automatically.",
      idx ? esc(idx.name) + " " + nf(idx.value, 2) + ", up " + nf(idx.ytdPct, 1) + "% this year (as of " + esc(idx.asOf) + ")." : "",
      fx.kesPer ? "Exchange rates are indicative: USD/KES " + nf(fx.kesPer.USD, 2) + " and EUR/KES " + nf(fx.kesPer.EUR, 2) + " (as of " + esc(fx.asOf) + ")." : "",
      "Analyst notes come from fixed rules in js/insights.js. The optional Ask Claude panel sends only a summary of these numbers."
    ].filter(Boolean).map(function (t) { return "<li>" + t + "</li>"; }).join("");
    if (updateImport !== false) { renderMpesa(); }
  }

  function renderMpesa() {
    var records = D.portfolio.mpesaImports || [], pending = records.filter(function (item) {
      return !item.reconciliation || item.reconciliation.status === "pending";
    });
    $("#mpesaDeleteBtn").hidden = records.length === 0;
    var preview = $("#mpesaPreview");
    if (mpesaDraft && mpesaDraft.transactions.length) {
      var duplicateIds = mpesaDraft.duplicateIds || [];
      var rows = mpesaDraft.transactions.map(function (item) {
        var duplicate = duplicateIds.indexOf(item.id) >= 0;
        return "<tr><td>" + esc(item.date) + "</td><td class=\"left wrap\">" + esc(item.description) + "</td>" +
          '<td class="left">' + esc(item.id) + "</td><td class=\"num\">" + money(item.amountMinor / 100) + "</td>" +
          '<td><span class="mpesa-state">' + (duplicate ? "Already imported" : "Ready") + "</span></td></tr>";
      }).join("");
      preview.hidden = false;
      preview.innerHTML = "<h4>Preview (" + rows.length + " transactions)</h4><div class=\"tablewrap\"><table class=\"mpesa-table\"><thead><tr><th>Date</th><th class=\"left\">Description</th><th class=\"left\">Transaction ID</th><th>Amount (KES)</th><th>Status</th></tr></thead><tbody>" + rows + "</tbody></table></div>";
    } else {
      preview.hidden = true; preview.innerHTML = "";
    }
    $("#mpesaImportBtn").disabled = !mpesaDraft || !$("#mpesaConsent").checked
      || mpesaDraft.transactions.every(function (item) { return (mpesaDraft.duplicateIds || []).indexOf(item.id) >= 0; });
    var tickerOptions = Object.keys(D.prices.stocks || {}).sort().map(function (ticker) {
      return '<option value="' + esc(ticker) + '">' + esc(ticker) + "</option>";
    }).join("");
    $("#mpesaPending").innerHTML = pending.length ? "<h4>Review before reconciling</h4>" +
      '<p class="mpesa-help">Cash adjustments add the signed amount to your current cash balance. Stock trades use the ticker, side, quantity and price you enter here; the statement amount is used as total paid/received. Buys must be statement debits and sells credits, and sells cannot exceed shares held on that date. A stock-trade mapping adds a trade but leaves current cash unchanged. Select Ignore to retain a row without changing the ledger.</p>' +
      '<div class="mpesa-review-summary" id="mpesaReviewSummary" aria-live="polite"></div><div class="tablewrap"><table class="mpesa-table"><thead><tr><th>Date</th><th class="left">Transaction ID</th><th class="left">Description</th><th>Amount (KES)</th><th>Mapping</th><th data-mpesa-trade-head hidden>Ticker</th><th data-mpesa-trade-head hidden>Side</th><th data-mpesa-trade-head hidden>Shares</th><th data-mpesa-trade-head hidden>Price (KES)</th></tr></thead><tbody>' +
      pending.map(function (item) {
        return "<tr><td>" + esc(item.date) + '</td><td class="left">' + esc(item.id) + '</td><td class="left wrap">' + esc(item.description) + '</td><td class="num" data-mpesa-amount data-amount-minor="' + item.amountMinor + '">' + money(item.amountMinor / 100) + '</td><td><select data-mpesa-action data-mpesa-id="' + esc(item.id) + '"><option value="pending">Leave for later</option><option value="cash">Cash adjustment</option><option value="trade">Stock trade</option><option value="ignore">Ignore</option></select></td>' +
          '<td data-mpesa-trade-only hidden><select data-mpesa-ticker data-mpesa-id="' + esc(item.id) + '" aria-label="Ticker for ' + esc(item.id) + '">' + tickerOptions + '</select></td>' +
          '<td data-mpesa-trade-only hidden><select data-mpesa-side data-mpesa-id="' + esc(item.id) + '" aria-label="Trade side for ' + esc(item.id) + '"><option value="buy">Buy</option><option value="sell">Sell</option></select></td>' +
          '<td data-mpesa-trade-only hidden><input type="number" min="1" max="1000000" step="1" data-mpesa-qty data-mpesa-id="' + esc(item.id) + '" aria-label="Shares for ' + esc(item.id) + '" placeholder="Whole shares"></td>' +
          '<td data-mpesa-trade-only hidden><input type="number" min="0.01" step="0.01" data-mpesa-price data-mpesa-id="' + esc(item.id) + '" aria-label="Price for ' + esc(item.id) + '" placeholder="Price per share"></td></tr>';
      }).join("") + "</tbody></table></div>" +
      '<label class="check-inline mpesa-consent"><input type="checkbox" id="mpesaReconcileConsent"> I reviewed these mappings and authorize the selected changes to my cash or trade ledger.</label>'
      : "";
    $("#mpesaApplyBtn").hidden = pending.length === 0;
    var reconcileConsent = $("#mpesaReconcileConsent");
    $("#mpesaApplyBtn").disabled = pending.length === 0 || !reconcileConsent || !reconcileConsent.checked
      || !Array.prototype.some.call(document.querySelectorAll("[data-mpesa-action]"), function (select) { return select.value !== "pending"; });
    $("#mpesaHistory").innerHTML = records.length ? "<h4>Imported statement history (" + records.length + ")</h4>" +
      '<div class="tablewrap"><table class="mpesa-table"><thead><tr><th>Date</th><th class="left">Transaction ID</th><th class="left">Description</th><th>Amount (KES)</th><th>Status</th><th>Imported</th></tr></thead><tbody>' +
      records.slice().reverse().map(function (item) {
        var stateName = item.reconciliation && item.reconciliation.status || "pending";
        var stateLabels = { pending: "Awaiting review", cash: "Cash applied", trade: "Trade recorded", ignored: "Ignored" };
        return "<tr><td>" + esc(item.date) + '</td><td class="left">' + esc(item.id) + '</td><td class="left wrap">' + esc(item.description) + '</td><td class="num">' + money(item.amountMinor / 100) + '</td><td><span class="mpesa-state">' + esc(stateLabels[stateName] || stateName) + "</span></td><td>" + esc((item.importedAt || "").slice(0, 10)) + "</td></tr>";
      }).join("") + "</tbody></table></div>" : '<p class="mpesa-help">No statement transactions have been imported.</p>';
    updateMpesaApplyButton();
  }

  async function mpesaRequest(path, payload) {
    var response = await fetch("/api/mpesa/" + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    var result = await response.json();
    if (!response.ok) { throw new Error(result.error || "The statement request failed."); }
    if (result.portfolio) { D.portfolio = result.portfolio; }
    return result;
  }

  function updateMpesaApplyButton() {
    var consent = $("#mpesaReconcileConsent"), button = $("#mpesaApplyBtn");
    var actions = Array.prototype.slice.call(document.querySelectorAll("[data-mpesa-action]"));
    if (!button) { return; }
    var counts = { cash: 0, trade: 0, ignore: 0 }, invalidTrades = 0, selected = 0;
    var showTradeColumns = actions.some(function (select) { return select.value === "trade"; });
    Array.prototype.forEach.call(document.querySelectorAll("[data-mpesa-trade-head]"), function (cell) { cell.hidden = !showTradeColumns; });
    actions.forEach(function (select) {
      var row = select.closest("tr"), action = select.value;
      if (action !== "pending") { selected++; if (counts[action] !== undefined) { counts[action]++; } }
      var tradeFields = row ? row.querySelectorAll("[data-mpesa-trade-only]") : [];
      Array.prototype.forEach.call(tradeFields, function (cell) { cell.hidden = action !== "trade"; });
      if (action === "trade" && row) {
        var qty = Number(row.querySelector("[data-mpesa-qty]").value);
        var price = Number(row.querySelector("[data-mpesa-price]").value);
        var side = row.querySelector("[data-mpesa-side]").value;
        var amount = Number(row.querySelector("[data-mpesa-amount]").getAttribute("data-amount-minor")) || 0;
        var valid = !!row.querySelector("[data-mpesa-ticker]").value
          && Number.isSafeInteger(qty) && qty >= 1 && qty <= 1000000
          && Number.isFinite(price) && price > 0 && price <= 100000000
          && Math.abs(price * 100 - Math.round(price * 100)) < 1e-7
          && ((side === "buy" && amount < 0) || (side === "sell" && amount > 0))
          && (side === "buy" ? Math.abs(amount) >= Math.round(qty * price * 100) : Math.abs(amount) <= Math.round(qty * price * 100));
        if (!valid) { invalidTrades++; }
      }
    });
    var summary = $("#mpesaReviewSummary");
    if (summary) {
      summary.textContent = selected + " selected · " + counts.cash + " cash · " + counts.trade + " trades · " + counts.ignore + " ignore"
        + (invalidTrades ? " · " + invalidTrades + " trade mapping" + (invalidTrades === 1 ? "" : "s") + " need details" : "");
      summary.classList.toggle("has-errors", invalidTrades > 0);
    }
    button.disabled = !consent || !consent.checked || selected === 0 || invalidTrades > 0;
  }

  function renderAskPanel() {
    $("#askStatus").textContent = backend.label || "";
    $("#askBtn").disabled = !backend.ai;
    $("#askHint").textContent = backend.ai ? "Only a summary of the numbers on this page is sent." : "";
    $("#askSources").textContent = "Available context: " + model.snap.source + " · prices dated " + model.asOf + " · portfolio ledger, saved transactions, and rule-based notes. This is not a live feed.";
    $("#quick").hidden = !backend.ai;
    $("#quick").innerHTML = ai.QUICK.map(function (q) { return '<button type="button" data-q="' + esc(q) + '">' + esc(q) + "</button>"; }).join("");
  }

  /* ---------- render orchestration ---------- */
  function renderCharts() {
    heroChart(); renderWaterfall(); renderDeploy(); renderScenarios(); renderDepth(); renderCosts();
  }
  function renderAll(updateImport) {
    model = buildModel();
    renderBar(); renderHero(); renderDailyChanges(); renderPulse(); renderKpis(); renderInsights(); renderPlBars(); renderAllocation(); renderWatchlist(); renderHoldings(); renderHeat();
    renderWaterfall(); renderDeploy(); renderScenarios(); renderDepth(); renderCosts(); renderRecords(updateImport);
  }

  function initMotion() {
    var sections = Array.prototype.slice.call(document.querySelectorAll("#app > section"));
    sections.forEach(function (section) { section.classList.add("reveal-section"); });
    if (motionObserver) { motionObserver.disconnect(); motionObserver = null; }
    document.body.classList.remove("motion-ready");
    if (!motionPreference && window.matchMedia) {
      motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
      motionPreferenceListener = function () { if (state.motion === "system") { initMotion(); } };
      if (motionPreference.addEventListener) { motionPreference.addEventListener("change", motionPreferenceListener); }
      else if (motionPreference.addListener) { motionPreference.addListener(motionPreferenceListener); }
    }
    var systemReduced = motionPreference && motionPreference.matches;
    var reduced = state.motion === "off" || state.motion === "reduced" || state.calmMode || (state.motion === "system" && systemReduced);
    if (reduced || !("IntersectionObserver" in window)) {
      sections.forEach(function (section) { section.classList.add("is-visible"); });
      return;
    }
    motionObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          motionObserver.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.04 });
    document.body.classList.add("motion-ready");
    sections.forEach(function (section) { motionObserver.observe(section); });
  }

  function renderPwaStatus(errorMessage) {
    var panel = $("#pwaStatus");
    if (!panel) { return; }
    var message = $("#pwaMessage"), install = $("#installBtn"), update = $("#updateBtn"), dismiss = $("#dismissPwaBtn");
    var offline = !navigator.onLine, waiting = !!(swRegistration && swRegistration.waiting);
    var standalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches)
      || window.navigator.standalone === true;
    var iosInstallGuide = /iphone|ipad|ipod/i.test(window.navigator.userAgent) && !standalone;
    panel.className = "pwa-status";
    install.hidden = offline || standalone || (!installPrompt && !iosInstallGuide) || pwaDismissed;
    update.hidden = offline || !waiting;
    dismiss.hidden = offline || (!installPrompt && !iosInstallGuide && !errorMessage);
    if (offline) {
      panel.classList.add("status-offline");
      message.textContent = "Connection unavailable. Your saved prices may be dated; a connection is required to load or update private account data. No statement or account data is saved for offline use.";
    } else if (waiting) {
      panel.classList.add("status-update");
      message.textContent = "A Ziidi Assist update is ready. Apply it when convenient; this page will reload.";
    } else if (errorMessage) {
      message.textContent = errorMessage;
    } else if (installPrompt) {
      message.textContent = "Install Ziidi Assist for a standalone app experience. Private portfolio data still requires a secure connection.";
    } else if (iosInstallGuide && !pwaDismissed) {
      message.textContent = "For a standalone app on iPhone or iPad, open the browser Share menu and choose Add to Home Screen. Account data still requires a connection.";
    } else {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
  }

  async function registerPwa(hasInline) {
    if (hasInline || !window.isSecureContext || !("serviceWorker" in navigator)) { return; }
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (activateOnUpdate) { window.location.reload(); }
    });
    try {
      swRegistration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      function showWaitingUpdate() { renderPwaStatus(); }
      swRegistration.addEventListener("updatefound", function () {
        var installing = swRegistration.installing;
        if (!installing) { return; }
        installing.addEventListener("statechange", function () {
          if (installing.state === "installed" && navigator.serviceWorker.controller) { showWaitingUpdate(); }
        });
      });
      if (swRegistration.waiting) { showWaitingUpdate(); }
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible") {
          swRegistration.update().catch(function (error) {
            console.warn("Ziidi Assist could not check for an app update:", error.message);
          });
        }
      });
      renderPwaStatus();
    } catch (error) {
      console.error("Ziidi Assist offline support could not be registered:", error);
      renderPwaStatus("Offline support could not be enabled. The dashboard will continue to require a connection.");
    }
  }

  /* ---------- events ---------- */
  function fillControls() {
    $("#cur").innerHTML = ["KES", "USD", "EUR"].map(function (c) { return '<option value="' + c + '">' + ({ KES: "Kenyan shillings (KSh)", USD: "US dollars", EUR: "Euros" })[c] + "</option>"; }).join("");
    $("#cur").value = state.cur;
    $("#refreshBtn").hidden = !backend.refresh;
    Array.prototype.forEach.call($("#historyRangeControls").querySelectorAll("[data-history-range]"), function (button) {
      button.setAttribute("aria-pressed", button.getAttribute("data-history-range") === state.historyRange ? "true" : "false");
      button.disabled = !model || !model.series.length;
    });
  }

  function bind() {
    $("#historyRangeControls").addEventListener("click", function (event) {
      var button = event.target.closest && event.target.closest("[data-history-range]");
      if (!button || button.disabled) { return; }
      state.historyRange = button.getAttribute("data-history-range");
      save();
      fillControls();
      heroChart();
    });
    $("#cur").addEventListener("change", function (e) { state.cur = e.target.value; save(); renderAll(); });
    $("#settingsBtn").addEventListener("click", function () { $("#settingsDialog").showModal(); });
    $("#hideValuesBtn").addEventListener("click", function () {
      document.body.classList.add("privacy-shield");
      $("#hideValuesBtn").setAttribute("aria-expanded", "true");
      $("#privacyDialog").showModal();
    });
    $("#privacyDialog").addEventListener("close", function () {
      document.body.classList.remove("privacy-shield");
      $("#hideValuesBtn").setAttribute("aria-expanded", "false");
    });
    $("#themeMode").addEventListener("change", function (e) { state.theme = e.target.value; applyDisplaySettings(); save(); });
    $("#densityMode").addEventListener("change", function (e) { state.density = e.target.value; applyDisplaySettings(); save(); });
    $("#colorblindMode").addEventListener("change", function (e) { state.colorblind = e.target.checked; applyDisplaySettings(); save(); });
    $("#motionMode").addEventListener("change", function (e) { state.motion = e.target.value; applyDisplaySettings(); save(); initMotion(); });
    $("#calmMode").addEventListener("change", function (e) { state.calmMode = e.target.checked; applyDisplaySettings(); save(); initMotion(); });
    $("#themeMode").value = state.theme; $("#densityMode").value = state.density; $("#colorblindMode").checked = state.colorblind;
    $("#motionMode").value = state.motion; $("#calmMode").checked = state.calmMode;
    $("#holdingSearch").addEventListener("input", function (e) { state.holdingSearch = e.target.value; renderHoldings(); });
    $("#clearHoldingSearch").addEventListener("click", function () {
      state.holdingSearch = "";
      $("#holdingSearch").value = "";
      renderHoldings();
      $("#holdingSearch").focus();
    });
    $("#holdingSort").value = state.holdingSort;
    $("#holdingSort").addEventListener("change", function (e) { state.holdingSort = e.target.value; save(); renderHoldings(); });
    $("#instrumentSearch").addEventListener("input", function (e) { state.instrumentSearch = e.target.value; renderWatchlist(); });
    $("#watchAdd").addEventListener("change", function (e) {
      var ticker = e.target.value;
      if (ticker && state.watchlist.indexOf(ticker) < 0) { state.watchlist.push(ticker); save(); renderWatchlist(); }
      e.target.value = "";
    });
    $("#watchTable").addEventListener("click", function (e) {
      var add = e.target.getAttribute("data-watch-add"), remove = e.target.getAttribute("data-watch-remove");
      if (add && state.watchlist.indexOf(add) < 0) { state.watchlist.push(add); save(); renderWatchlist(); }
      if (remove) { state.watchlist = state.watchlist.filter(function (t) { return t !== remove; }); save(); renderWatchlist(); }
      var explain = e.target.getAttribute("data-explain");
      if (explain) {
        $("#question").value = "Explain what the saved portfolio data shows about " + explain + ". Include the quote date and distinguish known figures from missing data.";
        document.getElementById("insights").scrollIntoView({ behavior: "smooth" });
        $("#question").focus();
      }
    });
    $("#commandSearch").addEventListener("input", function (e) {
      var q = e.target.value.trim().toLowerCase();
      var matches = 0;
      Array.prototype.forEach.call($("#commandDialog").querySelectorAll(".command-item"), function (item) {
        item.hidden = item.textContent.toLowerCase().indexOf(q) < 0;
        if (!item.hidden) { matches++; }
      });
      $("#noCommands").hidden = matches > 0;
    });
    $("#commandDialog").addEventListener("click", function (e) {
      var action = e.target.closest && e.target.closest("[data-command-focus]");
      if (action) {
        var target = document.getElementById(action.getAttribute("data-command-focus"));
        $("#commandDialog").close();
        if (target) { setTimeout(function () { target.scrollIntoView(); target.focus(); }, 0); }
      } else if (e.target.closest && e.target.closest("a")) { $("#commandDialog").close(); }
    });
    function openCommandDialog() {
      var dialog = $("#commandDialog");
      if (!dialog.open) { dialog.showModal(); }
      $("#navMore").setAttribute("aria-expanded", "true");
      $("#commandSearch").value = "";
      $("#commandSearch").dispatchEvent(new Event("input"));
      $("#commandSearch").focus();
    }
    $("#commandDialog").addEventListener("close", function () {
      $("#navMore").setAttribute("aria-expanded", "false");
    });
    $("#navMore").addEventListener("click", openCommandDialog);
    $("#jumpButton").addEventListener("click", openCommandDialog);
    var tools = $("#workspaceTools");
    document.addEventListener("click", function (event) {
      if (tools.open && !tools.contains(event.target)) { tools.open = false; }
    });
    tools.addEventListener("keydown", function (event) {
      if (event.key === "Escape") { tools.open = false; tools.querySelector("summary").focus(); }
    });
    document.addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openCommandDialog();
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
        e.preventDefault(); document.getElementById("holdingSearch").focus();
      }
    });
    $("#shockTable").addEventListener("input", function (e) {
      var k = e.target.getAttribute("data-k"), t = e.target.getAttribute("data-t"), v = parseFloat(e.target.value);
      if (k && t && !isNaN(v)) { state.shocks[k][t] = v; save(); model = buildModel(); renderScenarios(); renderHeat(); renderInsights(); }
    });
    function num(id, key) {
      $(id).addEventListener("input", function (e) { var v = parseFloat(e.target.value); if (!isNaN(v) && v >= 0) { state[key] = v; save(); renderAll(); } });
    }
    num("#exitFee", "exitFee"); num("#wht", "wht");
    $("#divOn").addEventListener("change", function (e) { state.divOn = e.target.checked; save(); renderAll(); });
    $("#sellN").addEventListener("input", function (e) { var v = Math.floor(+e.target.value); state.sellN = v > 0 ? v : null; save(); renderSell(); });
    $("#todo").addEventListener("change", function (e) { var id = e.target.getAttribute("data-id"); if (id) { state.checks[id] = e.target.checked; save(); } });
    $("#printBtn").addEventListener("click", function () { try { window.print(); } catch (err) { /* blocked */ } });
    $("#ledgerSearch").addEventListener("input", renderRecords);
    $("#ledgerSide").addEventListener("change", renderRecords);
    $("#exportTrades").addEventListener("click", function () {
      function cell(value) { return '"' + String(value === undefined || value === null ? "" : value).replace(/"/g, '""') + '"'; }
      var rows = [["trade_id", "date", "ticker", "side", "shares", "price_kes", "gross_kes", "fee_kes", "fee_percent", "total_paid_or_received_kes"]]
        .concat(model.fees.rows.map(function (t) {
          return [t.id, t.date, t.ticker, t.side, t.qty, t.price, t.gross, t.fee, t.feePct, t.total];
        }));
      var csv = rows.map(function (row) { return row.map(cell).join(","); }).join("\r\n");
      var url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      var link = document.createElement("a");
      link.href = url; link.download = "ziidi-trade-ledger.csv"; link.hidden = true;
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      $("#exportStatus").textContent = "Trade ledger exported to this device.";
    });
    $("#quick").addEventListener("click", function (e) { var q = e.target.getAttribute("data-q"); if (q) { $("#question").value = q; askClaude(); } });
    $("#askBtn").addEventListener("click", askClaude);
    $("#logoutBtn").addEventListener("click", async function () {
      var btn = $("#logoutBtn");
      btn.disabled = true;
      try {
        var response = await fetch("/auth/logout", { method: "POST" });
        if (!response.ok) { throw new Error("Sign out failed."); }
        window.location.assign("/login");
      } catch (err) {
        $("#banner").textContent = (err && err.message) ? err.message : "Sign out failed.";
        btn.disabled = false;
      }
    });
    $("#question").addEventListener("keydown", function (e) { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { askClaude(); } });
    $("#refreshBtn").addEventListener("click", refreshPrices);
    $("#dailyInstrument").addEventListener("change", renderDailyChanges);
    $("#mpesaFile").addEventListener("change", function () {
      mpesaDraftCsv = ""; mpesaDraft = null;
      $("#mpesaConsent").checked = false;
      $("#mpesaStatus").textContent = "";
      renderMpesa();
    });
    $("#mpesaConsent").addEventListener("change", renderMpesa);
    $("#mpesaPreviewBtn").addEventListener("click", async function () {
      var btn = $("#mpesaPreviewBtn"), file = $("#mpesaFile").files[0];
      mpesaDraftCsv = ""; mpesaDraft = null; renderMpesa();
      $("#mpesaConsent").checked = false;
      if (!file) { $("#mpesaStatus").textContent = "Choose a CSV file first."; return; }
      if (file.size > 100 * 1024) { $("#mpesaStatus").textContent = "CSV statements must be 100 KB or smaller."; return; }
      btn.disabled = true; $("#mpesaStatus").textContent = "Reading and validating the statement\u2026";
      try {
        var csv = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
        var result = await mpesaRequest("preview", { csv: csv });
        mpesaDraftCsv = csv; mpesaDraft = result; renderMpesa();
        var dupes = (result.duplicateIds || []).length;
        $("#mpesaStatus").textContent = result.transactions.length + " transactions passed validation. "
          + dupes + " already imported; they will be skipped. Nothing has been stored yet.";
      } catch (err) {
        $("#mpesaStatus").textContent = err && err.message ? err.message : "The statement could not be previewed.";
      } finally { btn.disabled = false; }
    });
    $("#mpesaImportBtn").addEventListener("click", async function () {
      if (!mpesaDraftCsv || !$("#mpesaConsent").checked) { return; }
      var btn = $("#mpesaImportBtn"); btn.disabled = true;
      try {
        var result = await mpesaRequest("import", { csv: mpesaDraftCsv, consent: true });
        mpesaDraftCsv = ""; mpesaDraft = null; $("#mpesaFile").value = ""; $("#mpesaConsent").checked = false;
        $("#mpesaStatus").textContent = result.imported + " transactions imported; " + result.duplicates + " duplicates skipped. Imported rows remain unreconciled.";
        renderAll();
      } catch (err) {
        $("#mpesaStatus").textContent = err && err.message ? err.message : "The statement could not be imported.";
        renderMpesa();
      }
    });
    $("#mpesaPending").addEventListener("change", function (event) {
      if (event.target.matches("[data-mpesa-action], [data-mpesa-ticker], [data-mpesa-side], [data-mpesa-qty], [data-mpesa-price], #mpesaReconcileConsent")) { updateMpesaApplyButton(); }
    });
    $("#mpesaApplyBtn").addEventListener("click", async function () {
      var decisions = [];
      Array.prototype.forEach.call(document.querySelectorAll("[data-mpesa-action]"), function (select) {
        if (select.value === "pending") { return; }
        var id = select.getAttribute("data-mpesa-id");
        var decision = { id: id, action: select.value };
        if (select.value === "trade") {
          decision.ticker = document.querySelector('[data-mpesa-ticker][data-mpesa-id="' + id + '"]').value;
          decision.side = document.querySelector('[data-mpesa-side][data-mpesa-id="' + id + '"]').value;
          decision.qty = document.querySelector('[data-mpesa-qty][data-mpesa-id="' + id + '"]').value;
          decision.price = document.querySelector('[data-mpesa-price][data-mpesa-id="' + id + '"]').value;
        }
        decisions.push(decision);
      });
      if (!decisions.length || !$("#mpesaReconcileConsent").checked || $("#mpesaApplyBtn").disabled) { return; }
      if (!window.confirm("Apply these reviewed cash, trade and ignore mappings to your portfolio?")) { return; }
      var btn = $("#mpesaApplyBtn"); btn.disabled = true;
      try {
        var result = await mpesaRequest("reconcile", { confirm: true, decisions: decisions });
        $("#mpesaReconcileConsent").checked = false;
        $("#mpesaStatus").textContent = result.reconciled + " imported transactions reconciled. Unselected rows remain pending.";
        renderAll();
      } catch (err) {
        $("#mpesaStatus").textContent = err && err.message ? err.message : "The mappings could not be applied.";
        renderMpesa();
      }
    });
    $("#mpesaDeleteBtn").addEventListener("click", async function () {
      if (!window.confirm("Delete all imported statement rows? Applied cash adjustments will be reversed and imported trades removed.")) { return; }
      var btn = $("#mpesaDeleteBtn"); btn.disabled = true;
      try {
        var result = await mpesaRequest("delete", { confirm: true });
        $("#mpesaStatus").textContent = result.deleted + " imported statement rows deleted; mapped ledger effects reversed.";
        renderAll();
      } catch (err) {
        $("#mpesaStatus").textContent = err && err.message ? err.message : "Imported statement rows could not be deleted.";
        renderMpesa();
      } finally { btn.disabled = false; }
    });
    var timer;
    window.addEventListener("resize", function () { clearTimeout(timer); timer = setTimeout(renderCharts, 150); });
    try {
      if ("IntersectionObserver" in window) {
        var links = {}; Array.prototype.forEach.call(document.querySelectorAll(".nav a"), function (a) { links[a.getAttribute("href").slice(1)] = a; });
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting && links[en.target.id]) {
            Object.keys(links).forEach(function (k) {
              var active = k === en.target.id;
              links[k].classList.toggle("on", active);
              if (active) { links[k].setAttribute("aria-current", "location"); }
              else { links[k].removeAttribute("aria-current"); }
            });
              var more = document.getElementById("navMore");
              if (more) { more.classList.toggle("on", !links[en.target.id].hasAttribute("data-mobile")); }
            }
          });
        }, { rootMargin: "-30% 0px -60% 0px" });
        Object.keys(links).forEach(function (id) { var el = document.getElementById(id); if (el) { io.observe(el); } });
      }
    } catch (err) { /* optional */ }
  }

  async function askClaude() {
    var q = $("#question").value.trim(), box = $("#answer"), btn = $("#askBtn");
    if (!q || !backend.ai) { return; }
    box.className = "answer"; box.innerHTML = "<p class=\"sub\">Thinking\u2026</p>"; btn.disabled = true;
    try {
      var text = await ai.ask(backend, q, ai.buildContext(model), function (t) { if (t) { box.innerHTML = mdLite(t); } });
      box.innerHTML = mdLite(text);
    } catch (err) {
      box.className = "answer error"; box.textContent = (err && err.message) ? err.message : "The request failed.";
    } finally { btn.disabled = !backend.ai; }
  }

  var refreshInProgress = false, nextQuoteCheck = 0;
  var quoteInterval = 30 * 60 * 1000;

  function checkForQuotes() {
    if (backend.refresh && !document.hidden && navigator.onLine !== false && Date.now() >= nextQuoteCheck) {
      refreshPrices();
    }
  }

  async function refreshPrices() {
    if (refreshInProgress) { return; }
    refreshInProgress = true;
    var btn = $("#refreshBtn"), status = $("#quoteCheck");
    btn.disabled = true;
    status.textContent = "Checking the latest quotes…";
    try {
      var res = await fetch("api/refresh", { method: "POST", cache: "no-store" });
      if (res.status === 401 || res.redirected) { throw new Error("Sign in again to refresh prices."); }
      var data = await res.json();
      if (!res.ok) { throw new Error(data.error || "Quote refresh failed."); }
      D.prices = data.prices;
      // An automatic price check must preserve any in-progress statement mapping.
      renderAll(false); renderAskPanel(); fillControls();
      var asOf = latestSnapshot();
      status.textContent = "Quotes as of " + (formatSnapshotTime(asOf) || dFull(asOf.date)) + ".";
      $("#refreshStatus").textContent = status.textContent;
      var fetched = Date.parse(data.report.cachedAt);
      nextQuoteCheck = Math.max(Date.now() + 60000, Math.min(Date.now() + quoteInterval, (fetched || Date.now()) + quoteInterval));
    } catch (err) {
      nextQuoteCheck = Date.now() + quoteInterval;
      status.textContent = "Showing saved values. " + err.message;
      $("#refreshStatus").textContent = status.textContent;
    } finally {
      btn.disabled = false;
      refreshInProgress = false;
    }
  }

  async function loadData() {
    var inline = document.getElementById("inline-data");
    if (inline) { return JSON.parse(inline.textContent); }
    var r = await Promise.all([fetch("data/portfolio.json", { cache: "no-store" }), fetch("data/prices.json", { cache: "no-store" })]);
    if (!r[0].ok || !r[1].ok) { throw new Error("The data files could not be loaded."); }
    return { portfolio: await r[0].json(), prices: await r[1].json() };
  }

  async function start() {
    try {
      var data = await loadData();
      D.portfolio = data.portfolio; D.prices = data.prices;
    } catch (err) {
      var box = $("#loadError"); box.hidden = false; $("#app").hidden = true; $("#loadingState").hidden = true;
      box.innerHTML = "<h3>The dashboard could not load its data</h3><p class=\"sub\" style=\"margin-top:6px\">Browsers block local files opened by double-clicking. Start the small local server instead: run <code>npm start</code> in this folder and open <code>http://localhost:5173</code>. Or open <code>dist/standalone.html</code>, which has the data built in.</p>";
      return;
    }
    $("#loadingState").hidden = true; $("#app").hidden = false; $("#app").setAttribute("aria-busy", "false");
    initState();
    var hasInline = !!document.getElementById("inline-data");
    $("#managePasskeys").hidden = hasInline;
    $("#logoutBtn").hidden = hasInline;
    $("#mpesaTools").hidden = hasInline;
    $("#mpesaStandalone").hidden = !hasInline;
    backend = hasInline ? { kind: "none", ai: false, refresh: false, label: "" } : await ai.detect();
    if (hasInline) {
      var sampler = await (window.claude && typeof window.claude.use === "function" ? window.claude.use("sample").catch(function () { return null; }) : Promise.resolve(null));
      backend = sampler ? { kind: "artifact", ai: true, refresh: false, sampler: sampler, label: "Claude, asked from this page. You will be asked to allow it the first time." } : { kind: "none", ai: false, refresh: false, label: "Not connected. Run the local server with an API key to enable this." };
    }
    model = buildModel(); fillControls(); renderAskPanel(); renderShockTable(); bind(); renderAll(); initMotion();
    var firstLink = document.querySelector(".nav a"); if (firstLink) { firstLink.classList.add("on"); }
    registerPwa(hasInline);
    if (!hasInline && backend.refresh) {
      checkForQuotes();
      window.setInterval(checkForQuotes, 60000);
      document.addEventListener("visibilitychange", checkForQuotes);
      window.addEventListener("online", checkForQuotes);
    }
  }

  start();
})();
