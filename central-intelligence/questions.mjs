/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : central-intelligence/questions.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import { answerIndicators } from "./indicators.mjs";
import { analyzeCompany, analyzeMarket, sectorMap } from "./analysis.mjs";
import { articleTickers, identifyIssuers } from "./sources.mjs";
import roster from "./logos/roster.json" with { type: "json" };

const stop = new Set("about also any are can did does find from have how latest market news nse please recent say show tell than that the their this today was were what when where which who will with would compare between".split(" "));
const topics = [
  { match: /\b(?:dividends?|distribution|ex.dividend|book closure|payouts?|dps)\b/i,
    terms: /dividend|distribution|book closure|payout/i,
    next: "Check the official notice for the amount, eligibility date and payment date." },
  { match: /\b(?:earnings|results|profit|eps|revenue|financial statements?|half.year|full.year|profit warning)\b/i,
    terms: /earnings|results|profit|eps|revenue|annual report|financial statements?|half.year|full.year|profit warning/i,
    next: "Compare the issuer’s signed results with the prior comparable period." },
  { match: /\b(?:deals?|merger|acqui\w+|takeover|buyout|stake)\b/i,
    terms: /deal|merger|acqui|takeover|buyout|stake/i,
    next: "Check whether the issuer or regulator confirmed the terms and approvals." },
  { match: /\b(?:cma|suspension|listing notice|circular|gazette|regulatory)\b/i,
    terms: /cma|suspension|listing notice|circular|gazette|regulatory|soundness/i,
    next: "Verify the effective date and scope in the official regulatory notice." },
  { match: /\b(?:inflation|cbk|interest rates?|monetary policy|mpc|cpi|treasury bills?|t-?bills?|bonds?|yields?|fiscal|budget)\b/i,
    terms: /inflation|cbk|central bank|interest rate|monetary policy|cpi|consumer price|treasury|bond|yield|fiscal|budget/i,
    next: "Check the official release and the period it describes." },
  { match: /\b(?:quote|share price|stock price|market price|closing price|price target|how much.*trad)\b/i, quote: true }
];

const sectorTerms = {
  Banking: /\b(?:banks?|banking|lenders?)\b/i,
  "Energy & Petroleum": /\b(?:energy|power|utilities|petroleum|electricity)\b/i,
  Insurance: /\b(?:insurance|insurers?)\b/i,
  Telecom: /\b(?:telcos?|telecoms?|telecommunications?)\b/i,
  Agriculture: /\b(?:agriculture|agricultural|tea|coffee|agribusiness)\b/i,
  "Manufacturing & Allied": /\b(?:manufacturing|industrial|brewers?)\b/i,
  "Construction & Allied": /\b(?:construction|cement)\b/i,
  "Commercial & Services": /\bcommercial (?:and|&) services\b/i,
  "Investment Services": /\binvestment services\b/i,
  "Automobiles & Accessories": /\bautomobiles?\b/i
};
const sectorGroups = sectorMap.filter(sector => sectorTerms[sector.name])
  .map(sector => ({ match: sectorTerms[sector.name], tickers: sector.tickers }));

const synonyms = {
  eps: ["earnings", "profit"],
  dps: ["dividend"],
  fx: ["exchange", "shilling"],
  cbk: ["central", "bank"],
  mpc: ["monetary", "policy"],
  tbill: ["treasury"],
  tbills: ["treasury"],
  agm: ["shareholder", "meeting"]
};

const canonical = value => roster.aliases[value] ?? value;
const validSymbol = value => typeof value === "string" && Object.hasOwn(roster.companies, canonical(value));
const validLink = value => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
};
const personalQuestion = /\b(?:my|our)\s+(?:(?:net|realized|unrealized|investment|portfolio|trading)\s+)?(?:portfolio|holdings|cash|returns?|trades?|cost basis|account|positions?|fees|balance|gains?|loss(?:es)?|allocation|concentration|broker|watchlist)\b/i;

