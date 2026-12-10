/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/issuer-intelligence.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import test from "node:test";
import { curateLinks, studyMarket, readIntelligence, reconcileDisclosures, summarizeCoverage } from "../scripts/issuer-intelligence.mjs";

test("issuer curation keeps dated labels, rejects unrelated domains and deduplicates document URLs", () => {
  const page = "https://www.example.com/investors";
  const result = curateLinks([
    { href: "/annual.pdf#summary", label: "  Integrated  Annual Report 2025 " },
    { href: "/annual.pdf", label: "Integrated Annual Report 2025" },
    { href: "/earlier.pdf", label: "Financial Results 2024" },
    { href: "https://other.example/annual.pdf", label: "Annual Report 2026" },
    { href: "http://www.example.com/latest", label: "Annual Report 2026" },
    { href: "/jobs", label: "Work at our company" }
  ], page);
  assert.deepEqual(result.map(entry => [entry.url, entry.category, entry.referenceYear]), [
    ["https://www.example.com/annual.pdf", "Annual report", 2025],
    ["https://www.example.com/earlier.pdf", "Results or investor material", 2024]
  ]);
});

test("market breadth uses the paired population and omits unpaired and source-switched symbols", async () => {
  const prior = "2026-11-23";
  const latest = "2026-11-24";
  const quote = (price, asOf) => ({ price, asOf });
  const study = studyMarket([
    { date: prior, source: "Provider", quotes: { UP: quote(100, prior), FLAT: quote(40, prior), DOWN: quote(20, prior), SWITCH: quote(20, prior) } },
    { date: latest, source: "Provider", quotes: { UP: quote(110, latest), FLAT: quote(40, latest), DOWN: quote(10, latest), NEW: quote(20, latest) } },
    { date: latest, source: "Different provider", quotes: { SWITCH: quote(40, latest) } }
  ]);
  assert.equal(study.quoteDate, latest);
  assert.deepEqual([study.comparableSymbols, study.rising, study.falling, study.unchanged, study.unusual], [3, 1, 1, 1, 0]);
  assert.equal(await readIntelligence({ prepare: () => ({ bind: () => ({ first: async () => null }) }) }), null);
});

test("issuer activity distinguishes a first scan, a new link and a revised title", () => {
  const previous = "2026-11-24T15:00:00.000Z";
  const today = "2026-11-25T15:00:00.000Z";
  const earlier = { url: "https://issuer.example/annual", title: "Annual Report", category: "Annual report" };
  const revised = { ...earlier, title: "Annual Report (amended)" };
  const added = { ...earlier, url: "https://issuer.example/half-year" };
  const baseline = reconcileDisclosures([earlier], null, "ISS", previous);
  assert.deepEqual(baseline.activity, []);
  const next = reconcileDisclosures([revised, added], { lastSuccessAt: previous, ...baseline }, "ISS", today);
  assert.deepEqual(next.activity.map(item => item.change), ["retitled", "added"]);
  assert.equal(next.documents[0].firstIndexedAt, previous);
  assert.equal(next.documents[1].firstIndexedAt, today);
  assert.deepEqual(summarizeCoverage([{ status: "indexed" }, { status: "stale" }, { status: "unavailable" }]),
    { monitored: 3, indexed: 1, retained: 1, unavailable: 1 });
});

test("market study excludes sample and local marks and reports anomaly coverage separately", () => {
  const archive = [
    ...Array.from({ length: 12 }, (_, i) => {
      const date = "2026-11-" + String(i + 1).padStart(2, "0");
      return { date, source: "Direct quotes", quotes: {
        WIDE: { price: 30 + i + (i % 2), asOf: date },
        FLAT: { price: 10, asOf: date }
      } };
    }),
    { date: "2026-11-20", source: "Synthetic demonstration quotes", quotes: { TEST: { price: 3 } } },
    { date: "2026-11-21", source: "Personal ledger", quotes: { TEST: { price: 4 } } }
  ];
  const result = studyMarket(archive);
  assert.equal(result.quoteDate, "2026-11-12");
  assert.equal(result.comparableSymbols, 2);
  assert.equal(result.scoredSymbols, 1);
  assert.deepEqual(result.quoteSources, ["Direct quotes"]);
});
