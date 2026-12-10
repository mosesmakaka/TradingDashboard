/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/central-events.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import test from "node:test";
import worker from "../central-intelligence/worker.mjs";
import { researchEvents } from "../central-intelligence/events.mjs";
import { identifyIssuers } from "../central-intelligence/sources.mjs";

const checkedAt = "2026-11-25T12:00:00Z";

function article(title, source, slug, date = "2026-11-24T09:00:00Z") {
  return {
    title, publisher: source, url: "https://publisher.example/" + slug,
    publishedAt: date, tickers: [], category: "corporate action"
  };
}

const edition = {
  checkedAt,
  companies: [{ ticker: "KCB", status: "indexed" }],
  news: { articles: [], feeds: [
    { publisher: "Desk A", status: "indexed", articles: [
      article("KCB Group interim dividend of 2.50 per share", "Desk A", "recent"),
      article("KCB Group interim dividend of 3.50 per share", "Desk A", "different-figure"),
      article("KCB Group interim dividend of 2.50 per share", "Desk A", "prior", "2026-11-19T09:00:00Z"),
      article("KCB Group interim dividend of 2.50 per share", "Desk A", "old", "2026-11-02T09:00:00Z"),
      article("KCB Group interim dividend of 2.50 per share", "Desk A", "future", "2026-11-26T09:00:00Z")
    ] },
    { publisher: "Desk B", status: "retained", articles: [
      article("KCB announces interim dividend of 2.50 per share", "Desk B", "second-desk"),
      article("KCB announces interim dividend of 2.50 per share", "Desk B", "second-desk")
    ] }
  ] },
  signals: [{ title: "KCB Group interim dividend of 2.50 per share", type: "corporate action",
    attribution: "KCB", url: "https://issuer.example/notice", tickers: ["KCB"],
    observedAt: "2026-11-25T08:00:00Z", evidence: "issuer index" }]
};

test("ticker recognition covers new, renamed and alternate symbols without treating ordinary words as symbols", () => {
  assert.deepEqual(identifyIssuers("Quickmart opens store as Kenya Orchards rebrands"), ["AMAC", "QMRT"]);
  assert.deepEqual(identifyIssuers("Q3 results for NSE:HFCB and $SCOM"), ["HFCK", "SCOM"]);
  assert.deepEqual(identifyIssuers("new port operator to scan book listings"), []);
  assert.deepEqual(identifyIssuers("Car and General collaborates with I&M Bank"), ["CGEN", "IMH"]);
});

test("event groups preserve provenance, merge repeat coverage and separate incompatible amounts and dates", () => {
  const result = researchEvents(edition, new URLSearchParams("ticker=KCB&limit=2"));
  assert.equal(result.matches, 3);
  assert.equal(result.events.length, 2);
  const first = result.events[0];
  assert.equal(first.sourceCount, 3);
  assert.equal(first.issuerEvidence, true);
  assert.equal(first.evidence.length, 3);
  assert.equal(first.evidence[0].dateBasis, "first indexed");
  assert.equal(first.evidence.find(item => item.source === "Desk B").sourceStatus, "retained");
  assert.match(result.events[1].headline, /3\.50/);
});

test("event endpoint returns bounded, cached results and rejects invalid filters", async () => {
  const env = { DB: { prepare: () => ({ bind: () => ({
    first: async () => ({ value: JSON.stringify(edition) })
  }) }) } };
  const url = "https://central.example/v1/events";
  const result = await worker.fetch(new Request(url + "?ticker=KCB&type=corporate%20action&limit=1"), env);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).events.length, 1);
  assert.equal((await worker.fetch(new Request(url + "?limit=31"), env)).status, 400);
  assert.equal((await worker.fetch(new Request(url + "?ticker=UNKNOWN"), env)).status, 400);
});
