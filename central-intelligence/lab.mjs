/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : central-intelligence/lab.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import roster from "./logos/roster.json" with { type: "json" };
import { sectorName } from "./analysis.mjs";
import { articleTickers, classify, identifyIssuers } from "./sources.mjs";

const dayMs = 86_400_000;
const nairobiOffset = 3 * 3_600_000;
const symbol = ticker => roster.aliases[ticker] ?? ticker;
const isListed = ticker => Object.hasOwn(roster.companies, ticker);
const todayInNairobi = ms => new Date(ms + nairobiOffset).toISOString().slice(0, 10);

function validSession(date) {
  const ms = Date.parse(date);
  return typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(ms) && new Date(ms).toISOString().startsWith(date);
}

function movements(rows) {
  const sorted = rows.map(row => row.changePct).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return {
    advancing: sorted.filter(move => move > 0).length,
    unchanged: sorted.filter(move => move === 0).length,
    declining: sorted.filter(move => move < 0).length,
    medianMovePct: sorted.length ? (sorted[mid] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2 : null
  };
}

function pricePanel(market, checkedAt) {
  const report = market?.report ?? {};
  const asOf = todayInNairobi(Date.parse(checkedAt));
  const quoteDate = validSession(report.quoteDate) && report.quoteDate <= asOf ? report.quoteDate : null;
  const previousDate = validSession(report.previousDate) && quoteDate && report.previousDate < quoteDate ? report.previousDate : null;
  const byTicker = new Map();
  const ambiguous = new Set();
  if (previousDate && market.currency === "KES" && report.status !== "sample") {
    for (const row of report.rows ?? []) {
      const ticker = symbol(row.ticker);
      const time = Date.parse(row.asOf);
      const prior = Date.parse(row.previousAsOf);
      if (!isListed(ticker) || !row.source?.trim() || ["Personal ledger", "Synthetic demonstration quotes"].includes(row.source) ||
          !Number.isFinite(row.changePct) || !Number.isFinite(row.price) || row.price <= 0 ||
          !Number.isFinite(time) || time > Date.parse(checkedAt) || todayInNairobi(time) !== quoteDate ||
          !Number.isFinite(prior) || todayInNairobi(prior) !== previousDate) continue;
      if (byTicker.has(ticker)) ambiguous.add(ticker);
      byTicker.set(ticker, { ticker, sector: sectorName(ticker), source: row.source, price: row.price, changePct: row.changePct });
    }
  }
  for (const ticker of ambiguous) byTicker.delete(ticker);
  const rows = [...byTicker.values()];
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.sector)) groups.set(row.sector, []);
    groups.get(row.sector).push(row);
  }
  const sectors = [...groups].map(([sector, group]) => ({ sector, count: group.length, ...movements(group) }))
    .sort((a, b) => b.medianMovePct - a.medianMovePct || a.sector.localeCompare(b.sector));
  const providerStatus = market?.status ?? "provider-unavailable";
  const status = rows.length ? "available" : ["provider-unconfigured", "provider-unavailable"].includes(providerStatus)
    ? providerStatus : "no-comparables";
  return { status, providerStatus, quoteDate, previousDate, currency: "KES",
    ageDays: quoteDate ? (Date.parse(asOf) - Date.parse(quoteDate)) / dayMs : null,
    rosterCount: Object.keys(roster.companies).length, comparableCount: rows.length, ...movements(rows),
    sources: [...new Set(rows.map(row => row.source))].sort(), sectors,
    movers: rows.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct) || a.ticker.localeCompare(b.ticker)).slice(0, 6) };
}

const mix = () => ({ issuer: 0, official: 0, reporting: 0 });

function rankedMix(highlights, groupName, keys) {
  const groups = new Map();
  for (const record of highlights) {
    for (const key of keys(record)) {
      if (!groups.has(key)) groups.set(key, { [groupName]: key, count: 0, ...mix() });
      const group = groups.get(key);
      group[record.kind] += 1;
      group.count += 1;
    }
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a[groupName].localeCompare(b[groupName]));
}

