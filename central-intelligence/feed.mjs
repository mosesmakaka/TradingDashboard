import { articleTickers, identifyIssuers } from "./sources.mjs";
import { deskView } from "./desk.mjs";
import roster from "./logos/roster.json" with { type: "json" };

export const marketSources = [
  { id: "nse", name: "Nairobi Securities Exchange", url: "https://www.nse.co.ke/listed-company-announcements/", scope: "Listed company announcements" },
  { id: "cbk", name: "Central Bank of Kenya", url: "https://www.centralbank.go.ke/monetary-policy/", scope: "Monetary policy" },
  { id: "knbs", name: "Kenya National Bureau of Statistics", url: "https://www.knbs.or.ke/", scope: "Inflation and economic releases" }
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

export function answerMarketQuestion(edition, origin, question, suppliedTicker) {
  if (typeof question !== "string" || !question.trim() || question.length > 1200) return null;
  const ticker = suppliedTicker ?? identifyIssuers(question)[0];
  if (ticker != null && (typeof ticker !== "string" || !Object.hasOwn(roster.companies, roster.aliases[ticker] ?? ticker))) return null;
  const personal = /\bmy\s+(?:portfolio|holdings|cash|returns?|trades?|cost basis|account|positions?)\b/i.test(question);
  const params = new URLSearchParams(ticker ? { intent: "company", tickers: ticker } : { intent: "market" });
  const words = new Set((question.toLowerCase().match(/[a-z]{4,}/g) ?? [])
    .filter(word => !["what", "where", "when", "would", "about", "please", "which", "does", "tell", "this", "that"].includes(word)));
  const candidates = buildFeed(edition, origin, params).cards.map(card => {
    const text = (card.title + " " + (card.detail ?? "") + " " + card.kind).toLowerCase();
    return { card, relevance: [...words].filter(word => text.includes(word)).length };
  });
  const selected = candidates.filter(item => item.relevance > 0 || ticker)
    .sort((a, b) => b.relevance - a.relevance).slice(0, 3).map(item => item.card);
  if (personal) return {
    status: "sourced", asOf: edition.checkedAt,
    text: "I can research public market evidence. This request did not include your portfolio records. Open Records for your account’s trades, valuations or returns.",
    citations: []
  };
  if (!selected.length) return {
    status: "insufficient-evidence", asOf: edition.checkedAt,
    text: "There is not enough indexed evidence to answer that question. Try naming an NSE company or a specific earnings release, deal or corporate action.",
    citations: []
  };
  const modelNote = selected.find(item => item.kind === "analysis");
  const research = modelNote ? [modelNote.title] : selected.map(item =>
    item.title + (item.detail ? "\nNext check: " + item.detail : ""));
  return {
    status: modelNote ? "ai-assisted" : "sourced", asOf: edition.checkedAt,
    text: research.join("\n\n"),
    citations: selected.map(item => ({ title: item.title, source: item.source, url: item.url }))
  };
}