function allEvidence(edition, history) {
  const rows = [];
  for (const company of edition.companies ?? []) {
    for (const item of company.documents ?? []) {
      rows.push({ title: item.title, source: company.issuer, url: item.url, tickers: [company.ticker],
        date: item.firstIndexedAt, referenceYear: item.referenceYear, dateBasis: "first indexed", type: "issuer filing", status: company.status });
    }
  }
  for (const item of edition.activity ?? []) {
    if (item.change === "added") {
      rows.push({ title: item.title, source: roster.companies[item.ticker] ?? item.ticker, url: item.url, tickers: [item.ticker],
        date: item.observedAt, dateBasis: "first indexed", type: "issuer filing", status: "indexed" });
    }
  }
  for (const source of [...(edition.marketNotes ?? []), ...(edition.marketSource ? [edition.marketSource] : [])]) {
    for (const item of source.documents ?? []) {
      rows.push({ title: item.title, source: source.name ?? source.issuer, url: item.url,
        tickers: identifyIssuers(item.title), date: item.firstIndexedAt, referenceYear: item.referenceYear,
        dateBasis: "first indexed", type: "official release", status: source.status });
    }
  }
  for (const item of edition.desk?.followUps ?? []) {
    for (const evidence of item.evidence ?? []) {
      rows.push({ ...evidence, tickers: [item.ticker], type: evidence.dateBasis === "first indexed" ? "issuer filing" : "reporting",
        status: evidence.sourceStatus, nextCheck: item.nextCheck });
    }
  }
  const publishers = new Map((edition.news?.feeds ?? []).map(feed => [feed.publisher, feed.status]));
  for (const item of edition.news?.articles ?? []) {
    rows.push({ title: item.title, source: item.publisher, url: item.url, tickers: articleTickers(item),
      date: item.publishedAt, dateBasis: "publication", type: "reporting", status: publishers.get(item.publisher), excerpt: item.excerpt });
  }
  for (const day of history) {
    for (const item of day.catalysts ?? []) {
      rows.push({ title: item.headline, source: "Archived market edition", url: item.sourceURL, tickers: [item.ticker],
        date: day.asOf, dateBasis: "archived edition", type: "archive" });
    }
  }
  return rows.filter(row => typeof row.title === "string" && typeof row.source === "string" && validLink(row.url));
}

function citation(row) {
  return { title: row.title, source: row.source, url: row.url, observedAt: row.date ?? null,
    dateBasis: row.dateBasis, evidenceType: row.type, sourceStatus: row.status ?? null, excerpt: row.excerpt ?? null };
}

