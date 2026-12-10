/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : central-intelligence/feed.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import { articleTickers, identifyIssuers } from "./sources.mjs";
import { deskView } from "./desk.mjs";
import roster from "./logos/roster.json" with { type: "json" };

export const marketSources = [
  { id: "nse", name: "Nairobi Securities Exchange", url: "https://www.nse.co.ke/listed-company-announcements/", scope: "Listed company announcements" },
  { id: "nse-notices", name: "Nairobi Securities Exchange Notices", url: "https://www.nse.co.ke/news-publications/", scope: "Exchange notices and market circulars" },
  { id: "cbk", name: "Central Bank of Kenya", url: "https://www.centralbank.go.ke/monetary-policy/", scope: "Monetary policy" },
  { id: "cbk-treasury", name: "Central Bank of Kenya Securities", url: "https://www.centralbank.go.ke/bills-and-bonds/", scope: "Treasury bills, bonds and yields" },
  { id: "cma-bulletins", name: "Capital Markets Authority Bulletins", url: "https://www.cma.or.ke/cma-statistical-bulletin/", scope: "Capital markets statistics and bulletins" },
  { id: "knbs", name: "Kenya National Bureau of Statistics", url: "https://www.knbs.or.ke/", scope: "Inflation and economic releases" },
  { id: "treasury", name: "National Treasury of Kenya", url: "https://www.treasury.go.ke/", scope: "Fiscal policy and budget releases" }
];

const intents = new Set(["market", "following", "company"]);
const https = value => typeof value === "string" && value.startsWith("https://") ? value : null;

export function buildFeed(edition, origin, params) {
  const intent = params.get("intent") ?? "market";
  const filter = params.get("tickers");
  const symbols = filter === null ? [] : [...new Set(filter.split(",").map(ticker => roster.aliases[ticker] ?? ticker))];
  if (!intents.has(intent) || symbols.length > 20 || (filter?.length ?? 0) > 259 ||
      symbols.some(ticker => !Object.hasOwn(roster.companies, ticker)) ||
      (intent === "company" && symbols.length !== 1) || (intent === "following" && !symbols.length)) return null;
  const matches = tickers => symbols.length === 0 || tickers.some(ticker => symbols.includes(ticker));
  const desk = edition.desk ? deskView(edition.desk, params) : null;
  const cards = [];
  const seen = new Set();
  function add(card) {
    if (!https(card.url) || seen.has(card.url)) return;
    seen.add(card.url);
    cards.push({ ...card, id: card.kind + "|" + card.url });
  }
  const logo = ticker => ticker && new URL("/v1/logos/" + ticker + ".png", origin).href;
  for (const item of (desk?.followUps ?? []).filter(item => item.status !== "awaiting update").slice(0, 3)) {
    const evidence = item.evidence[0];
    const scenario = desk.scenarios.find(candidate => candidate.id === item.id);
    add({ kind: "developing", title: item.headline, detail: item.nextCheck, ticker: item.ticker,
      source: evidence.source, url: evidence.url, date: evidence.date,
      dateBasis: evidence.dateBasis, sourceStatus: evidence.sourceStatus,
      logoURL: logo(item.ticker), scenario: scenario ? { supporting: scenario.supporting, weakening: scenario.weakening } : null });
  }
  const primary = (edition.marketNotes ?? []).flatMap(source => source.documents.slice(0, 3).map(document => ({
    document, source, tickers: identifyIssuers(document.title)
  })));
  for (const { document, source, tickers } of primary.filter(item => matches(item.tickers)).slice(0, 4)) {
    add({ kind: source.id === "nse" ? "disclosure" : "market context", title: document.title,
      detail: source.scope, ticker: tickers[0], source: source.name, url: document.url, date: document.firstIndexedAt,
      dateBasis: "first indexed", sourceStatus: source.status, logoURL: logo(tickers[0]) });
  }
  const publishers = new Map((edition.news?.feeds ?? []).map(feed => [feed.publisher, feed.status]));
  const brief = edition.brief;
  if (brief?.thesis && brief.points?.length) {
    const leadCitation = brief.points[0]?.citations?.[0];
    if (leadCitation && matches(identifyIssuers(leadCitation.headline ?? ""))) {
      add({ kind: "thesis", title: brief.thesis,
        detail: [brief.transmission, brief.counterpoint].filter(Boolean).join(" · ") || "Team synthesis",
        ticker: leadCitation.ticker ?? identifyIssuers(leadCitation.headline ?? "").find(ticker => symbols.includes(ticker)),
        source: brief.status === "ai-assisted" ? "Central Intelligence Team" : (leadCitation.publisher ?? "Central Intelligence"),
        url: leadCitation.url, date: brief.generatedAt ?? edition.checkedAt,
        dateBasis: brief.status === "ai-assisted" ? "ai synthesis" : (leadCitation.dateBasis ?? "first indexed"),
        sourceStatus: brief.status === "ai-assisted" ? "cited" : "indexed" });
    }
  }
  if (brief?.status === "ai-assisted" && Date.parse(edition.checkedAt) - Date.parse(brief.generatedAt) < 24 * 3_600_000) {
    for (const point of brief.points.slice(0, 2)) {
      const citation = point.citations.find(item => matches(identifyIssuers(item.headline)));
      if (!citation) continue;
      add({ kind: "analysis", title: point.text, detail: "Evidence-linked interpretation",
        ticker: identifyIssuers(citation.headline).find(ticker => symbols.includes(ticker)),
        source: citation.publisher, url: citation.url, date: citation.date,
        dateBasis: citation.dateBasis ?? (citation.evidence === "issuer index discovery" ? "first indexed" : "publisher date"),
        sourceStatus: "cited" });
    }
  }
  for (const article of (edition.news?.articles ?? []).filter(item => matches(articleTickers(item))).slice(0, 5)) {
    const tickers = articleTickers(article);
    add({ kind: "news", title: article.title, ticker: tickers.find(ticker => symbols.includes(ticker)) ?? tickers[0],
      source: article.publisher, url: article.url, date: article.publishedAt,
      dateBasis: "publisher date", sourceStatus: publishers.get(article.publisher) ?? "unavailable",
      imageURL: https(article.imageURL), videoURL: https(article.videoURL) });
  }
  if (intent === "company") {
    for (const company of edition.companies.filter(company => symbols.includes(company.ticker))) {
      for (const document of company.documents.slice(0, 4)) {
        add({ kind: "disclosure", title: document.title, detail: document.category, ticker: company.ticker,
          source: company.issuer, url: document.url, date: document.firstIndexedAt,
          dateBasis: "first indexed", sourceStatus: company.status, logoURL: logo(company.ticker) });
      }
    }
  }
  return { version: 1, asOf: edition.checkedAt, cards: cards.slice(0, 12),
    quoteStatus: edition.market.status };
}

export async function collectMarketSources(scan, previous, fetcher, checkedAt) {
  return Promise.all(marketSources.map(async source => {
    const prior = previous?.find(item => item.id === source.id);
    try {
      const { documents } = await scan(source.url, fetcher);
      const dateByURL = new Map((prior?.documents ?? []).map(item => [item.url, item.firstIndexedAt]));
      return { ...source, status: "indexed", lastSuccessAt: checkedAt,
        documents: documents.map(item => ({ ...item, firstIndexedAt: dateByURL.get(item.url) ?? checkedAt })) };
    } catch {
      return { ...source, status: prior?.documents.length ? "retained" : "unavailable",
        lastSuccessAt: prior?.lastSuccessAt ?? null, documents: prior?.documents ?? [] };
    }
  }));
}
