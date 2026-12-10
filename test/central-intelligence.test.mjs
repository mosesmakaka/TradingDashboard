/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/central-intelligence.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import test from "node:test";
import assert from "node:assert/strict";
import worker, { coverageSignals, validateBrief } from "../central-intelligence/worker.mjs";
import { parseFeed, publishers } from "../central-intelligence/sources.mjs";
import { researchStatus, searchResearch } from "../central-intelligence/research.mjs";

const checkedAt = "2026-11-25T14:00:00.000Z";
const publisher = publishers[0];
const xml = `<rss><channel><item>
<title>KCB weighs a stake sale &amp; a new offer</title>
<link>https://www.businessdailyafrica.com/kcb</link>
<pubDate>Wed, 25 Nov 2026 12:00:00 GMT</pubDate>
<media:content url="https://cdn.nation.africa/image.png"/>
</item><item><title>Unapproved story</title><link>https://example.org/other</link></item></channel></rss>`;
const articles = parseFeed(xml, publisher);
const company = { ticker: "KCB", issuer: "KCB Group", status: "stale",
  documents: [{ title: "KCB annual report", category: "Annual report", url: "https://www.kcbgroup.com/annual", firstIndexedAt: checkedAt }] };
const edition = { checkedAt, coverage: { indexed: 0, retained: 1 }, companies: [company],
  news: { articles, feeds: [{ publisher: publisher.name, status: "indexed", lastSuccessAt: checkedAt }] },
  market: { status: "provider-unconfigured", report: { paired: 0, quoteDate: null, rows: [] } },
  brief: { status: "evidence-only", generatedAt: checkedAt }, signals: coverageSignals({ articles }, {}) };
const env = { DB: { prepare: () => ({ bind: () => ({ first: async () => ({ value: JSON.stringify(edition) }) }) }) } };
const get = path => worker.fetch(new Request("https://research.example" + path), env);

test("publisher normalization attributes headlines, images, dates and ticker hints", () => {
  assert.equal(articles.length, 1);
  assert.equal(articles[0].publishedAt, "2026-11-25T12:00:00.000Z");
  assert.equal(articles[0].category, "deal");
  assert.deepEqual(articles[0].tickers, ["KCB"]);
  assert.equal(articles[0].imageURL, "https://cdn.nation.africa/image.png");
  assert.equal(edition.signals[0].evidence, "publisher headline");
});

test("research search exposes evidence dates, source freshness and bounded pages", () => {
  const result = searchResearch(edition, new URLSearchParams("ticker=KCB&limit=1"));
  assert.equal(result.matches, 2);
  assert.equal(result.items[0].dateBasis, "first indexed");
  assert.equal(result.items[0].sourceStatus, "stale");
  assert.equal(result.nextOffset, 1);
  assert.equal(searchResearch(edition, new URLSearchParams("from=2026-02-30")), null);
  assert.equal(searchResearch(edition, new URLSearchParams("limit=41")), null);
  assert.equal(researchStatus(edition, Date.parse(checkedAt)).status, "available");
  assert.equal(researchStatus(edition, Date.parse(checkedAt) + 48 * 3600_000).status, "retained");
});

test("model summaries must cite known evidence and cannot supply substitute URLs", () => {
  const evidence = [{ id: 1, url: "https://www.businessdailyafrica.com/kcb" }];
  assert.equal(validateBrief({ points: [{ text: "Related reporting", sourceIds: [2] }] }, evidence), null);
  const result = validateBrief({ points: [{ text: "Related reporting", sourceIds: [1], url: "https://example.org" }] }, evidence);
  assert.deepEqual(result[0].citations, evidence);
});

test("API exposes company dossiers, search and explicit unavailable quotes", async () => {
  const companyResponse = await get("/v1/companies/KCB");
  assert.equal(companyResponse.status, 200);
  const result = await companyResponse.json();
  assert.deepEqual(result.evidenceCounts, { disclosures: 1, news: 1, signals: 1 });
  assert.equal(result.market.observation, null);
  assert.equal((await get("/v1/screen?q=unusual%20moves")).status, 503);
  assert.equal((await get("/v1/search?type=deal")).status, 200);
  const deny = await worker.fetch(new Request("https://research.example/internal/index", { method: "POST" }), env);
  assert.equal(deny.status, 404);
});