export function answerQuestion(edition, question, suppliedTicker, history = []) {
  if (typeof question !== "string" || !question.trim() || question.length > 1200 ||
      (suppliedTicker != null && !validSymbol(suppliedTicker))) return null;
  const base = { status: "insufficient-evidence", asOf: edition.checkedAt, citations: [] };
  if (personalQuestion.test(question)) return {
    ...base, status: "sourced",
    text: "Account records aren’t part of public market research. Open Portfolio or Records to review private valuations, returns and trades."
  };

  const inferred = [...identifyIssuers(question), ...(question.match(/\b[A-Z][A-Z0-9]{1,8}\b/g) ?? []).filter(validSymbol)];
  const explicitSymbols = [...new Set([...(suppliedTicker ? [suppliedTicker] : []), ...inferred].map(canonical))].slice(0, 4);
  const sector = explicitSymbols.length ? null : sectorGroups.find(item => item.match.test(question));
  const symbols = explicitSymbols.length ? explicitSymbols : (sector?.tickers ?? []);
  if (!symbols.length) {
    const indicators = answerIndicators(edition.indicators, question, edition.checkedAt);
    if (indicators) return indicators;
  }
  const matchedTopics = topics.filter(item => item.match.test(question));
  const topic = matchedTopics[0];
  const years = [...new Set(question.match(/\b20\d\d\b/g) ?? [])];
  if (/\b(?:price target|price prediction|predict the price)\b/i.test(question)) {
    return { ...base, text: "There is no validated price forecast in this edition. Check the issuer disclosures and dated market observations for evidence." };
  }
  if (topic?.quote) {
    const report = edition.market?.report;
    const dates = question.match(/\b20\d\d-\d{2}-\d{2}\b/g) ?? [];
    const quotes = (report?.rows ?? []).filter(row => {
      const session = row.asOf ?? report.quoteDate ?? "";
      return symbols.includes(row.ticker) && Number.isFinite(row.price) &&
        (!years.length || years.includes(session.slice(0, 4))) &&
        (!dates.length || dates.includes(session.slice(0, 10)));
    });
    if (!quotes.length) return { ...base, text: "There is no comparable public quote for that request in this edition. A published headline cannot establish the current price." };
    return { ...base, status: "sourced",
      text: quotes.map(row => row.ticker + " · KES " + row.price + " · Saved session " + (row.asOf ?? report.quoteDate) +
        (row.source ? " · " + row.source : "")).join("\n") };
  }
  const rawWords = [...new Set(question.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])]
    .filter(word => !stop.has(word) && !/^20\d\d$/.test(word) && !symbols.some(symbol => symbol.toLowerCase() === word));
  const words = [...new Set(rawWords.flatMap(word => [word, ...(synonyms[word] ?? [])]))];
  const recencyAsk = /\b(?:latest|recent|changed?|updates?|developments?|summary|happened)\b/i.test(question);
  const analysisAsk = /\b(?:analy[sz]e|analysis|thesis|happening|why.*mov|overview|briefing?|situation|outlook|drivers?)\b/i.test(question);
  const requestedDates = question.match(/\b20\d\d-\d{2}-\d{2}\b/g) ?? [];
  if (analysisAsk && !years.length && !requestedDates.length && !matchedTopics.length) {
    if (explicitSymbols.length === 1) {
      const thesis = analyzeCompany(edition, explicitSymbols[0]);
      if (thesis && (thesis.documents.length || thesis.news.length || thesis.officialMentions.length)) {
        const cites = [
          ...thesis.documents.slice(0, 2).map(doc => ({ title: doc.title, source: thesis.issuer, url: doc.url, date: doc.observedAt, dateBasis: "first indexed", type: "issuer filing" })),
          ...thesis.officialMentions.slice(0, 1).map(doc => ({ title: doc.title, source: doc.source, url: doc.url, date: doc.observedAt, dateBasis: "first indexed", type: "official release" })),
          ...thesis.news.slice(0, 2).map(item => ({ title: item.title, source: item.publisher, url: item.url, date: item.publishedAt, dateBasis: "publisher date", type: "reporting", excerpt: item.excerpt }))
        ].filter(row => validLink(row.url));
        if (cites.length) {
          return {
            ...base, status: "sourced",
            text: [thesis.summary, thesis.watchNext[0]].filter(Boolean).join(" "),
            citations: cites.map(citation)
          };
        }
      }
    } else if (!explicitSymbols.length) {
      const marketBrief = analyzeMarket(edition, sector?.tickers ?? []);
      const cites = [
        ...marketBrief.macroThemes.slice(0, 2).map(item => ({ title: item.latestTitle, source: item.source, url: item.url, date: item.observedAt, dateBasis: "first indexed", type: "official release" })),
        ...allEvidence(edition, history).slice(0, 3)
      ].filter(row => validLink(row.url));
      if (cites.length) {
        return {
          ...base, status: "sourced",
          text: marketBrief.narrative,
          citations: cites.slice(0, 4).map(citation)
        };
      }
    }
  }
  const matches = allEvidence(edition, history).flatMap(row => {
    const scoped = row.tickers.some(ticker => symbols.includes(ticker));
    if (symbols.length && !scoped) return [];
    const title = row.title.toLowerCase();
    const primary = ["issuer filing", "official release"].includes(row.type);
    const yearText = [row.title, row.referenceYear, ["publication", "archived edition"].includes(row.dateBasis) ? row.date?.slice(0, 4) : null].join(" ");
    if (years.length && !years.some(year => yearText.includes(year))) return [];
    if (requestedDates.length && !requestedDates.includes(row.date?.slice(0, 10))) return [];
    const terms = words.filter(word => title.includes(word.replace(/s$/, ""))).length;
    const context = words.filter(word => row.excerpt?.toLowerCase().includes(word.replace(/s$/, ""))).length;
    const topicMatch = matchedTopics.some(item => item.terms?.test(title + " " + (row.excerpt ?? "")));
    if ((matchedTopics.length && !topicMatch) || (!scoped && !terms && !context && !topicMatch && !recencyAsk)) return [];
    return [{ row, score: terms * 4 + context + Number(topicMatch) * 5 + Number(primary) * 3 -
      Number(["stale", "retained"].includes(row.status)) }];
  }).sort((a, b) => b.score - a.score || (b.row.date ?? "").localeCompare(a.row.date ?? ""));
  const urls = new Set();
  const unique = matches.filter(item => !urls.has(item.row.url) && urls.add(item.row.url));
  const selected = [];
  for (const symbol of symbols) {
    const match = unique.find(item => item.row.tickers.includes(symbol));
    if (match && !selected.includes(match)) selected.push(match);
  }
  const maxCitations = explicitSymbols.length > 1 || sector ? 6 : 4;
  for (const item of unique) {
    if (selected.length >= maxCitations) break;
    if (!selected.includes(item)) selected.push(item);
  }
  if (!selected.length) return { ...base,
    text: "The indexed sources don’t contain enough evidence for this question and scope." };

  const rows = selected.map(item => item.row);
  const primaryCount = rows.filter(row => ["issuer filing", "official release"].includes(row.type)).length;
  const next = topic?.next ?? rows.find(row => row.nextCheck)?.nextCheck;
  const missing = explicitSymbols.filter(symbol => !rows.some(row => row.tickers.includes(symbol)));
  const lead = rows[0];
  const leadNote = lead ? `Top evidence: "${lead.title}" (${lead.source}${lead.date ? ", " + lead.date.slice(0, 10) : ""}).` : null;
  const comparison = explicitSymbols.length > 1
    ? explicitSymbols.filter(symbol => rows.some(row => row.tickers.includes(symbol))).map(symbol => {
        const hit = rows.find(row => row.tickers.includes(symbol));
        return `${symbol}: ${hit.title} (${hit.source}${hit.date ? ", " + hit.date.slice(0, 10) : ""})`;
      }).join(" | ") + "."
    : null;
  return {
    ...base, status: "sourced",
    text: [
      primaryCount ? `Found ${primaryCount} matching official or issuer source${primaryCount === 1 ? "" : "s"}.`
        : "Related reporting or archived evidence is available. No matching primary release was found.",
      comparison ?? leadNote,
      missing.length ? "No matching evidence for " + missing.join(", ") + "." : null,
      next
    ].filter(Boolean).join(" "),
    citations: rows.map(citation)
  };
}
