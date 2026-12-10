/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : central-intelligence/worker.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import { marketLab } from "./lab.mjs";
import { analyzeCompany, analyzeMarket } from "./analysis.mjs";
import { collectionHealth, collectionPlan } from "./collector.mjs";
import { collectIndicators, emptyIndicators } from "./indicators.mjs";
import { answerQuestion } from "./questions.mjs";
import { answerWithTeam, runTeamBrief, validateBrief } from "./team.mjs";
import { buildFeed, collectMarketSources, marketSources } from "./feed.mjs";
import { archiveEntry, buildDesk, deskView } from "./desk.mjs";
import { researchEvents } from "./events.mjs";
import { logoDirectory, serveLogo } from "./logos.mjs";
import { researchCompany, researchCompare, researchMacro, researchStatus, researchTopics, searchResearch } from "./research.mjs";
import marketData from "../scripts/market-data.js";
import marketHistory from "../public/js/market-history.js";
import { collectIntelligence, scan, summarizeCoverage } from "../scripts/issuer-intelligence.mjs";
import { classify, fetchPublisher, issuerMedia, publishers } from "./sources.mjs";

const service = "ziidi-central-intelligence";
const editionKey = "central-edition-v1";
const cacheAge = 300;
const unavailable = { error: "Central Intelligence is waiting for its first indexed edition." };

export { validateBrief };

