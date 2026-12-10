/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : central-intelligence/research.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import { analyzeCompany } from "./analysis.mjs";
import { researchEvents } from "./events.mjs";
import roster from "./logos/roster.json" with { type: "json" };
import { articleTickers, classify, identifyIssuers } from "./sources.mjs";

const tickerPattern = /^[A-Z0-9.-]{1,12}$/;
const utcDayPattern = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeTicker(value) {
  return value && tickerPattern.test(value) ? value : null;
}

export function researchStatus(edition, now = Date.now()) {
  if (!edition) return { status: "unavailable", checkedAt: null };
  const checkedAt = edition.checkedAt;
  const sourceCoverage = edition.coverage;
  const publisherCoverage = edition.news.feeds.map(({ publisher, status, lastSuccessAt }) => ({ publisher, status, lastSuccessAt }));
  const fresh = Number.isFinite(Date.parse(checkedAt)) && now - Date.parse(checkedAt) <= 12 * 60 * 60 * 1000;
  const indexed = (sourceCoverage?.indexed ?? 0) + publisherCoverage.filter(item => item.status === "indexed").length;
  const notes = edition.marketNotes ?? [];
  const marketSourceCoverage = notes.length ? {
    total: notes.length,
    indexed: notes.filter(item => item.status === "indexed").length,
    retained: notes.filter(item => item.status === "retained").length,
    unavailable: notes.filter(item => item.status === "unavailable").length
  } : undefined;
  return {
    status: !fresh ? "retained" : indexed === 0 ? "degraded" : "available", checkedAt,
    sourceCoverage, publisherCoverage, ...(marketSourceCoverage ? { marketSourceCoverage } : {}), quotes: {
      status: edition.market.status, quoteDate: edition.market.report.quoteDate,
      comparableSymbols: edition.market.report.paired
    },
    ai: { status: edition.brief.status, generatedAt: edition.brief.generatedAt }
  };
}

function searchRows(edition) {
  const companyRows = edition.companies.flatMap(company => company.documents.map(document => ({
    title: document.title, url: document.url, source: company.issuer, tickers: [company.ticker],
    type: "disclosure", category: document.category, date: document.firstIndexedAt ?? null,
    dateBasis: "first indexed", sourceStatus: company.status
  })));
  const marketRows = (edition.marketNotes ?? []).flatMap(source => (source.documents ?? []).map(document => ({
    title: document.title, url: document.url, source: source.name, tickers: identifyIssuers(document.title),
    type: "official", category: classify(document.title), date: document.firstIndexedAt ?? null,
    dateBasis: "first indexed", sourceStatus: source.status
  })));
  const publisherStatus = new Map(edition.news.feeds.map(item => [item.publisher, item.status]));
  const newsRows = edition.news.articles.map(article => ({
    title: article.title, url: article.url, source: article.publisher, tickers: articleTickers(article),
    type: "news", category: article.category, date: article.publishedAt, dateBasis: "publisher date",
    sourceStatus: publisherStatus.get(article.publisher) ?? "unavailable"
  }));
  return [...companyRows, ...marketRows, ...newsRows];
}

export function searchResearch(edition, params) {
  const query = (params.get("q") ?? "").trim();
  const ticker = params.get("ticker");
  const type = params.get("type");
  const from = params.get("from");
  const limitParam = params.get("limit") ?? "20";
  const offsetParam = params.get("offset") ?? "0";
  if (query.length > 100 || (ticker && !normalizeTicker(ticker)) ||
      (type && !["disclosure", "news", "deal", "macro", "regulatory", "official"].includes(type)) ||
      (from && (!utcDayPattern.test(from) || !Number.isFinite(Date.parse(from)) ||
        new Date(from).toISOString().slice(0, 10) !== from)) ||
      !/^\d{1,2}$/.test(limitParam) || Number(limitParam) < 1 || Number(limitParam) > 40 ||
      !/^\d{1,3}$/.test(offsetParam) || Number(offsetParam) > 500) return null;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = searchRows(edition).filter(item => {
    if (ticker && !item.tickers.includes(ticker)) return false;
    if (from && (!item.date || item.date.slice(0, 10) < from)) return false;
    if (["deal", "macro", "regulatory"].includes(type) ? item.category !== type : type && item.type !== type) return false;
    const field = [item.title, item.source, item.category, ...item.tickers].join(" ").toLowerCase();
    return words.every(word => field.includes(word));
  }).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.url.localeCompare(b.url));
  const limit = Number(limitParam), offset = Number(offsetParam);
  return {
    matches: rows.length, items: rows.slice(offset, offset + limit),
    nextOffset: offset + limit < rows.length ? offset + limit : null
  };
}

