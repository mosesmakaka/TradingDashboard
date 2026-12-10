/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : central-intelligence/events.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import roster from "./logos/roster.json" with { type: "json" };
import { articleTickers } from "./sources.mjs";

const day = 86_400_000;
const types = ["deal", "corporate action", "results"];
const commonWords = new Set(["about", "after", "amid", "announces", "company", "from", "group",
  "kenya", "limited", "over", "report", "reports", "says", "that", "this", "with"]);

function subject(title) {
  const words = title.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  const terms = new Set(words.filter(word => !commonWords.has(word)));
  const figures = [...new Set((title.match(/\b\d[\d,]*(?:\.\d+)?%?/g) ?? [])
    .map(value => value.replaceAll(",", "")))].sort().join("|");
  return { terms, figures };
}

function sharesSubject(a, b) {
  const shared = [...a.subject.terms].filter(term => b.subject.terms.has(term)).length;
  return shared >= 3 && shared * 3 >= 2 * Math.min(a.subject.terms.size, b.subject.terms.size);
}

function evidenceRows(edition) {
  const feeds = edition.news?.feeds ?? [];
  const articles = feeds.flatMap(feed => feed.articles ?? []);
  const publisherStatus = new Map(feeds.map(feed => [feed.publisher, feed.status]));
  const issuerStatus = new Map((edition.companies ?? []).map(company => [company.ticker, company.status]));
  const headlines = (articles.length ? articles : edition.news?.articles ?? []).map(article => ({
    title: article.title, url: article.url, source: article.publisher, type: article.category,
    tickers: articleTickers(article), sourceStatus: publisherStatus.get(article.publisher) ?? "unavailable",
    date: article.publishedAt, dateBasis: "publisher date"
  }));
  const disclosures = (edition.signals ?? []).filter(signal => signal.evidence === "issuer index").map(signal => ({
    title: signal.title, url: signal.url, source: signal.attribution, type: signal.type,
    tickers: signal.tickers, sourceStatus: issuerStatus.get(signal.attribution) ?? "unavailable", date: signal.observedAt, dateBasis: "first indexed"
  }));
  return [...headlines, ...disclosures];
}

export function researchEvents(edition, params) {
  const rawTicker = params.get("ticker");
  const ticker = rawTicker && (roster.aliases[rawTicker] ?? rawTicker);
  const type = params.get("type");
  const size = params.get("limit") ?? "15";
  if ((rawTicker !== null && !Object.hasOwn(roster.companies, ticker)) ||
      (type !== null && !types.includes(type)) ||
      !/^(?:[1-9]|[12][0-9]|30)$/.test(size)) return null;

  const asOf = Date.parse(edition.checkedAt);
  const seen = new Set();
  const rows = evidenceRows(edition)
    .map(row => ({ ...row, time: Date.parse(row.date), subject: subject(row.title) }))
    .filter(row => types.includes(row.type) && (!type || type === row.type) &&
      row.time >= asOf - 14 * day && row.time <= asOf)
    .sort((a, b) => a.time - b.time || a.url.localeCompare(b.url));

  const groups = [];
  for (const row of rows) {
    for (const symbol of row.tickers) {
      const canonical = roster.aliases[symbol] ?? symbol;
      if (!Object.hasOwn(roster.companies, canonical) || (ticker && ticker !== canonical)) continue;
      const key = canonical + " " + row.url;
      if (seen.has(key)) continue;
      seen.add(key);
      const group = groups.find(item => item.ticker === canonical && item.type === row.type &&
        row.time - item.anchor.time <= 3 * day && sharesSubject(item.anchor, row) &&
        (!row.subject.figures || !item.figures || row.subject.figures === item.figures));
      if (group) {
        group.rows.push(row);
        group.figures ||= row.subject.figures;
      } else {
        groups.push({ ticker: canonical, type: row.type, anchor: row, rows: [row], figures: row.subject.figures });
      }
    }
  }

  const events = groups.map(group => {
    const newest = group.rows.at(-1);
    const issuer = group.rows.find(row => row.dateBasis === "first indexed");
    const evidence = [...group.rows].reverse().map(({ title, url, source, sourceStatus, date, dateBasis }) =>
      ({ title, url, source, sourceStatus, date, dateBasis }));
    return {
      ticker: group.ticker, type: group.type, headline: (issuer ?? newest).title,
      lastEvidenceAt: newest.date, sourceCount: new Set(evidence.map(item => item.source.toLowerCase())).size,
      issuerEvidence: Boolean(issuer), evidence
    };
  }).sort((a, b) => b.lastEvidenceAt.localeCompare(a.lastEvidenceAt) ||
    b.sourceCount - a.sourceCount || a.ticker.localeCompare(b.ticker) ||
    a.evidence[0].url.localeCompare(b.evidence[0].url));

  return { matches: events.length, events: events.slice(0, Number(size)) };
}
