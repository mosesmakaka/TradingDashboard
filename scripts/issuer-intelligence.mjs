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
const maxBytes = 3 * 1024 * 1024;
const titlePattern = /soundness report|statistical bulletin|annual report|financial (?:report|statement|result)|integrated report|investor (?:presentation|booklet)|dividend|quarterly results|full.year results|half.year results|shareholder meeting|(?:^|\b)AGM\b/i;

export function curateLinks(anchors, page) {
  const entries = new Map();
  for (const { href, label } of anchors) {
    const title = label.replace(/\s+/g, " ").trim();
    if (title.length < 12 || title.length > 240 || !titlePattern.test(title)) continue;
    let url;
    try { url = new URL(href, page); } catch { continue; }
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        url.hostname.replace(/^www\./, "") !== new URL(page).hostname.replace(/^www\./, "")) continue;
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
  const report = market.radar(snapshots, {});
  return {
    quoteDate: report.quoteDate,
    previousDate: report.previousDate,
    observedSymbols: report.observedSymbols,
    comparableSymbols: report.paired,
    rising: report.rows.filter(row => row.changePct > 0).length,
    falling: report.rows.filter(row => row.changePct < 0).length,
    unchanged: report.rows.filter(row => row.changePct === 0).length,
    unusual: report.rows.filter(row => row.unusual).length
  };
}

async function scan(page, fetcher) {
  const response = await fetcher(page, {
    redirect: "manual", signal: AbortSignal.timeout(12000),
    headers: { accept: "text/html", "user-agent": "ZiidiAssist/1.0 (issuer disclosure index)" }
  });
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
  }).transform(new Response(bounded, { headers: { "content-type": response.headers.get("content-type") } }));
  const reader = parsed.body.getReader();
  while (!(await reader.read()).done) { /* parsing is streamed */ }
  const documents = curateLinks(anchors, page);
  if (!documents.length) throw new Error("No matching disclosures");
  return documents;
}

export async function readIntelligence(db) {
  const row = await db.prepare("SELECT value FROM app_meta WHERE key = ?").bind(key).first();
  return row ? JSON.parse(row.value) : null;
}

export async function collectIntelligence(db, loadSnapshots, fetcher = fetch, now = new Date()) {
  const previous = await readIntelligence(db);
  const checkedAt = now.toISOString();
  const [marketSource, ...companies] = await Promise.all([regulator, ...sources].map(async ([ticker, issuer, sourceURL]) => {
    const old = ticker === regulator[0] ? previous?.marketSource : previous?.companies.find(company => company.ticker === ticker);
    try {
      const indexed = await scan(sourceURL, fetcher);
      const prior = new Map((old?.documents ?? []).map(item => [item.url, item]));
      const documents = indexed.map(item => ({ ...item, firstIndexedAt: prior.get(item.url)?.firstIndexedAt ?? checkedAt }));
      const newDisclosures = old?.lastSuccessAt ? documents.filter(item => !prior.has(item.url)).length : null;
      return { ticker, issuer, sourceURL, checkedAt, lastSuccessAt: checkedAt, status: "indexed", newDisclosures, documents };
    } catch {
      return { ticker, issuer, sourceURL, checkedAt, lastSuccessAt: old?.lastSuccessAt ?? null,
        status: old?.documents.length ? "stale" : "unavailable", documents: old?.documents ?? [] };
    }
  }));
  let breadth = previous?.breadth ? { ...previous.breadth, status: "stale" } : null;
  try {
    const next = studyMarket(await loadSnapshots());
    if (next.quoteDate) breadth = { ...next, status: "saved" };
  } catch { /* retain the last dated observation */ }
  const snapshot = { version: 1, checkedAt, companies, marketSource, breadth };
  await db.prepare(`INSERT INTO app_meta (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value
    WHERE json_extract(app_meta.value,'$.checkedAt') <= json_extract(excluded.value,'$.checkedAt')`)
    .bind(key, JSON.stringify(snapshot)).run();
  return snapshot;
}
