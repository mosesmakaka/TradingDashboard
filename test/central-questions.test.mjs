/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/central-questions.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import test from "node:test";
import { answerQuestion } from "../central-intelligence/questions.mjs";

const indexedAt = "2026-11-26T10:00:00Z";
const edition = {
  checkedAt: indexedAt,
  companies: [
    { ticker: "KCB", issuer: "KCB Group", status: "indexed",
      documents: Array.from({ length: 7 }, (_, i) => ({
        title: "KCB Group financial results " + (2019 + i), referenceYear: 2019 + i,
        url: "https://issuer.example/kcb/" + (2019 + i), firstIndexedAt: indexedAt
      })) },
    { ticker: "SCOM", issuer: "Safaricom", status: "indexed", documents: [{
      title: "Safaricom FY 2019 results", referenceYear: 2019, url: "https://issuer.example/scom/2019", firstIndexedAt: indexedAt
    }] }
  ],
  marketNotes: [],
  market: { report: { quoteDate: "2026-11-20", rows: [
    { ticker: "KCB", price: 42.5, asOf: "2026-11-20", source: "Exchange test source" }
  ] } },
  news: { feeds: [], articles: [{
    title: "Banks release interim updates", publisher: "Example Desk", tickers: ["KCB"],
    url: "https://publisher.example/update", publishedAt: indexedAt,
    excerpt: "The update included a discussion of loan loss provisions."
  }] }
};

test("investigation compares two companies and retrieves older filings from outside the visible feed", () => {
  const result = answerQuestion(edition, "Compare KCB and SCOM earnings in 2019");
  assert.equal(result.status, "sourced");
  assert.deepEqual(result.citations.map(item => item.url), [
    "https://issuer.example/kcb/2019", "https://issuer.example/scom/2019"
  ]);
  assert.ok(result.citations.every(item => item.dateBasis === "first indexed"));
  assert.equal(answerQuestion(edition, "KCB results for 2026").status, "insufficient-evidence");
});

test("investigation uses publisher excerpts and preserves the private account boundary", () => {
  const result = answerQuestion(edition, "What coverage mentions loan loss provisions?");
  assert.equal(result.citations[0].evidenceType, "reporting");
  assert.match(result.citations[0].excerpt, /loan loss provisions/);
  assert.deepEqual(answerQuestion(edition, "How much are my realized gains?").citations, []);
});

test("quote questions use the dated saved observation and never substitute it for another session", () => {
  assert.match(answerQuestion(edition, "KCB closing price on 2026-11-20").text, /KES 42.5/);
  assert.equal(answerQuestion(edition, "KCB closing price on 2026-11-19").status, "insufficient-evidence");
  assert.equal(answerQuestion(edition, "KCB price target").status, "insufficient-evidence");
});

test("dated investigations label archive timing independently of publication dates", () => {
  const result = answerQuestion(edition, "KCB results on 2026-11-18", null, [{
    asOf: "2026-11-18T13:00:00Z", catalysts: [{
      ticker: "KCB", headline: "KCB Group quarterly results", sourceURL: "https://example.org/report"
    }]
  }]);
  assert.equal(result.citations[0].dateBasis, "archived edition");
  assert.equal(result.citations[0].evidenceType, "archive");
});

test("sector queries, synonyms and Atom feeds expand public intelligence", async () => {
  const { parseFeed, publishers, classify } = await import("../central-intelligence/sources.mjs");
  assert.equal(classify("CMA issues trading suspension notice"), "regulatory");
  assert.equal(classify("CBK treasury bills auction yields rise"), "macro");
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry>
    <title>StanChart Kenya announces interim DPS payout</title>
    <link href="https://nation.africa/business/scbk-dps" />
    <updated>2026-11-26T08:00:00Z</updated>
    <summary>Standard Chartered Kenya declared an interim dividend.</summary>
  </entry></feed>`;
  const nation = publishers.find(item => item.name === "Nation Africa");
  const [parsed] = parseFeed(atom, nation);
  assert.equal(parsed.url, "https://nation.africa/business/scbk-dps");
  assert.deepEqual(parsed.tickers, ["SCBK"]);
  assert.equal(parsed.category, "corporate action");
  const sectorEdition = {
    ...edition,
    companies: [
      ...edition.companies,
      { ticker: "SCBK", issuer: "Standard Chartered Kenya", status: "indexed", documents: [{
        title: "SCBK FY 2025 dividend notice", referenceYear: 2025,
        url: "https://issuer.example/scbk/2025", firstIndexedAt: indexedAt
      }] }
    ]
  };
  const banking = answerQuestion(sectorEdition, "What is the latest on banks DPS?");
  assert.equal(banking.status, "sourced");
  assert.ok(banking.citations.some(item => item.url === "https://issuer.example/scbk/2025"));

  const thesis = answerQuestion(sectorEdition, "What is happening with KCB?");
  assert.equal(thesis.status, "sourced");
  assert.match(thesis.text, /KCB Group \(KCB\) has \d+ primary records? and \d+ news reports?/);
  assert.ok(thesis.citations.some(item => item.evidenceType === "issuer filing"));
  assert.ok(thesis.citations.some(item => item.evidenceType === "reporting"));
});
