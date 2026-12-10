/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/central-apis.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import test from "node:test";
import worker from "../central-intelligence/worker.mjs";
import { marketSources } from "../central-intelligence/feed.mjs";
import { publishers } from "../central-intelligence/sources.mjs";

const edition = {
  checkedAt: "2026-11-26T10:00:00Z",
  coverage: { total: 7, indexed: 5, retained: 0, unavailable: 2 },
  companies: [
    { ticker: "KCB", issuer: "KCB Group", status: "indexed", lastSuccessAt: "2026-11-26T10:00:00Z",
      documents: [{ title: "KCB Group FY 2025 results", url: "https://issuer.example/kcb/fy25", category: "Results or investor material", firstIndexedAt: "2026-11-26T09:00:00Z" }] },
    { ticker: "EQTY", issuer: "Equity Group", status: "retained", lastSuccessAt: "2026-11-25T10:00:00Z",
      documents: [{ title: "Equity Group Q3 update", url: "https://issuer.example/eqty/q3", category: "Results or investor material", firstIndexedAt: "2026-11-25T09:00:00Z" }] }
  ],
  marketNotes: [
    { id: "cbk", name: "Central Bank of Kenya", scope: "Monetary policy", url: "https://www.centralbank.go.ke/monetary-policy/",
      status: "indexed", lastSuccessAt: "2026-11-26T10:00:00Z",
      documents: [{ title: "Monetary Policy Committee Statement", url: "https://www.centralbank.go.ke/mpc-nov", firstIndexedAt: "2026-11-26T08:00:00Z" }] },
    { id: "cma-bulletins", name: "Capital Markets Authority Bulletins", scope: "Capital markets statistics and bulletins", url: "https://www.cma.or.ke/cma-statistical-bulletin/",
      status: "unavailable", lastSuccessAt: null, documents: [] }
  ],
  market: { status: "provider-unconfigured", report: { quoteDate: null, paired: 0, rows: [] } },
  brief: { status: "evidence-only", generatedAt: "2026-11-26T10:00:00Z", points: [] },
  signals: [],
  news: {
    feeds: [{ publisher: "Business Daily", status: "indexed", lastSuccessAt: "2026-11-26T10:00:00Z" }],
    articles: [
      { title: "Central Bank holds policy rate steady", publisher: "Business Daily", url: "https://www.businessdailyafrica.com/cbk-rate",
        publishedAt: "2026-11-26T07:00:00Z", tickers: [], category: "macro", excerpt: "MPC kept the rate unchanged." },
      { title: "CMA issues new market circular", publisher: "Business Daily", url: "https://www.businessdailyafrica.com/cma-circular",
        publishedAt: "2026-11-26T06:00:00Z", tickers: [], category: "regulatory", excerpt: null },
      { title: "KCB Group expands regional lending", publisher: "Business Daily", url: "https://www.businessdailyafrica.com/kcb-lending",
        publishedAt: "2026-11-26T05:00:00Z", tickers: ["KCB"], category: "market news", excerpt: null }
    ]
  }
};

const env = {
  DB: { prepare: () => ({ bind: () => ({ first: async () => ({ value: JSON.stringify(edition) }) }) }) }
};

test("expanded source registries include additional Kenyan publishers and official sources", () => {
  assert.ok(publishers.length >= 5);
  assert.ok(marketSources.length >= 7);
});

test("macro, compare, topics, status and search APIs serve attributed public intelligence", async () => {
  const get = path => worker.fetch(new Request("https://central.example" + path), env);

  const macroRes = await get("/v1/macro");
  assert.equal(macroRes.status, 200);
  const macro = await macroRes.json();
  assert.equal(macro.summary.officialSourcesIndexed, 1);
  assert.equal(macro.summary.officialDocuments, 1);
  assert.equal(macro.summary.macroArticles, 1);
  assert.equal(macro.summary.regulatoryArticles, 1);

  const compareRes = await get("/v1/compare?tickers=KCB,EQTY");
  assert.equal(compareRes.status, 200);
  const compare = await compareRes.json();
  assert.deepEqual(compare.tickers, ["KCB", "EQTY"]);
  assert.equal(compare.companies[0].evidenceCounts.disclosures, 1);
  assert.equal(compare.companies[0].logoURL, "https://central.example/v1/logos/KCB.png");
  assert.equal((await get("/v1/compare?tickers=KCB")).status, 400);
  assert.equal((await get("/v1/compare?tickers=KCB,INVALID")).status, 400);

  const topicsRes = await get("/v1/topics");
  assert.equal(topicsRes.status, 200);
  const topics = await topicsRes.json();
  assert.ok(topics.topics.some(item => item.topic === "macro" && item.count === 2));
  assert.ok(topics.topics.some(item => item.topic === "regulatory" && item.count === 1));

  const status = await (await get("/v1/status")).json();
  assert.equal(status.marketSourceCoverage.total, 2);
  assert.equal(status.marketSourceCoverage.indexed, 1);

  const search = await (await get("/v1/search?type=macro")).json();
  assert.equal(search.matches, 2);

  const stockAnalysisRes = await get("/v1/analysis/KCB");
  assert.equal(stockAnalysisRes.status, 200);
  const stockAnalysis = await stockAnalysisRes.json();
  assert.equal(stockAnalysis.sector.name, "Banking");
  assert.equal(stockAnalysis.corroboration, "primary-and-reporting");
  assert.ok(stockAnalysis.drivers.some(item => item.pillar === "company document"));
  assert.ok(stockAnalysis.drivers.some(item => item.pillar === "news trend"));
  assert.equal(stockAnalysis.macroContext[0].source, "Central Bank of Kenya");
  assert.match(stockAnalysis.summary, /KCB Group \(KCB\) has \d+ primary records? and \d+ news reports?/);
  assert.equal((await get("/v1/analysis/UNKNOWN")).status, 404);

  const marketAnalysisRes = await get("/v1/analysis");
  assert.equal(marketAnalysisRes.status, 200);
  const marketAnalysis = await marketAnalysisRes.json();
  assert.ok(marketAnalysis.activeStocks.some(item => item.ticker === "KCB"));
  assert.ok(marketAnalysis.sectorPulse.some(item => item.sector === "Banking"));
  assert.ok(marketAnalysis.macroThemes.length >= 1);
  assert.equal((await get("/v1/analysis?tickers=INVALID")).status, 400);

  const companyDossier = await (await get("/v1/companies/KCB")).json();
  assert.equal(companyDossier.analysis.corroboration, "primary-and-reporting");
});
