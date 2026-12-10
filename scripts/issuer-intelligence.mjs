/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/issuer-intelligence.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import market from "../public/js/market-history.js";

const sources = [
  ["SCOM", "Safaricom", "https://www.safaricom.co.ke/investor-relations-landing/reports/financial-report/financial-results"],
  ["KCB", "KCB Group", "https://www.kcbgroup.com/investor-presentations"],
  ["EQTY", "Equity Group", "https://equitygroupholdings.com/investor-relation/?cat=financial-press-release"],
  ["ABSA", "Absa Bank Kenya", "https://www.absabank.co.ke/investor-relations/"],
  ["KPLC", "Kenya Power", "https://kplc.co.ke/investor-relations"],
  ["KEGN", "KenGen", "https://www.kengen.co.ke/investor-relations/financial-information/"]
];
const regulator = ["CMA", "Capital Markets Authority", "https://www.cma.or.ke/cma-soundness-report/"];
const key = "issuer_intelligence_v1";
const activityWindow = 14 * 24 * 60 * 60 * 1000;
const maxBytes = 3 * 1024 * 1024;
const titlePattern = /monetary policy (?:statement|committee)|consumer price (?:index|indices)|inflation rates|profit warning|merger|takeover|acquisition|trading suspension|listing notice|soundness report|statistical bulletin|annual report|financial (?:report|statement|result)|integrated report|investor (?:presentation|booklet)|dividend|quarterly results|full.year results|half.year results|shareholder meeting|(?:^|\b)AGM\b/i;

function allowedURL(url, page) {
  return url.protocol === "https:" && !url.username && !url.password && !url.port &&
    url.hostname.replace(/^www\./, "") === new URL(page).hostname.replace(/^www\./, "");
}

export function curateLinks(anchors, page) {
  const entries = new Map();
  for (const { href, label } of anchors) {
    if (typeof href !== "string" || !href || href.length > 2048) continue;
    const title = label.replace(/\s+/g, " ").trim();
    if (title.length < 12 || title.length > 240 || !titlePattern.test(title)) continue;
    let url;
    try { url = new URL(href, page); } catch { continue; }
    if (!allowedURL(url, page)) continue;
    // Signed provider downloads can depend on exact query encoding.
    if (![...url.searchParams.keys()].some(name => /(?:signature|token|sig|expires)/i.test(name))) {
      for (const name of [...url.searchParams.keys()]) {
        if (/^utm_/i.test(name) || name === "fbclid" || name === "gclid") url.searchParams.delete(name);
      }
    }
    url.hash = "";
    if (url.href === page || entries.has(url.href)) continue;
    const years = title.match(/\b20\d\d\b/g) || [];
    const referenceYear = years.length ? Math.max(...years.map(Number)) : null;
    const category = /soundness report|statistical bulletin/i.test(title) ? "Regulatory market research"
      : /dividend|shareholder meeting|\bAGM\b/i.test(title) ? "Shareholder notice"
      : /annual report|integrated report/i.test(title) ? "Annual report" : "Results or investor material";
    entries.set(url.href, { url: url.href, title, category, referenceYear });
  }
  return [...entries.values()].sort((a, b) => (b.referenceYear ?? 0) - (a.referenceYear ?? 0)).slice(0, 12);
}

export function studyMarket(snapshots) {
  const report = market.radar(snapshots.filter(snapshot => snapshot?.source &&
    snapshot.source !== "Synthetic demonstration quotes" && snapshot.source !== "Personal ledger"), {});
  const rows = report.rows.filter(row => row.source);
  return {
    quoteDate: report.quoteDate,
    previousDate: report.previousDate,
    observedSymbols: report.observedSymbols,
    comparableSymbols: rows.length,
    rising: rows.filter(row => row.changePct > 0).length,
    falling: rows.filter(row => row.changePct < 0).length,
    unchanged: rows.filter(row => row.changePct === 0).length,
    unusual: rows.filter(row => row.unusual).length,
    scoredSymbols: rows.filter(row => row.anomalyScore !== null).length,
    quoteSources: [...new Set(rows.map(row => row.source))].sort()
  };
}

