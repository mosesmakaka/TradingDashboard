/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : central-intelligence/analysis.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import { researchEvents } from "./events.mjs";
import roster from "./logos/roster.json" with { type: "json" };
import { articleTickers, classify, identifyIssuers } from "./sources.mjs";

// CMA Q3 2026 statistical bulletin, table 40. Quick Mart's subsequent listing
// appears under Commercial and Services on the NSE price list of 17 Nov 2026.
export const sectorMap = [
  { name: "Banking", tickers: ["KCB", "EQTY", "ABSA", "COOP", "NCBA", "SBIC", "SCBK", "DTK", "IMH", "HFCK", "BKG", "FMLY"],
    macroNote: "Watch policy rates, Treasury yields and credit quality." },
  { name: "Telecom", tickers: ["SCOM"],
    macroNote: "Watch mobile data, payment revenue and spectrum decisions." },
  { name: "Energy & Petroleum", tickers: ["KEGN", "KPLC", "KPC", "TOTL", "UMME"],
    macroNote: "Watch tariff reviews, fuel costs and currency movements." },
  { name: "Insurance", tickers: ["JUB", "BRIT", "CIC", "KNRE", "LBTY", "SLAM"],
    macroNote: "Watch underwriting margins, investment yields and solvency filings." },
  { name: "Agriculture", tickers: ["KUKZ", "SASN", "WTK", "KAPC", "LIMT", "EGAD"],
    macroNote: "Watch export prices, weather and the shilling." },
  { name: "Manufacturing & Allied", tickers: ["EABL", "BAT", "BOC", "CARB", "UNGA", "FTGH", "AMAC", "MSC", "SKL"],
    macroNote: "Watch consumer demand, excise policy and input costs." },
  { name: "Construction & Allied", tickers: ["ARM", "BAMB", "CRWN", "CABL", "PORT"],
    macroNote: "Watch construction demand, infrastructure spending and materials costs." },
  { name: "Commercial & Services", tickers: ["DCON", "EVRD", "XPRS", "HBE", "KQ", "LKL", "NBV", "NMG", "SMER", "SGL", "TPSE", "UCHM", "SCAN", "QMRT"],
    macroNote: "Check demand and operating costs in each company's business lines." },
  { name: "Investment", tickers: ["CTUM", "HAFR", "KURV", "OCH", "TCL"],
    macroNote: "Watch portfolio valuations, asset sales and funding costs." },
  { name: "Investment Services", tickers: ["NSE"],
    macroNote: "Watch trading activity, listings and exchange fee income." },
  { name: "Automobiles & Accessories", tickers: ["CGEN"],
    macroNote: "Watch vehicle demand and the shilling cost of imports." }
];

const sectorByTicker = new Map(sectorMap.flatMap(sector => sector.tickers.map(ticker => [ticker, sector])));
export const sectorName = ticker => sectorByTicker.get(ticker)?.name ?? "Unclassified";

function extractFigures(text) {
  if (typeof text !== "string") return [];
  const matches = text.match(/(?:KES|KSh|USD|\$)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:billion|million|bn|mn|B|M))?|\b\d+(?:\.\d+)?%|\b(?:FY|H[12]|Q[1-4])\s?20\d\d\b/gi) ?? [];
  return [...new Set(matches.map(item => item.trim()))].slice(0, 4);
}

function documentKind(doc) {
  const title = doc.title ?? "";
  if (/presentation|briefing|booklet|investor/i.test(title)) return "investor briefing";
  if (/annual report|integrated report/i.test(title)) return "annual report";
  if (/results|earnings|profit|revenue|financial/i.test(title)) return "financial results";
  if (/dividend|agm|shareholder|book closure/i.test(title)) return "shareholder notice";
  return doc.category ?? "issuer document";
}

function corroborationLevel(primaryCount, newsCount, marketOfficialCount) {
  if ((primaryCount > 0 || marketOfficialCount > 0) && newsCount > 0) return "primary-and-reporting";
  if (primaryCount > 0 || marketOfficialCount > 0) return "primary-only";
  if (newsCount > 0) return "reporting-only";
  return "limited";
}