export function researchCompany(edition, ticker) {
  const company = edition.companies.find(item => item.ticker === ticker);
  if (!company) return null;
  const news = edition.news.articles.filter(item => articleTickers(item).includes(ticker));
  const signals = edition.signals.filter(item => item.tickers.includes(ticker));
  const observation = edition.market.report.rows.find(item => item.ticker === ticker) ?? null;
  const fullAnalysis = analyzeCompany(edition, ticker);
  return {
    ...company, news, signals, market: { quoteDate: edition.market.report.quoteDate, status: edition.market.status, observation },
    evidenceCounts: { disclosures: company.documents.length, news: news.length, signals: signals.length },
    ...(fullAnalysis ? { analysis: {
      sector: fullAnalysis.sector,
      corroboration: fullAnalysis.corroboration,
      summary: fullAnalysis.summary,
      momentum: fullAnalysis.momentum,
      keyFacts: fullAnalysis.keyFacts,
      watchNext: fullAnalysis.watchNext
    } } : {})
  };
}

export function researchMacro(edition) {
  const sources = (edition.marketNotes ?? []).map(source => ({
    id: source.id, name: source.name, scope: source.scope, url: source.url,
    status: source.status, lastSuccessAt: source.lastSuccessAt ?? null,
    documents: (source.documents ?? []).map(doc => ({
      title: doc.title, url: doc.url, category: doc.category ?? classify(doc.title),
      observedAt: doc.firstIndexedAt ?? null, dateBasis: "first indexed"
    }))
  }));
  const publisherStatus = new Map((edition.news?.feeds ?? []).map(item => [item.publisher, item.status]));
  const reporting = (edition.news?.articles ?? [])
    .filter(article => article.category === "macro" || article.category === "regulatory")
    .slice(0, 20)
    .map(article => ({
      title: article.title, url: article.url, source: article.publisher,
      category: article.category, publishedAt: article.publishedAt ?? null,
      dateBasis: "publisher date", sourceStatus: publisherStatus.get(article.publisher) ?? "unavailable",
      excerpt: article.excerpt ?? null
    }));
  return {
    summary: {
      officialSourcesIndexed: sources.filter(item => item.status === "indexed").length,
      officialDocuments: sources.reduce((sum, item) => sum + item.documents.length, 0),
      macroArticles: reporting.filter(item => item.category === "macro").length,
      regulatoryArticles: reporting.filter(item => item.category === "regulatory").length
    },
    sources, reporting
  };
}

export function researchCompare(edition, origin, params) {
  const raw = params.get("tickers");
  if (!raw || raw.length > 80) return null;
  const symbols = [...new Set(raw.split(",").map(item => {
    const clean = item.trim().toUpperCase();
    return roster.aliases[clean] ?? clean;
  }).filter(Boolean))];
  if (symbols.length < 2 || symbols.length > 5 || symbols.some(symbol => !Object.hasOwn(roster.companies, symbol))) return null;
  const companies = symbols.map(ticker => {
    const company = edition.companies?.find(item => item.ticker === ticker);
    const news = (edition.news?.articles ?? []).filter(item => articleTickers(item).includes(ticker));
    const signals = (edition.signals ?? []).filter(item => item.tickers.includes(ticker));
    const events = researchEvents(edition, new URLSearchParams({ ticker, limit: "5" }))?.events ?? [];
    const observation = edition.market?.report?.rows?.find(row => row.ticker === ticker) ?? null;
    const disclosures = company?.documents ?? [];
    return {
      ticker, issuer: company?.issuer ?? roster.companies[ticker],
      logoURL: new URL("/v1/logos/" + ticker + ".png", origin).href,
      status: company?.status ?? "untracked",
      lastSuccessAt: company?.lastSuccessAt ?? null,
      evidenceCounts: { disclosures: disclosures.length, news: news.length, signals: signals.length, events: events.length },
      latestDisclosures: disclosures.slice(0, 3),
      latestNews: news.slice(0, 3),
      activeEvents: events.slice(0, 3),
      market: { quoteDate: edition.market?.report?.quoteDate ?? null, status: edition.market?.status ?? "unavailable", observation }
    };
  });
  return { tickers: symbols, companies };
}

export function researchTopics(edition) {
  const buckets = new Map();
  const add = (topic, item) => {
    const list = buckets.get(topic) ?? [];
    list.push(item);
    buckets.set(topic, list);
  };
  for (const article of edition.news?.articles ?? []) {
    add(article.category || "market news", {
      title: article.title, source: article.publisher, url: article.url,
      tickers: articleTickers(article), date: article.publishedAt ?? null, dateBasis: "publisher date"
    });
  }
  for (const source of edition.marketNotes ?? []) {
    for (const doc of source.documents ?? []) {
      add(classify(doc.title), {
        title: doc.title, source: source.name, url: doc.url,
        tickers: identifyIssuers(doc.title), date: doc.firstIndexedAt ?? null, dateBasis: "first indexed"
      });
    }
  }
  const topics = [...buckets.entries()].map(([topic, items]) => {
    const sorted = items.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.url.localeCompare(b.url));
    const tickers = [...new Set(sorted.flatMap(item => item.tickers))];
    return { topic, count: sorted.length, tickers, items: sorted.slice(0, 3) };
  }).sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic));
  return { topics };
}