export async function scan(page, fetcher) {
  const options = {
    redirect: "manual", signal: AbortSignal.timeout(12000),
    headers: { accept: "text/html", "user-agent": "ZiidiAssist/1.0 (issuer disclosure index)" }
  };
  let location = new URL(page);
  let response = await fetcher(location.href, options);
  for (let skip = 0; skip < 2 && [301, 302, 303, 307, 308].includes(response.status); skip++) {
    const destination = response.headers.get("location");
    await response.body?.cancel();
    if (!destination) throw new Error("Issuer redirect missing location");
    location = new URL(destination, location);
    if (!allowedURL(location, page)) throw new Error("Issuer redirect left the approved host");
    response = await fetcher(location.href, options);
  }
  if (!response.ok || !response.headers.get("content-type")?.includes("text/html") || !response.body) {
    await response.body?.cancel();
    throw new Error("Issuer page unavailable");
  }
  let bytes = 0;
  const bounded = response.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > maxBytes) throw new Error("Issuer page exceeds size limit");
      controller.enqueue(chunk);
    }
  }));
  const anchors = [];
  let current;
  let imageURL;
  const parsed = new HTMLRewriter().on("a[href]", {
    element(element) {
      current = { href: element.getAttribute("href"), label: "", title: element.getAttribute("title") || "" };
      const anchor = current;
      element.onEndTag(() => {
        if (anchors.length < 4000) anchors.push({ href: anchor.href, label: anchor.label.trim().length >= 12 ? anchor.label : anchor.title });
        current = undefined;
      });
    },
    text(chunk) {
      if (current && current.label.length <= 240) current.label += chunk.text;
    }
  }).on('meta[property="og:image"]', {
    element(element) {
      if (imageURL) return;
      const value = element.getAttribute("content");
      if (!value || value.length > 2048) return;
      try {
        const url = new URL(value, location);
        if (allowedURL(url, page) && /\.(?:png|jpe?g|webp)$/i.test(url.pathname)) imageURL = url.href;
      } catch { /* invalid issuer artwork URL */ }
    }
  }).transform(new Response(bounded, { headers: { "content-type": response.headers.get("content-type") } }));
  const reader = parsed.body.getReader();
  while (!(await reader.read()).done) { /* parsing is streamed */ }
  const documents = curateLinks(anchors, location.href);
  if (!documents.length) throw new Error("No matching disclosures");
  return { documents, imageURL };
}

export async function readIntelligence(db) {
  const row = await db.prepare("SELECT value FROM app_meta WHERE key = ?").bind(key).first();
  return row ? JSON.parse(row.value) : null;
}

// A successful baseline does not turn an archive into a day of breaking news.
export function reconcileDisclosures(indexed, old, ticker, checkedAt) {
  const prior = new Map((old?.documents ?? []).map(item => [item.url, item]));
  const documents = indexed.map(item => ({ ...item, firstIndexedAt: prior.get(item.url)?.firstIndexedAt ?? checkedAt }));
  const activity = [];
  if (old?.lastSuccessAt) {
    for (const item of documents) {
      const previous = prior.get(item.url);
      const change = !previous ? "added" : previous.title !== item.title ? "retitled" : null;
      if (change) activity.push({ ...item, ticker, change, observedAt: checkedAt });
    }
  }
  return { documents, activity };
}

export function summarizeCoverage(sources) {
  return {
    monitored: sources.length,
    indexed: sources.filter(source => source.status === "indexed").length,
    retained: sources.filter(source => source.status === "stale").length,
    unavailable: sources.filter(source => source.status === "unavailable").length
  };
}

export async function collectIntelligence(db, loadSnapshots, fetcher = fetch, now = new Date()) {
  const previous = await readIntelligence(db);
  const checkedAt = now.toISOString();
  const [marketSource, ...companies] = await Promise.all([regulator, ...sources].map(async ([ticker, issuer, sourceURL]) => {
    const old = ticker === regulator[0] ? previous?.marketSource : previous?.companies.find(company => company.ticker === ticker);
    try {
      const indexed = await scan(sourceURL, fetcher);
      const { documents, activity } = reconcileDisclosures(indexed.documents, old, ticker, checkedAt);
      const newDisclosures = old?.lastSuccessAt ? activity.filter(item => item.change === "added").length : null;
      return { ticker, issuer, sourceURL, checkedAt, lastSuccessAt: checkedAt, status: "indexed", imageURL: indexed.imageURL, newDisclosures, documents, activity };
    } catch {
      return { ticker, issuer, sourceURL, checkedAt, lastSuccessAt: old?.lastSuccessAt ?? null,
        status: old?.documents.length ? "stale" : "unavailable", imageURL: old?.imageURL, documents: old?.documents ?? [] };
    }
  }));
  let breadth = previous?.breadth ? { ...previous.breadth, status: "stale" } : null;
  try {
    const next = studyMarket(await loadSnapshots());
    if (next.quoteDate && (!breadth || next.quoteDate > breadth.quoteDate ||
        (next.quoteDate === breadth.quoteDate && next.comparableSymbols >= breadth.comparableSymbols))) {
      breadth = { ...next, status: next.comparableSymbols ? "saved" : "incomplete" };
    }
  } catch { /* retain the last dated observation */ }
  const allSources = [marketSource, ...companies];
  const activity = allSources.flatMap(source => source.activity ?? []).concat(previous?.activity ?? []);
  const retainedActivity = [...new Map(activity
    .filter(event => now.getTime() - Date.parse(event.observedAt) <= activityWindow)
    .map(event => [JSON.stringify([event.ticker, event.url, event.change, event.observedAt]), event])).values()]
    .sort((a, b) => b.observedAt.localeCompare(a.observedAt) || a.ticker.localeCompare(b.ticker)).slice(0, 36);
  const publicSource = ({ activity: _, ...source }) => source;
  const snapshot = {
    version: 1, checkedAt, companies: companies.map(publicSource), marketSource: publicSource(marketSource), breadth,
    activity: retainedActivity, coverage: summarizeCoverage(allSources)
  };
  await db.prepare(`INSERT INTO app_meta (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value
    WHERE json_extract(app_meta.value,'$.checkedAt') <= json_extract(excluded.value,'$.checkedAt')`)
    .bind(key, JSON.stringify(snapshot)).run();
  return snapshot;
}
