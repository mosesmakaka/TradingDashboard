/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : public/js/market-research.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

(function (root) {
  var SOURCES = ["MansaAPI Nairobi Securities Exchange", "RapidAPI Nairobi Securities Exchange"];
  var prices = null, articles = [], newsState = null, standalone = false, selected = "", range = "all", newsStarted = false;
  var byId = function (id) { return document.getElementById(id); };
  var esc = function (value) { return String(value == null ? "" : value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  var money = function (value) {
    return Number.isFinite(value) ? "KSh " + new Intl.NumberFormat("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value) : "—";
  };
  var pct = function (value) {
    if (!Number.isFinite(value)) return "—";
    return (value > 0 ? "+" : "") + new Intl.NumberFormat("en-KE", { maximumFractionDigits: 2 }).format(value) + "%";
  };
  function snapshots() {
    var list = prices && Array.isArray(prices.snapshots) ? prices.snapshots : [];
    return list.filter(function (item) { return item && SOURCES.indexOf(item.source) !== -1 && item.quotes; })
      .slice().sort(function (a, b) { return String(a.date || a.asOf || "").localeCompare(String(b.date || b.asOf || "")); });
  }
  function latestQuotes() {
    var list = snapshots();
    return list.length ? list[list.length - 1].quotes : {};
  }
  function listingMap() {
    var catalog = prices && prices.stocks || {}, history = snapshots(), latestSnapshot = history[history.length - 1] || null;
    var latest = latestSnapshot ? latestSnapshot.quotes || {} : {}, metadata = {};
    history.forEach(function (snapshot) {
      Object.keys(snapshot.quotes || {}).forEach(function (ticker) {
        var quote = snapshot.quotes[ticker] || {};
        metadata[ticker] = metadata[ticker] || {};
        if (quote.name) metadata[ticker].name = quote.name;
        if (quote.sector) metadata[ticker].sector = quote.sector;
      });
    });
    var universe = latestSnapshot ? Object.keys(latest) : Object.keys(catalog);
    return universe.sort().map(function (ticker) {
      var item = catalog[ticker] || {}, quote = latest[ticker] || {}, known = metadata[ticker] || {};
      return {
        ticker: ticker,
        name: item.name || quote.name || known.name || ticker,
        sector: item.sector || quote.sector || known.sector || "Sector not provided",
        reference: item,
        quote: latestSnapshot ? quote : null
      };
    });
  }
  function quoteHistory(ticker) {
    var points = [];
    snapshots().forEach(function (snapshot) {
      var q = snapshot.quotes && snapshot.quotes[ticker];
      var value = q && Number(q.price);
      if (Number.isFinite(value) && value > 0) {
        points.push({ date: String(snapshot.date || q.asOf || snapshot.asOf || "").slice(0, 10), price: value });
      }
    });
    var seen = {};
    return points.filter(function (point) {
      if (!point.date || seen[point.date]) return false;
      seen[point.date] = true; return true;
    });
  }
  function filterRange(points) {
    if (range === "all" || !points.length) return points.slice();
    var months = { "1m": 1, "3m": 3, "6m": 6, "1y": 12 }[range];
    if (!months) return points.slice();
    var last = points[points.length - 1].date.split("-").map(Number);
    if (last.length !== 3 || !last[0]) return points.slice();
    var index = last[0] * 12 + last[1] - 1 - months, year = Math.floor(index / 12), month = index - year * 12 + 1;
    var day = Math.min(last[2], new Date(Date.UTC(year, month, 0)).getUTCDate());
    var cutoff = year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
    return points.filter(function (point) { return point.date >= cutoff; });
  }
  function formatDate(value) {
    var d = value ? new Date(value) : null;
    return d && Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" }).format(d) : "date not supplied";
  }
  function relativeChange(points) {
    if (points.length < 2 || points[0].price <= 0) return null;
    return (points[points.length - 1].price / points[0].price - 1) * 100;
  }
  function matchingArticles(listing) {
    var ticker = String(listing.ticker || "").toUpperCase();
    var name = String(listing.name || "").toLowerCase();
    return articles.filter(function (article) {
      var text = (article.title + " " + (article.excerpt || "")).toUpperCase();
      var tokens = text.match(/[A-Z0-9]+/g) || [];
      var tickerMatch = tokens.indexOf(ticker) !== -1;
      var lower = text.toLowerCase();
      var nameMatch = name.length > 3 && lower.indexOf(name) !== -1;
      return tickerMatch || nameMatch;
    });
  }
  function safeLink(article) {
    try {
      var url = new URL(article.url);
      return url.protocol === "https:" && (url.hostname === "businessdailyafrica.com" || url.hostname.endsWith(".businessdailyafrica.com")) ? url.toString() : "";
    } catch (_) { return ""; }
  }
  function articleNode(article) {
    var href = safeLink(article);
    if (!href) return null;
    var card = document.createElement("article"); card.className = "market-article";
    var a = document.createElement("a"); a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = article.title;
    card.appendChild(a);
    if (article.publishedAt) {
      var date = document.createElement("time"); date.dateTime = article.publishedAt; date.textContent = formatDate(article.publishedAt); card.appendChild(date);
    }
    if (article.excerpt) {
      var p = document.createElement("p"); p.textContent = article.excerpt; card.appendChild(p);
    }
    return card;
  }
  function trendLabel(change) {
    if (!Number.isFinite(change)) return "Insufficient history";
    if (change > 1) return "Up over stored dates";
    if (change < -1) return "Down over stored dates";
    return "Mostly flat over stored dates";
  }
  function renderChart(listing) {
    var target = byId("marketTrendChart"), meta = byId("marketTrendMeta");
    var points = filterRange(quoteHistory(listing.ticker));
    if (points.length < 2) {
      target.innerHTML = '<p class="market-empty-chart">Not enough dated quotes to draw this range. Refresh market data, then return as more snapshots accumulate.</p>';
      meta.textContent = points.length ? "One stored quote · " + points[0].date + " · " + (snapshots().slice(-1)[0] || {}).source : "No dated quote history is stored for this listing.";
      return;
    }
    var series = points.map(function (point, index) { return { x: index, y: point.price, t: point.date + " · " + money(point.price) }; });
    var change = relativeChange(points);
    target.innerHTML = root.NSE.charts.line({
      w: 760, h: 285, x0: 0, x1: points.length - 1,
      aria: listing.name + " (" + listing.ticker + ") dated closing-price trend",
      yFmt: money, yTicks: 4,
      xTicks: [
        { x: 0, l: points[0].date.slice(5), a: "start" },
        { x: points.length - 1, l: points[points.length - 1].date.slice(5), a: "end" }
      ],
      series: [{ label: listing.ticker, color: "#159b8c", pts: series, dots: points.length < 8 }]
    });
    meta.textContent = points.length + " dated quotes from " + points[0].date + " to " + points[points.length - 1].date
      + (change === null ? "" : " · " + pct(change) + " across this stored range")
      + " · Stored values only; no points are interpolated.";
  }
  function renderRelated(listing, matched) {
    var holder = byId("marketRelatedNews"); holder.textContent = "";
    if (!newsState || !articles.length) {
      var empty = document.createElement("p"); empty.className = "market-empty"; empty.textContent = "Business Daily headlines are unavailable right now. The article source is checked again when you reopen this page."; holder.appendChild(empty); return;
    }
    if (!matched.length) {
      var noMatch = document.createElement("p"); noMatch.className = "market-empty";
      noMatch.textContent = "No recent Business Daily headline matched " + listing.ticker + " or the listed company name. This does not mean there is no news.";
      holder.appendChild(noMatch); return;
    }
    matched.slice(0, 4).forEach(function (item) { var node = articleNode(item); if (node) holder.appendChild(node); });
  }
  function renderNotes(listing, change, matched) {
    var target = byId("marketResearchNote"); target.textContent = "";
    var points = filterRange(quoteHistory(listing.ticker));
    var p = document.createElement("p");
    if (Number.isFinite(change)) {
      p.textContent = trendLabel(change) + ": " + pct(change) + " between " + points[0].date + " and " + points[points.length - 1].date + ". This is a description of stored past prices, not a forecast.";
    } else if (listing.quote && Number.isFinite(listing.quote.changePct)) {
      p.textContent = "The latest provider snapshot reports a one-day move of " + pct(listing.quote.changePct) + ". There is not enough dated history to tell whether that move persisted.";
    } else {
      p.textContent = "There are not enough dated quotes to assess a price trend. No directional read is available for this listing.";
    }
    target.appendChild(p);

    var advice = document.createElement("p"); advice.className = "market-advice";
    var prompts = [];
    if (Number.isFinite(change) && change > 1) {
      prompts.push("For a rising stored trend, check traded volume, liquidity, valuation and the latest issuer disclosures before interpreting the move.");
    } else if (Number.isFinite(change) && change < -1) {
      prompts.push("For a falling stored trend, check traded volume, recent issuer disclosures and whether a dated company event may explain the move.");
    } else if (Number.isFinite(change)) {
      prompts.push("For a mostly flat stored trend, compare other date ranges and check trading activity and issuer disclosures for context.");
    } else if (listing.quote && Number.isFinite(listing.quote.changePct)) {
      prompts.push("Check additional dated closes, volume and issuer disclosures before treating a one-day move as a trend.");
    } else {
      prompts.push("Wait for more dated price observations; check the issuer's latest results and NSE announcements for context.");
    }
    if (matched.length) {
      prompts.push(matched.length + " recent Business Daily headline" + (matched.length === 1 ? " matched" : "s matched") + " this ticker or company name. Matching uses text only; open the linked report and verify any event against issuer or NSE disclosures.");
    } else {
      prompts.push("No recent Business Daily headline matched this ticker or company name. This does not mean there is no news; check issuer and NSE announcements directly.");
    }
    advice.textContent = "Research prompts: " + prompts.join(" ") + " This general research context is not personalized investment advice and gives no buy, sell or hold instruction.";
    target.appendChild(advice);
  }
  function renderReference(listing, change) {
    var target = byId("marketReferenceStats"); target.textContent = "";
    var entries = [
      ["Sector", listing.sector || "Sector not provided"],
      ["Stored trend", Number.isFinite(change) ? pct(change) : "Not enough dated points"],
      ["Provider day move", listing.quote && Number.isFinite(listing.quote.changePct) ? pct(listing.quote.changePct) : "Not supplied"]
    ];
    var ref = listing.reference || {};
    if (Number.isFinite(ref.lo52) && Number.isFinite(ref.hi52)) {
      entries.push(["52-week ref · as of " + (prices && prices.updated || "reference file"), money(ref.lo52) + " – " + money(ref.hi52)]);
    }
    entries.forEach(function (entry) {
      var item = document.createElement("div"); item.className = "market-reference-item";
      var label = document.createElement("span"); label.textContent = entry[0];
      var value = document.createElement("strong"); value.textContent = entry[1];
      item.appendChild(label); item.appendChild(value); target.appendChild(item);
    });
  }
  function renderSelected() {
    var map = listingMap(), listing = map.find(function (item) { return item.ticker === selected; });
    if (!listing) {
      byId("marketCompanyName").textContent = "Select a listing";
      byId("marketTrendChart").textContent = "No NSE listings are present in the stored market data.";
      byId("marketResearchNote").textContent = "Use Refresh market data to retrieve the configured provider’s listing universe.";
      renderListings(); renderMovers();
      return;
    }
    selected = listing.ticker;
    byId("marketTickerLabel").textContent = "NSE listing · " + listing.ticker;
    byId("marketCompanyName").textContent = listing.name;
    byId("marketSector").textContent = listing.sector;
    byId("marketCurrentPrice").textContent = listing.quote ? money(listing.quote.price) : "No stored quote";
    var latestSnapshot = snapshots().slice(-1)[0], quoteDate = listing.quote && (listing.quote.asOf || (latestSnapshot && (latestSnapshot.asOf || latestSnapshot.date)));
    var day = listing.quote && Number.isFinite(listing.quote.changePct) ? pct(listing.quote.changePct) + " · snapshot " + (quoteDate ? String(quoteDate).slice(0, 10) : "date unavailable") : "Daily change not supplied";
    byId("marketDailyMove").textContent = day;
    byId("marketDailyMove").className = "market-move" + (listing.quote && listing.quote.changePct > 0 ? " pos" : listing.quote && listing.quote.changePct < 0 ? " neg" : "");
    var change = relativeChange(filterRange(quoteHistory(listing.ticker)));
    var matched = matchingArticles(listing);
    renderChart(listing); renderNotes(listing, change, matched); renderReference(listing, change); renderRelated(listing, matched);
    renderListings(); renderMovers();
  }
  function renderListings() {
    var holder = byId("marketListingsBody"), search = (byId("marketListingSearch").value || "").trim().toLowerCase();
    var map = listingMap().filter(function (item) { return !search || (item.ticker + " " + item.name + " " + item.sector).toLowerCase().indexOf(search) !== -1; });
    holder.textContent = "";
    map.forEach(function (item) {
      var row = document.createElement("tr");
      var nameCell = document.createElement("td"), select = document.createElement("button");
      select.type = "button"; select.className = "market-select-listing"; select.setAttribute("data-market-ticker", item.ticker);
      select.textContent = item.name + " · " + item.ticker;
      if (item.ticker === selected) select.setAttribute("aria-current", "true");
      nameCell.appendChild(select); row.appendChild(nameCell);
      var sector = document.createElement("td"); sector.textContent = item.sector; row.appendChild(sector);
      var price = document.createElement("td"); price.textContent = item.quote ? money(item.quote.price) : "—"; row.appendChild(price);
      var move = document.createElement("td"); move.textContent = item.quote && Number.isFinite(item.quote.changePct) ? pct(item.quote.changePct) : "—";
      move.className = item.quote && item.quote.changePct > 0 ? "pos" : item.quote && item.quote.changePct < 0 ? "neg" : ""; row.appendChild(move);
      var trend = relativeChange(quoteHistory(item.ticker)); var trendCell = document.createElement("td"); trendCell.textContent = Number.isFinite(trend) ? pct(trend) : "—"; row.appendChild(trendCell);
      var count = document.createElement("td"); count.textContent = String(matchingArticles(item).length); row.appendChild(count);
      holder.appendChild(row);
    });
    byId("marketListingFootnote").textContent = map.length + " of " + listingMap().length + " listed securities shown"
      + (snapshots().length ? " · provider snapshot " + snapshots().slice(-1)[0].date + " · " + snapshots().slice(-1)[0].source : " · no provider snapshot is stored, so coverage may be incomplete");
  }
  function renderMovers() {
    var holder = byId("marketMovers"), movers = listingMap().filter(function (item) { return item.quote && Number.isFinite(item.quote.changePct); });
    movers.sort(function (a, b) { return Math.abs(b.quote.changePct) - Math.abs(a.quote.changePct); });
    holder.textContent = "";
    if (!movers.length) {
      var empty = document.createElement("span"); empty.className = "market-mover-empty"; empty.textContent = "No dated provider moves to show. Refresh market data for the configured NSE universe."; holder.appendChild(empty); return;
    }
    movers.slice(0, 8).forEach(function (item) {
      var button = document.createElement("button"); button.type = "button"; button.className = "market-mover" + (item.quote.changePct > 0 ? " pos" : item.quote.changePct < 0 ? " neg" : "");
      button.setAttribute("data-market-ticker", item.ticker);
      button.textContent = item.ticker + "  " + pct(item.quote.changePct);
      holder.appendChild(button);
    });
  }
  function renderCoverage() {
    var snaps = snapshots(), last = snaps[snaps.length - 1], map = listingMap();
    var target = byId("marketCoverage");
    if (last) {
      target.textContent = map.length + " provider listings in the last stored NSE snapshot · " + last.source + " · as of " + formatDate(last.asOf || last.date)
        + " · " + snaps.length + " dated snapshots available";
    } else {
      target.textContent = map.length + " known securities from the bundled reference data · no provider snapshot is stored, so the full exchange universe may not be represented.";
    }
  }
  function renderNews() {
    var holder = byId("marketNewsItems"), meta = byId("marketNewsMeta"); holder.textContent = "";
    var visible = articles.slice(0, 5);
    if (!visible.length) {
      var empty = document.createElement("p"); empty.className = "market-empty"; empty.textContent = standalone ? "Article feed requires the authenticated app service; this standalone view only uses bundled market data." : "No Business Daily RSS headlines are available at the moment.";
      holder.appendChild(empty);
    } else {
      visible.forEach(function (item) { var node = articleNode(item); if (node) holder.appendChild(node); });
    }
    meta.textContent = newsState ? "Business Daily Africa · feed checked " + formatDate(newsState.fetchedAt) + (newsState.stale ? " · cached feed may be stale" : "") + " · headline and excerpt only; open the publisher for the article." : "Article feed has not been checked yet.";
  }
  async function loadNews() {
    if (newsStarted || standalone) return;
    newsStarted = true;
    try {
      var response = await fetch("/api/market/news", { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error("Feed request failed.");
      newsState = await response.json(); articles = Array.isArray(newsState.articles) ? newsState.articles : [];
    } catch (_) { newsState = { stale: true, fetchedAt: null }; articles = []; }
    renderNews(); renderSelected();
  }
  function activate() {
    if (location.hash === "#marketResearch") loadNews();
  }
  function setPrices(value) {
    prices = value || null;
    var map = listingMap();
    if (!map.some(function (item) { return item.ticker === selected; })) selected = map.length ? map[0].ticker : "";
    renderCoverage(); renderSelected(); renderNews();
  }
  function init(value, isStandalone) {
    prices = value || null; standalone = !!isStandalone;
    var search = byId("marketListingSearch");
    search.addEventListener("input", renderListings);
    byId("marketRangeControls").addEventListener("click", function (event) {
      var button = event.target.closest("[data-market-range]");
      if (!button) return;
      range = button.getAttribute("data-market-range");
      Array.prototype.forEach.call(byId("marketRangeControls").querySelectorAll("[data-market-range]"), function (item) {
        item.setAttribute("aria-pressed", item === button ? "true" : "false");
      });
      renderSelected();
    });
    document.addEventListener("click", function (event) {
      var button = event.target.closest("[data-market-ticker]");
      if (button) { selected = button.getAttribute("data-market-ticker"); renderSelected(); }
      if (event.target.closest("#marketRefreshBtn")) {
        var refresh = byId("refreshBtn");
        if (refresh && !refresh.hidden && !refresh.disabled) refresh.click();
        else byId("marketCoverage").textContent = "Refresh is unavailable here. Listing coverage is limited to the last stored snapshot.";
      }
    });
    window.addEventListener("hashchange", activate);
    if (location.hash === "#marketResearch") loadNews();
    var items = listingMap();
    selected = items.length ? items[0].ticker : "";
    renderCoverage(); renderSelected(); renderNews();
  }
  root.NSE = root.NSE || {};
  root.NSE.marketResearch = { init: init, updatePrices: setPrices };
})(window);