function json(body, status = 200, cached = false) {
  return new Response(JSON.stringify(body), {
    status, headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cached ? "public, max-age=" + cacheAge : "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}

async function load(db, key) {
  const row = await db.prepare("SELECT value FROM app_meta WHERE key = ?").bind(key).first();
  return row ? JSON.parse(row.value) : null;
}

async function saveEdition(db, value) {
  const current = db.prepare(`INSERT INTO app_meta (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value
    WHERE json_extract(app_meta.value,'$.checkedAt') <= json_extract(excluded.value,'$.checkedAt')`)
    .bind(editionKey, JSON.stringify(value));
  const historical = db.prepare(`INSERT INTO research_days(day, checked_at, summary) VALUES (?, ?, ?)
    ON CONFLICT(day) DO UPDATE SET checked_at=excluded.checked_at,summary=excluded.summary
    WHERE research_days.checked_at <= excluded.checked_at`)
    .bind(value.checkedAt.slice(0, 10), value.checkedAt, JSON.stringify(archiveEntry(value.desk, value.brief)));
  await db.batch([current, historical]);
}

export function coverageSignals(news, issuer) {
  const publisherSignals = news.articles.filter(item => item.category !== "market news").map(item => ({
    title: item.title, type: item.category, attribution: item.publisher, url: item.url,
    tickers: item.tickers, observedAt: item.publishedAt, evidence: "publisher headline"
  }));
  const issuerSignals = (issuer.activity ?? []).filter(item => item.change === "added").map(item => ({
    title: item.title, type: classify(item.title), attribution: item.ticker,
    url: item.url, tickers: [item.ticker], observedAt: item.observedAt, evidence: "issuer index"
  }));
  const seen = new Set();
  return [...publisherSignals, ...issuerSignals]
    .sort((a, b) => (b.observedAt ?? "").localeCompare(a.observedAt ?? "") || a.url.localeCompare(b.url))
    .filter(item => !seen.has(item.url) && seen.add(item.url))
    .slice(0, 30);
}

async function collectNews(prior, fetcher, checkedAt) {
  const feeds = await Promise.all(publishers.map(async publisher => {
    try {
      return { publisher: publisher.name, status: "indexed", lastSuccessAt: checkedAt,
        articles: await fetchPublisher(publisher, fetcher) };
    } catch {
      const previous = prior?.feeds.find(feed => feed.publisher === publisher.name);
      return { publisher: publisher.name, status: previous?.articles.length ? "retained" : "unavailable",
        lastSuccessAt: previous?.lastSuccessAt ?? null, articles: previous?.articles ?? [] };
    }
  }));
  const seenURLs = new Set();
  const seenTitles = new Set();
  const articles = feeds.flatMap(feed => feed.articles)
    .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "") || a.url.localeCompare(b.url))
    .filter(item => {
      const title = item.title.toLowerCase();
      if (seenURLs.has(item.url) || seenTitles.has(title)) return false;
      seenURLs.add(item.url);
      seenTitles.add(title);
      return true;
    });
  return { checkedAt, feeds, articles };
}

function briefEvidence(edition) {
  const developments = (edition.desk?.followUps ?? []).filter(item => item.status !== "awaiting update")
    .slice(0, 3).flatMap(item => item.evidence.slice(0, 2).map(source => ({
      headline: source.title, publisher: source.source, url: source.url, date: source.date,
      evidence: source.dateBasis === "first indexed" ? "issuer index discovery" : "publisher headline",
      dateBasis: source.dateBasis, status: source.sourceStatus, ticker: item.ticker
    })));
  const primary = (edition.marketNotes ?? []).flatMap(source => source.documents.slice(0, 1).map(document => ({
    headline: document.title, publisher: source.name, url: document.url, date: document.firstIndexedAt,
    evidence: "official market index", dateBasis: "first indexed", status: source.status
  })));
  const issuerLinks = (edition.activity ?? []).filter(item => item.change === "added").slice(0, 3).map(item => ({
    headline: item.title, publisher: item.ticker, url: item.url, date: item.observedAt,
    evidence: "issuer index discovery", dateBasis: "first indexed", ticker: item.ticker
  }));
  const headlines = edition.news.articles.filter(item => item.publishedAt).slice(0, 8).map(item => ({
    headline: item.title, publisher: item.publisher, url: item.url, date: item.publishedAt,
    evidence: "publisher headline", dateBasis: "publisher date"
  }));
  const seen = new Set();
  return [...developments, ...primary, ...issuerLinks, ...headlines]
    .filter(item => !seen.has(item.url) && seen.add(item.url)).slice(0, 12)
    .map((item, index) => ({ id: index + 1, ...item }));
}

export async function dailyBrief(env, evidence, checkedAt, edition = { checkedAt }) {
  return runTeamBrief(env, edition, evidence, checkedAt, load);
}

function retainedIssuers(previous) {
  const retain = item => ({ ...item, status: item.documents?.length ? "stale" : "unavailable", newDisclosures: null });
  const companies = (previous?.companies ?? []).map(retain);
  const marketSource = previous?.marketSource ? retain(previous.marketSource) : null;
  return { version: 1, companies, marketSource, activity: previous?.activity ?? [],
    coverage: previous ? summarizeCoverage(marketSource ? [...companies, marketSource] : companies) : null,
    breadth: previous?.breadth ? { ...previous.breadth, status: "stale" } : null };
}

export async function refreshEdition(env, fetcher = fetch, now = new Date(), requestedMode = "full") {
  const checkedAt = now.toISOString();
  const previous = await load(env.DB, editionKey);
  if (Date.parse(previous?.checkedAt) >= now.getTime()) return previous;
  const { mode, catchUp } = collectionPlan(previous, requestedMode, now.getTime());
  const lastFullIssues = mode === "full" ? [] : previous.collection?.lastFullIssues ?? [];
  let indicators = previous?.indicators;
  let issuer = previous;
  let market = previous?.market;
  let marketNotes = previous?.marketNotes ?? [];
  if (mode === "full") {
    indicators = await collectIndicators(indicators, fetcher, checkedAt);
    let quoteStatus = marketData.status(env).available ? "saved" : "provider-unconfigured";
    if (quoteStatus === "saved") {
      try { await marketData.captureMarketDay({ env, fetchImpl: fetcher }); }
      catch { quoteStatus = "provider-unavailable"; lastFullIssues.push("quote-capture"); }
    }
    let archive = [];
    try {
      archive = (await marketData.withMarketHistory(env, { snapshots: [] })).snapshots.filter(snapshot =>
        snapshot.source && !["Synthetic demonstration quotes", "Personal ledger"].includes(snapshot.source));
      const report = marketHistory.radar(archive, {});
      const old = previous?.market?.report;
      const regressed = old?.quoteDate && (!report.quoteDate || old.quoteDate > report.quoteDate ||
        (old.quoteDate === report.quoteDate && old.paired > report.paired));
      market = { status: regressed ? "retained" : quoteStatus, currency: "KES", report: regressed ? old : report };
    } catch {
      lastFullIssues.push("quote-archive");
      market = { status: market?.report?.quoteDate ? "retained" : "archive-unavailable", currency: "KES",
        report: market?.report ?? marketHistory.radar([], {}) };
    }
    try {
      issuer = await collectIntelligence(env.DB, async () => archive, fetcher, now);
    } catch {
      lastFullIssues.push("issuer-index");
      issuer = retainedIssuers(previous);
    }
    marketNotes = await collectMarketSources(scan, marketNotes, fetcher, checkedAt);
  }
  const news = await collectNews(previous?.news, fetcher, checkedAt);
  const companies = mode === "full" ? issuer.companies.map(company => ({ ...company, media: issuerMedia(company) })) : issuer.companies;
  const edition = { ...issuer, checkedAt, service, companies, news, market, marketNotes, signals: coverageSignals(news, issuer) };
  edition.desk = await buildDesk(edition, previous?.desk, mode);
  const priorComplete = previous?.collection ? previous.collection.lastCompleteFullAt : previous?.desk?.sources?.lastFullCheckAt;
  edition.collection = { mode, catchUp, lastFullIssues,
    lastCompleteFullAt: mode === "full" && !lastFullIssues.length ? checkedAt : priorComplete ?? null };
  edition.indicators = indicators;
  edition.analysis = analyzeMarket(edition);
  edition.lab = marketLab(edition);
  edition.brief = await dailyBrief(env, briefEvidence(edition), checkedAt, edition);
  await saveEdition(env.DB, edition);
  return edition;
}

async function authorized(request, secret) {
  const header = request.headers.get("authorization");
  if (!secret || !header?.startsWith("Bearer ") || header.length > 200) return false;
  const encoder = new TextEncoder();
  const [expected, supplied] = await Promise.all([secret, header.slice(7)].map(value =>
    crypto.subtle.digest("SHA-256", encoder.encode(value))));
  const a = new Uint8Array(expected), b = new Uint8Array(supplied);
  let delta = 0;
  for (let i = 0; i < a.length; i++) delta |= a[i] ^ b[i];
  return delta === 0;
}

async function collectWithLease(env, mode, now = new Date()) {
  const key = "central-collector-lease";
  const expiry = Date.now() + 180_000;
  const lease = await env.DB.prepare(`INSERT INTO app_meta(key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(app_meta.value AS INTEGER) <= ?
    RETURNING key`).bind(key, String(expiry), Date.now()).first();
  if (!lease) return null;
  try {
    return await refreshEdition(env, fetch, now, mode);
  } finally {
    await env.DB.prepare("DELETE FROM app_meta WHERE key=? AND value=?").bind(key, String(expiry)).run();
  }
}

export default {
  async scheduled(event, env) {
    const mode = event.cron === "0,30,45 * * * *" ? "news" : "full";
    await collectWithLease(env, mode, new Date(event.scheduledTime));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/healthz") return json({ ok: true, service, version: 1 });
    try {
      if (request.method === "GET" && url.pathname === "/v1/logos") {
        return json(logoDirectory(url.origin), 200, true);
      }
      const logo = /^\/v1\/logos\/([A-Z0-9.-]{1,12})\.png$/.exec(url.pathname);
      if (logo && (request.method === "GET" || request.method === "HEAD")) {
        return await serveLogo(logo[1], env.DB, request) ?? json({ error: "Logo unavailable." }, 404);
      }
      if (url.pathname === "/internal/index" && request.method === "POST" &&
          await authorized(request, env.CENTRAL_REFRESH_TOKEN)) {
        const edition = await collectWithLease(env, "full");
        if (!edition) return json({ error: "A collection run is already active." }, 409);
        return json({ service, checkedAt: edition.checkedAt, coverage: edition.coverage,
          publisherCount: edition.news.feeds.filter(feed => feed.status === "indexed").length,
          briefStatus: edition.brief.status, quoteStatus: edition.market.status });
      }
      if (url.pathname === "/v1/answer" && request.method === "POST") {
        if (!request.headers.get("content-type")?.startsWith("application/json")) {
          return json({ error: "An application/json request is required." }, 415);
        }
        const reader = request.body?.getReader();
        if (!reader) return json({ error: "A question is required." }, 400);
        let body = "";
        let size = 0;
        const decoder = new TextDecoder();
        try {
          for (;;) {
            const part = await reader.read();
            if (part.done) break;
            size += part.value.byteLength;
            if (size > 8192) {
              await reader.cancel();
              return json({ error: "Question request is too large." }, 413);
            }
            body += decoder.decode(part.value, { stream: true });
          }
        } finally { reader.releaseLock(); }
        let input;
        try { input = JSON.parse(body + decoder.decode()); }
        catch { return json({ error: "Invalid JSON request." }, 400); }
        const edition = await load(env.DB, editionKey);
        if (!edition) return json(unavailable, 503);
        let history = [];
        if (typeof input?.question === "string" && input.question.length <= 1200 &&
            /\b(?:history|timeline|last week|previous week|20\d\d-\d{2}-\d{2})\b/i.test(input.question)) {
          const archived = await env.DB.prepare("SELECT summary FROM research_days ORDER BY day DESC LIMIT 14").all();
          history = archived.results.map(row => JSON.parse(row.summary));
        }
        const answer = answerQuestion(edition, input?.question, input?.ticker, history);
        return answer ? json(await answerWithTeam(env, edition, answer, input.question, input?.ticker))
          : json({ error: "Invalid research question or company symbol." }, 400);
      }
      if (request.method !== "GET" || !/^\/v1\/(?:edition|news|market|macro|compare|topics|lab|analysis(?:\/[A-Z0-9.\-]{1,12})?|brief|deals|events|desk|inbox|archive|feed|sources|status|search|screen|companies(?:\/[A-Z0-9.\-]{1,12})?)$/.test(url.pathname)) {
        return json({ error: "Endpoint unavailable." }, 404);
      }
      const edition = await load(env.DB, editionKey);
      if (url.pathname === "/v1/status") return json({ service, ...researchStatus(edition), collection: collectionHealth(edition) });
      if (!edition) return json(unavailable, 503);
      const { checkedAt, news, market, brief, signals, companies } = edition;
      const metadata = { service, checkedAt };
      switch (url.pathname) {
      case "/v1/edition": {
        if (url.searchParams.get("view") === "iphone") {
          const { marketSource, breadth, coverage, activity } = edition;
          const { aliases, logos } = logoDirectory(url.origin);
          return json({ ...metadata, companies, marketSource, breadth, coverage, activity, market, brief, signals,
            logoDirectory: { aliases, logos: logos.map(({ ticker, url }) => ({ ticker, url })) } }, 200, true);
        }
        const { desk, ...publicEdition } = edition;
        return json({ ...publicEdition, logoDirectory: logoDirectory(url.origin) }, 200, true);
      }
      case "/v1/desk": {
        if (!edition.desk) return json({ error: "The research desk is waiting for a scheduled collection." }, 503);
        const desk = deskView(edition.desk, url.searchParams);
        return desk ? json(desk, 200, true) : json({ error: "Invalid watchlist symbols." }, 400);
      }
      case "/v1/feed": {
        const feed = buildFeed(edition, url.origin, url.searchParams);
        return feed ? json(feed, 200, true) : json({ error: "Invalid market feed scope." }, 400);
      }
      case "/v1/sources": return json({ ...metadata,
        market: edition.marketNotes ?? marketSources.map(source => ({ ...source, status: "unavailable", documents: [] })),
        issuer: companies.map(({ ticker, issuer, sourceURL, status, lastSuccessAt }) =>
          ({ ticker, issuer, sourceURL, status, lastSuccessAt })),
        publishers: news.feeds.map(({ publisher, status, lastSuccessAt }) => ({ publisher, status, lastSuccessAt }))
      }, 200, true);
      case "/v1/inbox": return json({ ...metadata, alerts: edition.desk?.alerts ?? [] }, 200, true);
      case "/v1/archive": {
        const rows = await env.DB.prepare("SELECT summary FROM research_days ORDER BY day DESC LIMIT 14").all();
        return json({ ...metadata, days: rows.results.map(row => JSON.parse(row.summary)) }, 200, true);
      }
      case "/v1/events": {
        const result = researchEvents(edition, url.searchParams);
        return result ? json({ ...metadata, ...result }, 200, true)
          : json({ error: "Invalid event filters." }, 400);
      }
      case "/v1/search": {
        const found = searchResearch(edition, url.searchParams);
        return found ? json({ ...metadata, ...found }, 200, true)
          : json({ error: "Invalid research search filters." }, 400);
      }
      case "/v1/news": return json({ ...metadata, articles: news.articles,
        feeds: news.feeds.map(({ articles: _, ...summary }) => summary) }, 200, true);
      case "/v1/lab": return json(edition.lab ?? marketLab(edition), 200, true);
      case "/v1/market": return json({ ...metadata, ...market }, 200, true);
      case "/v1/macro": return json({ ...metadata, ...researchMacro(edition), indicators: edition.indicators ?? emptyIndicators }, 200, true);
      case "/v1/compare": {
        const compared = researchCompare(edition, url.origin, url.searchParams);
        return compared ? json({ ...metadata, ...compared }, 200, true)
          : json({ error: "Provide 2 to 5 valid NSE ticker symbols to compare." }, 400);
      }
      case "/v1/topics": return json({ ...metadata, ...researchTopics(edition) }, 200, true);
      case "/v1/analysis": {
        const rawTickers = url.searchParams.get("tickers");
        if (rawTickers !== null) {
          const symbols = [...new Set(rawTickers.split(",").map(item => item.trim().toUpperCase()).filter(Boolean))];
          if (!symbols.length || symbols.length > 20 || symbols.some(symbol => !companies.some(c => c.ticker === symbol) && !analyzeCompany(edition, symbol))) {
            return json({ error: "Invalid watchlist symbols." }, 400);
          }
          return json({ ...metadata, ...analyzeMarket(edition, symbols) }, 200, true);
        }
        return json({ ...metadata, ...(edition.analysis ?? analyzeMarket(edition)) }, 200, true);
      }
      case "/v1/brief": return json({ ...metadata, ...brief }, 200, true);
      case "/v1/deals": return json({ ...metadata, signals: signals.filter(item => item.type === "deal") }, 200, true);
      case "/v1/companies": return json({ ...metadata, companies }, 200, true);
      case "/v1/screen": {
        if (!market.report.paired) return json({ ...metadata, error: "Comparable market quotes are unavailable.", status: market.status }, 503);
        try {
          return json({ ...metadata, quoteDate: market.report.quoteDate,
            ...marketHistory.screenRadar(market.report, url.searchParams.get("q")) });
        } catch {
          return json({ error: "Use a supported filter such as gain above 2% or unusual moves." }, 400);
        }
      }
      default: {
        if (url.pathname.startsWith("/v1/analysis/")) {
          const result = analyzeCompany(edition, url.pathname.split("/").at(-1));
          return result ? json({ ...metadata, ...result }, 200, true)
            : json({ error: "Company analysis unavailable." }, 404);
        }
        const company = researchCompany(edition, url.pathname.split("/").at(-1));
        return company ? json({ ...metadata, ...company }, 200, true)
          : json({ error: "Company coverage unavailable." }, 404);
      }
      }
    } catch (error) {
      console.error("central_request_failed", { name: error?.name });
      return json({ error: "Research data is temporarily unavailable." }, 503);
    }
  }
};
