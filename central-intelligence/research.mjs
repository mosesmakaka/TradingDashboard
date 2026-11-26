import { articleTickers } from "./sources.mjs";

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
  return {
    status: !fresh ? "retained" : indexed === 0 ? "degraded" : "available", checkedAt,
    sourceCoverage, publisherCoverage, quotes: {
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
  const publisherStatus = new Map(edition.news.feeds.map(item => [item.publisher, item.status]));
  const newsRows = edition.news.articles.map(article => ({
    title: article.title, url: article.url, source: article.publisher, tickers: articleTickers(article),
    type: "news", category: article.category, date: article.publishedAt, dateBasis: "publisher date",
    sourceStatus: publisherStatus.get(article.publisher) ?? "unavailable"
  }));
  return [...companyRows, ...newsRows];
}

export function searchResearch(edition, params) {
  const query = (params.get("q") ?? "").trim();
  const ticker = params.get("ticker");
  const type = params.get("type");
  const from = params.get("from");
  const limitParam = params.get("limit") ?? "20";
  const offsetParam = params.get("offset") ?? "0";
  if (query.length > 100 || (ticker && !normalizeTicker(ticker)) ||
      (type && !["disclosure", "news", "deal"].includes(type)) ||
      (from && (!utcDayPattern.test(from) || !Number.isFinite(Date.parse(from)) ||
        new Date(from).toISOString().slice(0, 10) !== from)) ||
      !/^\d{1,2}$/.test(limitParam) || Number(limitParam) < 1 || Number(limitParam) > 40 ||
      !/^\d{1,3}$/.test(offsetParam) || Number(offsetParam) > 500) return null;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = searchRows(edition).filter(item => {
    if (ticker && !item.tickers.includes(ticker)) return false;
    if (from && (!item.date || item.date.slice(0, 10) < from)) return false;
    if (type === "deal" ? item.category !== "deal" : type && item.type !== type) return false;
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
  return {
    ...company, news, signals, market: { quoteDate: edition.market.report.quoteDate, status: edition.market.status, observation },
    evidenceCounts: { disclosures: company.documents.length, news: news.length, signals: signals.length }
  };
}
