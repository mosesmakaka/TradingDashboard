/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/central-lab.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import test from "node:test";
import { marketLab } from "../central-intelligence/lab.mjs";
import worker from "../central-intelligence/worker.mjs";
import roster from "../central-intelligence/logos/roster.json" with { type: "json" };
import { sectorMap, sectorName } from "../central-intelligence/analysis.mjs";
import { identifyIssuers } from "../central-intelligence/sources.mjs";

const checkedAt = "2026-11-26T21:30:00.000Z"; // Nov 27 in Nairobi
const publishedAt = "2026-11-26T21:15:00.000Z";
const firstIndexedAt = "2026-11-25T10:00:00.000Z";
const url = suffix => "https://example.org/" + suffix;
const filing = { title: "KCB FY 2024 financial results", url: url("filing"), firstIndexedAt };
const article = { title: "KCB Group and Equity Bank announce dividend", url: url("story"), publisher: "Paper", publishedAt };
const edition = {
  checkedAt, companies: [{ ticker: "KCB", issuer: "KCB Group", status: "stale", documents: [filing] }],
  marketNotes: [{ name: "NSE", status: "indexed", documents: [
    { ...filing, url: url("filing#p2") },
    { title: "Official monetary policy statement", firstIndexedAt, url: url("policy") },
    { ...filing, url: "http://example.org/insecure" }
  ] }],
  marketSource: { issuer: "CMA", status: "unavailable", documents: [] },
  news: { feeds: [{ publisher: "Paper", status: "retained" }], articles: [
    article, { ...article, url: url("future"), publishedAt: "2026-11-26T22:00:00Z" },
    { ...article, url: url("prior-week"), publishedAt: "2026-11-20T20:59:59Z" },
    { ...article, url: url("undated"), publishedAt: null },
    { ...article, url: url("start"), publishedAt: "2026-11-20T21:00:00Z" }
  ] }, market: { status: "provider-unconfigured" }
};

test("observatory counts retained evidence once per URL over seven Nairobi days, preserving source and date basis", () => {
  const { research, prices } = marketLab(edition);
  assert.deepEqual(research.days.map(day => day.date), Array.from({ length: 7 }, (_, i) => "2026-11-" + (21 + i)));
  assert.equal(research.days.at(-1).reporting, 1);
  assert.equal(research.days[0].reporting, 1);
  assert.deepEqual(research.days[4], { date: "2026-11-25", issuer: 1, official: 1, reporting: 0 });
  assert.equal(research.highlights.length, 4);
  assert.deepEqual(research.highlights[0].tickers, ["EQTY", "KCB"]);
  assert.deepEqual(research.highlights[0].sectors, ["Banking"]);
  assert.equal(research.highlights[0].dateBasis, "publisher date");
  assert.ok(research.highlights.some(link => link.kind === "issuer" && link.sourceStatus === "retained" && link.dateBasis === "first indexed"));
  assert.deepEqual(research.sectors[0], { sector: "Banking", count: 3, issuer: 1, official: 0, reporting: 2 });
  assert.equal(research.topics[0].topic, "corporate action");
  assert.equal(research.indexedSourceCount, 1);
  assert.equal(research.retainedSourceCount, 2);
  assert.equal(research.unavailableSourceCount, 1);
  assert.equal(prices.status, "provider-unconfigured");
  assert.equal(prices.medianMovePct, null);
  assert.equal(prices.ageDays, null);
});