function evidencePanel(edition) {
  const end = Date.parse(edition.checkedAt);
  const days = Array.from({ length: 7 }, (_, i) => ({ date: todayInNairobi(end - (6 - i) * dayMs), ...mix() }));
  const byDay = new Map(days.map(day => [day.date, day]));
  const records = new Map();
  const health = { indexed: 0, retained: 0, unavailable: 0 };
  function sourceHealth(status) {
    const key = status === "indexed" ? "indexed" : ["retained", "stale"].includes(status) ? "retained" : "unavailable";
    health[key]++;
    return key;
  }
  function add(item, kind, source, sourceStatus, date, tickers) {
    const stamp = Date.parse(date);
    if (!source || !item.title || !Number.isFinite(stamp) || stamp > end || !byDay.has(todayInNairobi(stamp))) return;
    if (typeof item.url !== "string" || !URL.canParse(item.url)) return;
    const url = new URL(item.url);
    if (url.protocol !== "https:" || url.username || url.password) return;
    url.hash = "";
    if (records.has(url.href)) return;
    const symbols = [...new Set(tickers.map(symbol).filter(isListed))];
    records.set(url.href, { title: item.title, url: url.href, source, kind, sourceStatus,
      date: new Date(stamp).toISOString(), dateBasis: kind === "reporting" ? "publisher date" : "first indexed",
      topic: classify(item.title), tickers: symbols, sectors: [...new Set(symbols.map(sectorName))].sort() });
  }
  for (const company of edition.companies ?? []) {
    const status = sourceHealth(company.status);
    for (const item of company.documents ?? []) add(item, "issuer", company.issuer, status, item.firstIndexedAt, [company.ticker]);
  }
  const official = [...(edition.marketNotes ?? []), ...(edition.marketSource ? [edition.marketSource] : [])];
  for (const site of official) {
    const status = sourceHealth(site.status);
    for (const item of site.documents ?? []) {
      add(item, "official", site.name ?? site.issuer, status, item.firstIndexedAt, identifyIssuers(item.title));
    }
  }
  const publishers = new Map((edition.news?.feeds ?? []).map(feed => [feed.publisher, sourceHealth(feed.status)]));
  for (const item of edition.news?.articles ?? []) {
    add(item, "reporting", item.publisher, publishers.get(item.publisher) ?? "unavailable", item.publishedAt, articleTickers(item));
  }
  const highlights = [...records.values()].sort((a, b) => b.date.localeCompare(a.date) || a.url.localeCompare(b.url));
  for (const row of highlights) byDay.get(todayInNairobi(Date.parse(row.date)))[row.kind]++;
  return { days, highlights,
    topics: rankedMix(highlights, "topic", row => [row.topic]),
    sectors: rankedMix(highlights, "sector", row => row.sectors),
    indexedSourceCount: health.indexed, retainedSourceCount: health.retained, unavailableSourceCount: health.unavailable };
}

export function marketLab(edition) {
  const research = evidencePanel(edition);
  const links = new Set(research.highlights.map(row => row.url));
  const followUps = (edition.desk?.followUps ?? []).flatMap(item => {
    if (item.status === "awaiting update" || !item.nextCheck) return [];
    const urls = (item.evidence ?? []).map(row => row.url).filter(url => links.has(url));
    return urls.length ? [{ id: item.id, ticker: item.ticker, title: item.headline, nextCheck: item.nextCheck, urls }] : [];
  }).slice(0, 3);
  return { checkedAt: edition.checkedAt, prices: pricePanel(edition.market, edition.checkedAt), research, followUps,
    indicators: edition.indicators ?? { source: "Central Bank of Kenya", url: "https://www.centralbank.go.ke/new-rates/",
      status: "unavailable", checkedAt: null, readings: [] } };
}