export function analyzeCompany(edition, rawTicker) {
  const ticker = roster.aliases[rawTicker] ?? rawTicker;
  if (!ticker || !Object.hasOwn(roster.companies, ticker)) return null;

  const company = edition.companies?.find(item => item.ticker === ticker);
  const issuer = company?.issuer ?? roster.companies[ticker];
  const sector = sectorByTicker.get(ticker) ?? null;

  const documents = (company?.documents ?? []).map(doc => ({
    title: doc.title,
    url: doc.url,
    kind: documentKind(doc),
    referenceYear: doc.referenceYear ?? null,
    observedAt: doc.firstIndexedAt ?? null,
    dateBasis: "first indexed",
    facts: extractFigures(doc.title)
  }));

  const recentActivity = (edition.activity ?? [])
    .filter(item => item.ticker === ticker)
    .map(item => ({
      title: item.title,
      url: item.url,
      change: item.change,
      observedAt: item.observedAt ?? null
    }));

  const news = (edition.news?.articles ?? [])
    .filter(item => articleTickers(item).includes(ticker))
    .map(item => ({
      title: item.title,
      url: item.url,
      publisher: item.publisher,
      category: item.category ?? classify(item.title),
      publishedAt: item.publishedAt ?? null,
      excerpt: item.excerpt ?? null,
      facts: extractFigures(`${item.title} ${item.excerpt ?? ""}`)
    }));

  const events = researchEvents(edition, new URLSearchParams({ ticker, limit: "10" }))?.events ?? [];
  const followUps = (edition.desk?.followUps ?? []).filter(item => item.ticker === ticker);
  const marketQuotes = edition.market?.report?.rows?.find(row => row.ticker === ticker) ?? null;

  const officialMentions = (edition.marketNotes ?? []).flatMap(source =>
    (source.documents ?? [])
      .filter(doc => identifyIssuers(doc.title).includes(ticker))
      .map(doc => ({
        title: doc.title,
        url: doc.url,
        source: source.name,
        category: classify(doc.title),
        observedAt: doc.firstIndexedAt ?? null
      }))
  );

  const macroContext = (edition.marketNotes ?? [])
    .filter(source => (source.documents ?? []).length > 0 && ["cbk", "cbk-treasury", "knbs", "cma-bulletins", "treasury"].includes(source.id))
    .map(source => ({
      source: source.name,
      scope: source.scope,
      latestTitle: source.documents[0].title,
      url: source.documents[0].url,
      observedAt: source.documents[0].firstIndexedAt ?? null
    }));

  const themeCounts = new Map();
  for (const item of news) themeCounts.set(item.category, (themeCounts.get(item.category) ?? 0) + 1);
  for (const item of events) themeCounts.set(item.type, (themeCounts.get(item.type) ?? 0) + 2);
  const dominantTheme = [...themeCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const distinctSources = new Set([
    ...(documents.length ? [issuer] : []),
    ...officialMentions.map(item => item.source),
    ...news.map(item => item.publisher)
  ]).size;

  const corroboration = corroborationLevel(documents.length, news.length, officialMentions.length);

  const keyFacts = [
    ...documents.slice(0, 3).flatMap(doc => doc.facts.map(fact => ({
      fact, context: doc.title, source: issuer, url: doc.url, date: doc.observedAt, dateBasis: "first indexed"
    }))),
    ...news.slice(0, 4).flatMap(item => item.facts.map(fact => ({
      fact, context: item.title, source: item.publisher, url: item.url, date: item.publishedAt, dateBasis: "publisher date"
    })))
  ].slice(0, 8);

  const drivers = [];
  if (events.length) {
    const topEvent = events[0];
    drivers.push({
      pillar: "catalyst",
      headline: topEvent.headline,
      detail: `${topEvent.type} across ${topEvent.sourceCount} source${topEvent.sourceCount === 1 ? "" : "s"}${topEvent.issuerEvidence ? " (with issuer evidence)" : ""}`,
      date: topEvent.lastEvidenceAt
    });
  }
  if (documents.length) {
    const topDoc = documents[0];
    drivers.push({
      pillar: "company document",
      headline: topDoc.title,
      detail: `${topDoc.kind}${topDoc.referenceYear ? ` (${topDoc.referenceYear})` : ""}`,
      date: topDoc.observedAt
    });
  }
  if (officialMentions.length) {
    const topOfficial = officialMentions[0];
    drivers.push({
      pillar: "market research",
      headline: topOfficial.title,
      detail: `${topOfficial.source} (${topOfficial.category})`,
      date: topOfficial.observedAt
    });
  }
  if (news.length) {
    const topNews = news[0];
    drivers.push({
      pillar: "news trend",
      headline: topNews.title,
      detail: `${topNews.publisher} · ${topNews.category}`,
      date: topNews.publishedAt
    });
  }
  if (marketQuotes) {
    drivers.push({
      pillar: "price action",
      headline: `${ticker} at KES ${marketQuotes.price} (${marketQuotes.changePct >= 0 ? "+" : ""}${marketQuotes.changePct}%)`,
      detail: marketQuotes.unusual ? "Flagged as statistically unusual move" : "Recorded session move",
      date: marketQuotes.asOf ?? edition.market?.report?.quoteDate ?? null
    });
  }

  const watchNext = [];
  for (const item of followUps.slice(0, 2)) {
    watchNext.push(item.nextCheck);
  }
  if (corroboration === "reporting-only") {
    watchNext.push("No matching primary filing indexed yet; check official NSE announcements or issuer IR page.");
  }
  if (!marketQuotes) {
    watchNext.push("Check the dated prices for two comparable sessions before interpreting a move.");
  }
  if (["unavailable", "retained", "stale"].includes(company?.status)) {
    watchNext.push(`Issuer IR source status is ${company.status}; verify directly on the exchange announcement board.`);
  }
  if (!watchNext.length) {
    watchNext.push("Monitor upcoming NSE announcements and quarterly results for confirmation.");
  }

  const parts = [];
  if (corroboration === "primary-and-reporting") {
    parts.push(`${issuer} (${ticker}) has ${documents.length + officialMentions.length} primary record${documents.length + officialMentions.length === 1 ? "" : "s"} and ${news.length} news report${news.length === 1 ? "" : "s"}.`);
  } else if (corroboration === "primary-only") {
    parts.push(`${issuer} (${ticker}) has ${documents.length + officialMentions.length} primary filing${documents.length + officialMentions.length === 1 ? "" : "s"} indexed without recent publisher headlines.`);
  } else if (corroboration === "reporting-only") {
    parts.push(`${issuer} (${ticker}) appears in ${news.length} indexed news report${news.length === 1 ? "" : "s"}. Check the underlying company filing for confirmation.`);
  } else {
    parts.push(`${issuer} (${ticker}) has limited recent disclosures or news in this edition.`);
  }
  if (events.length) {
    parts.push(`Lead catalyst: ${events[0].type} — "${events[0].headline}".`);
  } else if (documents.length) {
    parts.push(`Indexed filing: "${documents[0].title}".`);
  }
  if (marketQuotes) {
    parts.push(`Last recorded session: KES ${marketQuotes.price} (${marketQuotes.changePct >= 0 ? "+" : ""}${marketQuotes.changePct}%${marketQuotes.unusual ? ", unusual move" : ""}).`);
  }
  if (sector && macroContext.length) {
    parts.push(`${sector.name} backdrop: ${macroContext[0].source} notes "${macroContext[0].latestTitle}".`);
  }

  return {
    ticker,
    issuer,
    sector: sector ? { name: sector.name, macroNote: sector.macroNote } : null,
    corroboration,
    summary: parts.join(" "),
    momentum: {
      activeEvents: events.length,
      developingCatalysts: followUps.filter(item => item.status !== "awaiting update").length,
      distinctSources,
      primaryDocuments: documents.length + officialMentions.length,
      recentActivity: recentActivity.length,
      recentNews: news.length,
      dominantTheme
    },
    drivers,
    keyFacts,
    documents: documents.slice(0, 6),
    briefings: documents.filter(doc => doc.kind === "investor briefing" || doc.kind === "annual report").slice(0, 4),
    officialMentions: officialMentions.slice(0, 4),
    news: news.slice(0, 6),
    macroContext: macroContext.slice(0, 4),
    market: {
      status: edition.market?.status ?? "unavailable",
      quoteDate: edition.market?.report?.quoteDate ?? null,
      observation: marketQuotes
    },
    watchNext: [...new Set(watchNext)]
  };
}

export function analyzeMarket(edition, filterTickers = []) {
  const candidates = filterTickers.length
    ? filterTickers
    : [...new Set([
        ...(edition.desk?.followUps ?? []).map(item => item.ticker),
        ...(edition.news?.articles ?? []).flatMap(item => articleTickers(item)),
        ...(edition.activity ?? []).map(item => item.ticker),
        ...(edition.market?.report?.rows ?? []).filter(row => row.unusual).map(row => row.ticker)
      ])].filter(ticker => Object.hasOwn(roster.companies, ticker));

  const stockAnalyses = candidates
    .map(ticker => analyzeCompany(edition, ticker))
    .filter(Boolean)
    .sort((a, b) =>
      (b.momentum.activeEvents * 3 + b.momentum.primaryDocuments * 2 + b.momentum.recentNews + (b.market.observation?.unusual ? 4 : 0)) -
      (a.momentum.activeEvents * 3 + a.momentum.primaryDocuments * 2 + a.momentum.recentNews + (a.market.observation?.unusual ? 4 : 0)) ||
      a.ticker.localeCompare(b.ticker)
    );

  const newsBySector = new Map();
  for (const article of edition.news?.articles ?? []) {
    const sectors = new Set(articleTickers(article).map(sectorName));
    for (const name of sectors) newsBySector.set(name, (newsBySector.get(name) ?? 0) + 1);
  }
  const sectorPulse = sectorMap.map(sector => {
    const active = stockAnalyses.filter(item => item.sector?.name === sector.name);
    const newsCount = newsBySector.get(sector.name) ?? 0;
    return {
      sector: sector.name,
      activeStocks: active.map(item => item.ticker),
      eventCount: active.reduce((sum, item) => sum + item.momentum.activeEvents, 0),
      documentCount: active.reduce((sum, item) => sum + item.momentum.primaryDocuments, 0),
      newsCount,
      macroNote: sector.macroNote
    };
  }).filter(item => item.activeStocks.length || item.newsCount)
    .sort((a, b) => (b.eventCount * 2 + b.newsCount + b.documentCount) - (a.eventCount * 2 + a.newsCount + a.documentCount));

  const macroThemes = (edition.marketNotes ?? [])
    .filter(source => (source.documents ?? []).length > 0)
    .map(source => ({
      source: source.name,
      scope: source.scope,
      status: source.status,
      latestTitle: source.documents[0].title,
      url: source.documents[0].url,
      observedAt: source.documents[0].firstIndexedAt ?? null
    }));

  const narrativeParts = [
    `Tracking ${stockAnalyses.length} active NSE counter${stockAnalyses.length === 1 ? "" : "s"} across ${(edition.companies ?? []).filter(item => item.status === "indexed").length} indexed issuer pages and ${edition.news?.articles?.length ?? 0} publisher headlines.`
  ];
  if (sectorPulse.length) {
    narrativeParts.push(`Most research coverage: ${sectorPulse[0].sector} (${sectorPulse[0].activeStocks.join(", ") || "broad coverage"}).`);
  }
  if (macroThemes.length) {
    narrativeParts.push(`Macro & regulatory backdrop: ${macroThemes[0].source} — "${macroThemes[0].latestTitle}".`);
  }
  if (!edition.market?.report?.paired) {
    narrativeParts.push("The edition has no comparable public price pairs.");
  }

  return {
    narrative: narrativeParts.join(" "),
    quoteStatus: edition.market?.status ?? "unavailable",
    activeStocks: stockAnalyses.slice(0, 10).map(item => ({
      ticker: item.ticker,
      issuer: item.issuer,
      sector: item.sector?.name ?? null,
      corroboration: item.corroboration,
      summary: item.summary,
      momentum: item.momentum,
      market: item.market.observation
    })),
    sectorPulse,
    macroThemes
  };
}