test("observatory breadth includes only public, same-window, unambiguous saved KES observations", () => {
  const asOf = "2026-11-25T13:00:00Z", previousAsOf = "2026-11-23T13:00:00Z";
  const row = (ticker, changePct, extra) => ({ ticker, changePct, asOf, previousAsOf, source: "Dated quotes", price: 10, ...extra });
  const market = { status: "retained", currency: "KES", report: { quoteDate: "2026-11-25", previousDate: "2026-11-23", rows: [
    row("KCB", 4), row("EQTY", -6), row("SCOM", 2), row("KAPC", 0), row("HFCK", 3), row("HFCB", -2),
    row("SASN", 1, { asOf: "2026-11-25T21:01:00Z" }), row("WTK", 1, { previousAsOf: "2026-11-24" }),
    row("NBV", 1, { source: "Personal ledger" }), row("SKL", 1, { source: "" }), row("KPC", 1, { price: 0 }),
    row("ZZZ", 999), row("FMLY", NaN)
  ] } };
  const { prices } = marketLab({ ...edition, market });
  assert.equal(prices.rosterCount, Object.keys(roster.companies).length);
  assert.equal(prices.ageDays, 2);
  assert.equal(prices.status, "available");
  assert.equal(prices.providerStatus, "retained");
  assert.deepEqual([prices.advancing, prices.unchanged, prices.declining, prices.comparableCount, prices.medianMovePct], [2, 1, 1, 4, 1]);
  assert.deepEqual(prices.sources, ["Dated quotes"]);
  assert.deepEqual(prices.sectors.find(row => row.sector === "Banking"), {
    sector: "Banking", count: 2, advancing: 1, unchanged: 0, declining: 1, medianMovePct: -1
  });
  assert.deepEqual(prices.movers.map(row => row.ticker), ["EQTY", "KCB", "SCOM", "KAPC"]);
  for (const bad of [{ currency: "USD" }, { report: { ...market.report, status: "sample" } },
    { report: { ...market.report, previousDate: market.report.quoteDate } }]) {
    assert.equal(marketLab({ ...edition, market: { ...market, ...bad } }).prices.comparableCount, 0);
  }
});

test("all roster equities have one sector and the canonical tea tickers resolve from headlines", () => {
  assert.deepEqual(sectorMap.flatMap(item => item.tickers).sort(), Object.keys(roster.companies).sort());
  assert.equal(sectorName("QMRT"), "Commercial & Services");
  assert.equal(sectorName("FMLY"), "Banking");
  assert.deepEqual(identifyIssuers("Kapchorua Tea and Williamson Tea publish results"), ["KAPC", "WTK"]);
});

test("public Lab endpoint reads both older editions and precomputed editions and handles cold storage", async () => {
  async function get(saved) {
    const DB = { prepare: () => ({ bind: () => ({ first: async () => saved && { value: JSON.stringify(saved) } }) }) };
    return worker.fetch(new Request("https://central.example/v1/lab"), { DB });
  }
  const old = await get(edition);
  assert.equal(old.status, 200);
  assert.match(old.headers.get("cache-control"), /public/);
  assert.deepEqual(await old.json(), marketLab(edition));
  const next = await get({ ...edition, lab: marketLab(edition) });
  assert.deepEqual(await next.json(), marketLab(edition));
  assert.equal((await get(null)).status, 503);
});

test("phone edition keeps dossier data and leaves separate research views on their own routes", async () => {
  const saved = { ...edition, lab: marketLab(edition), analysis: { narrative: "separate research view" } };
  const DB = { prepare: () => ({ bind: () => ({ first: async () => ({ value: JSON.stringify(saved) }) }) }) };
  const request = view => worker.fetch(new Request("https://central.example/v1/edition" + view), { DB }).then(r => r.json());
  const full = await request("");
  const phone = await request("?view=iphone");
  assert.deepEqual(phone.companies, full.companies);
  assert.deepEqual(phone.logoDirectory.logos, full.logoDirectory.logos.map(({ ticker, url }) => ({ ticker, url })));
  assert.deepEqual(phone.logoDirectory.aliases, full.logoDirectory.aliases);
  assert.equal("news" in phone || "lab" in phone || "analysis" in phone, false);
  assert.deepEqual(full.analysis, saved.analysis);
});

test("Lab follow-ups only link to evidence visible in the same edition", () => {
  const link = marketLab(edition).research.highlights[0].url;
  const item = {id: "event", ticker: "KCB", headline: "Issuer update", nextCheck: "Read the filing.", evidence: [{url:link}]};
  const desk = {followUps: [item, {...item,status:"awaiting update"}, {...item,evidence:[{url:"https://example.org/old"}]}]};
  const result = marketLab({...edition,desk});
  assert.deepEqual(result.followUps,[{id:item.id,ticker:"KCB",title:item.headline,nextCheck:item.nextCheck,urls:[link]}]);
});
