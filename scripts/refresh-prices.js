#!/usr/bin/env node
/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/refresh-prices.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
/*
 * refresh-prices.js: best-effort end-of-day price refresh.
 *
 * Reads each stock page on mansamarkets.com (the same source this project's data came from), extracts the
 * end-of-day price, day change, 52-week range and six-month move, and writes a new snapshot into
 * public/data/prices.json. It is a plain HTML read, not an official API, so if the site changes its layout
 * the parser will report a failure and leave your existing prices alone. Mansa Markets also offers a
 * developer API; check their terms before polling the site, and keep the request rate low.
 *
 * Usage: npm run refresh
 */
"use strict";

const fs = require("fs");
const path = require("path");

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const BASE = "https://www.mansamarkets.com/kenya/";

function toNumber(s) { return parseFloat(String(s).replace(/,/g, "").replace(/\u2212/g, "-")); }
function round2(v) { return Math.round(v * 100) / 100; }

function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

function metaContent(html, names) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const key = tag.match(/\b(?:name|property)=["']([^"']+)["']/i);
    if (key && names.includes(key[1].toLowerCase())) {
      const c = tag.match(/\bcontent=["']([^"']*)["']/i);
      if (c) { return c[1]; }
    }
  }
  return "";
}

/* Returns { ticker, price, changePct, change, asOf, lo52?, hi52?, chg6m? } or throws with a reason. */
function parseStockPage(html) {
  const desc = metaContent(html, ["description", "og:description"]);
  const m = desc.match(/([A-Z0-9-]+) is KSh\s?([\d,]+(?:\.\d+)?) \(([+\-\u2212]?[\d.]+)%\) on NSE Kenya, updated (\d{1,2}) ([A-Za-z]{3}) (\d{4})/);
  if (!m) { throw new Error("price line not found in the page description"); }
  const price = toNumber(m[2]), changePct = toNumber(m[3]);
  const month = MONTHS[m[5].toLowerCase()];
  if (!month || !(price > 0) || Number.isNaN(changePct)) { throw new Error("price line could not be read"); }
  const asOf = m[6] + "-" + String(month).padStart(2, "0") + "-" + String(m[4]).padStart(2, "0");
  const prev = price / (1 + changePct / 100);
  const out = { ticker: m[1], price, changePct, change: round2(price - prev), asOf };
  const text = stripTags(html);
  const range = text.match(/52-Week Range\s*KSh\s*([\d,.]+)\s*Low\s*KSh\s*([\d,.]+)\s*High/i);
  if (range) { out.lo52 = toNumber(range[1]); out.hi52 = toNumber(range[2]); }
  const six = text.match(/Price history\s*([+\-\u2212][\d.]+)%\s*6M/i);
  if (six) { out.chg6m = toNumber(six[1]); }
  return out;
}

async function fetchText(url, fetchImpl) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetchImpl(url, { signal: ctl.signal, headers: { "user-agent": "nse-portfolio-dashboard/1.0 (personal use)", accept: "text/html" } });
    if (!res.ok) { throw new Error("HTTP " + res.status); }
    return await res.text();
  } finally { clearTimeout(timer); }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function refresh(opts) {
  const dataDir = opts.dataDir;
  const fetchImpl = opts.fetchImpl || fetch;
  const delay = opts.delayMs === undefined ? 700 : opts.delayMs;
  const portfolio = JSON.parse(fs.readFileSync(path.join(dataDir, "portfolio.json"), "utf8"));
  const file = path.join(dataDir, "prices.json");
  const prices = JSON.parse(fs.readFileSync(file, "utf8"));

  const held = [...new Set(portfolio.trades.map((t) => t.ticker))];
  const watch = Object.keys(prices.watch || {});
  const report = { updated: [], failed: [], date: null };
  const parsed = {};

  for (const tk of [...held, ...watch]) {
    try {
      const html = await fetchText(BASE + tk.toLowerCase(), fetchImpl);
      const q = parseStockPage(html);
      if (q.ticker !== tk) { throw new Error("page was for " + q.ticker); }
      parsed[tk] = q; report.updated.push(tk);
    } catch (e) {
      report.failed.push({ ticker: tk, reason: e.message });
    }
    if (delay) { await sleep(delay); }
  }

  const snaps = prices.snapshots.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const heldParsed = held.filter((t) => parsed[t]);
  if (heldParsed.length) {
    const counts = {};
    heldParsed.forEach((t) => { counts[parsed[t].asOf] = (counts[parsed[t].asOf] || 0) + 1; });
    const date = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || (a < b ? 1 : -1))[0];
    report.date = date;
    const previous = snaps[snaps.length - 1];
    let snap = snaps.find((s) => s.date === date);
    if (!snap) {
      snap = { date, label: "Close", source: "Mansa Markets stock pages", quotes: JSON.parse(JSON.stringify(previous ? previous.quotes : {})) };
      prices.snapshots.push(snap);
    }
    held.forEach((tk) => {
      const q = parsed[tk];
      if (q) { snap.quotes[tk] = { price: q.price, change: q.change, changePct: q.changePct, asOf: q.asOf }; }
    });
    prices.updated = new Date().toISOString().slice(0, 10);
  }

  Object.keys(parsed).forEach((tk) => {
    const q = parsed[tk];
    if (prices.stocks[tk]) {
      if (q.lo52 !== undefined) { prices.stocks[tk].lo52 = q.lo52; }
      if (q.hi52 !== undefined) { prices.stocks[tk].hi52 = q.hi52; }
      if (q.chg6m !== undefined) { prices.stocks[tk].chg6m = q.chg6m; }
    } else if (prices.watch && prices.watch[tk]) {
      prices.watch[tk].price = q.price; prices.watch[tk].asOf = q.asOf;
    }
  });

  if (report.updated.length) {
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(prices, null, 2) + "\n");
    fs.renameSync(tmp, file);
  }
  return { report, prices };
}

module.exports = { refresh, parseStockPage };

if (require.main === module) {
  refresh({ dataDir: path.join(__dirname, "..", "public", "data") })
    .then(({ report }) => {
      console.log("Updated: " + (report.updated.join(", ") || "none") + (report.date ? " (session " + report.date + ")" : ""));
      report.failed.forEach((f) => console.log("Could not read " + f.ticker + ": " + f.reason));
      if (!report.updated.length) { process.exitCode = 1; }
    })
    .catch((e) => { console.error("Refresh failed: " + e.message); process.exitCode = 1; });
}
