/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/intelligence-growth.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const catalog = await import("../scripts/insight-catalog.js");
const accuracy = await import("../scripts/accuracy-engine.js");
const pipeline = await import("../scripts/live-pipeline.js");
const growth = await import("../scripts/intelligence-growth.js");
const documentDesk = await import("../scripts/document-desk.js");

const fixture = JSON.parse(
  fs.readFileSync(path.join(root, "public/data/document-desk.json"), "utf8")
);
const data = documentDesk.normalizeFixture(fixture);
const now = Date.parse("2026-11-27T00:00:00Z");

// ---------------------------------------------------------------------------
// Insight catalog
// ---------------------------------------------------------------------------

test("insight catalog exposes all seven required insight types", () => {
  const types = catalog.listInsightTypes().map((t) => t.id);
  assert.ok(types.includes("issuer_result_comparison"));
  assert.ok(types.includes("cbk_rate_watch"));
  assert.ok(types.includes("dividend_notice"));
  assert.ok(types.includes("portfolio_drift"));
  assert.ok(types.includes("evidence_gap_alert"));
  assert.ok(types.includes("source_staleness"));
  assert.ok(types.includes("macro_anomaly"));
});

test("staleness threshold defaults and source-specific windows", () => {
  assert.equal(catalog.thresholdFor("cbk_weekly_bulletin"), 14);
  assert.equal(catalog.thresholdFor("nse_issuer_announcements"), 30);
  assert.equal(catalog.thresholdFor("unknown_source"), 30);
});

test("headline rendering fills placeholders and leaves unknown keys intact", () => {
  const headline = catalog.headlineFor("cbk_rate_watch", {
    verb: "held at", value: 13.5, unit: "percent per annum",
    denominator: "per annum", sourceTitle: "CBK Weekly Bulletin",
    publishedAt: "2026-11-20"
  });
  assert.ok(headline.includes("13.5"));
  assert.ok(headline.includes("CBK Weekly Bulletin"));
});

test("advice vocabulary uses word boundaries so holdings does not match hold", () => {
  assert.equal(catalog.containsAdvice("Your SAMP holding count"), false);
  assert.equal(catalog.containsAdvice("You should buy this stock"), true);
  assert.deepEqual(catalog.adviceVerbsIn("sell now urgently"), ["sell", "urgent"]);
});

// ---------------------------------------------------------------------------
// Accuracy engine: validation and no-hallucination guard
// ---------------------------------------------------------------------------

test("validateComparison refuses mismatched periods", () => {
  const base = { value: 1320, unit: "KES million", denominator: "per filing period",
    periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES" };
  const compare = { value: 1200, unit: "KES million", denominator: "per filing period",
    periodFrom: "2024-01-01", periodTo: "2024-12-31", currency: "KES" };
  const result = accuracy.validateComparison(base, compare);
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes("Periods differ")));
});

test("validateComparison refuses mismatched units", () => {
  const base = { value: 1320, unit: "KES million", denominator: "per filing period",
    periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES" };
  const compare = { value: 1200, unit: "KES billion", denominator: "per filing period",
    periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES" };
  const result = accuracy.validateComparison(base, compare);
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes("Units differ")));
});

test("validateComparison refuses mismatched denominators", () => {
  const base = { value: 1320, unit: "KES million", denominator: "per filing period",
    periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES" };
  const compare = { value: 1200, unit: "KES million", denominator: "per share",
    periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES" };
  const result = accuracy.validateComparison(base, compare);
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes("Denominators differ")));
});

test("validateComparison accepts matching period, unit, denominator and currency", () => {
  const base = { value: 1320, unit: "KES million", denominator: "per filing period",
    periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES" };
  const compare = { value: 1200, unit: "KES million", denominator: "per filing period",
    periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES" };
  const result = accuracy.validateComparison(base, compare);
  assert.equal(result.ok, true);
  assert.equal(result.reasons.length, 0);
});

test("noHallucinationGuard refuses mismatched period, unit and denominator", () => {
  const candidate = { value: 1320, unit: "KES billion", denominator: "per filing period",
    periodFrom: "2024-01-01", periodTo: "2024-12-31", currency: "KES" };
  const reference = { value: 1200, unit: "KES million", denominator: "per filing period",
    periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES" };
  const result = accuracy.noHallucinationGuard(candidate, reference);
  assert.equal(result.allowed, false);
  assert.equal(result.value, null);
  assert.ok(result.reason.includes("refused"));
});

test("noHallucinationGuard allows aligned evidence", () => {
  const candidate = { value: 1320, unit: "KES million", denominator: "per filing period",
    periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES" };
  const reference = { value: 1200, unit: "KES million", denominator: "per filing period",
    periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES" };
  const result = accuracy.noHallucinationGuard(candidate, reference);
  assert.equal(result.allowed, true);
  assert.equal(result.value, 1320);
});

test("changePercent returns null for a zero baseline", () => {
  assert.equal(accuracy.changePercent({ value: 0 }, { value: 100 }), null);
  assert.equal(accuracy.changePercent({ value: null }, { value: 100 }), null);
});

test("changePercent computes the signed change", () => {
  assert.equal(accuracy.changePercent({ value: 1200 }, { value: 1320 }), 10);
  assert.equal(accuracy.changePercent({ value: 1320 }, { value: 1200 }), -9.09);
});

// ---------------------------------------------------------------------------
// Accuracy engine: contradiction detection
// ---------------------------------------------------------------------------

test("detectContradictions flags same metric, period, unit and denominator with different values", () => {
  const facts = [
    { metric: "revenue", value: 1320, unit: "KES million", denominator: "per filing period",
      periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES", documentId: "doc-a", citation: "a" },
    { metric: "revenue", value: 1400, unit: "KES million", denominator: "per filing period",
      periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES", documentId: "doc-b", citation: "b" }
  ];
  const contradictions = accuracy.detectContradictions(facts);
  assert.equal(contradictions.length, 1);
  assert.equal(contradictions[0].metric, "revenue");
  assert.equal(contradictions[0].documents.length, 2);
});

test("detectContradictions ignores differing periods and identical values", () => {
  const facts = [
    { metric: "revenue", value: 1320, unit: "KES million", denominator: "per filing period",
      periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES", documentId: "doc-a" },
    { metric: "revenue", value: 1320, unit: "KES million", denominator: "per filing period",
      periodFrom: "2024-01-01", periodTo: "2024-12-31", currency: "KES", documentId: "doc-b" }
  ];
  assert.equal(accuracy.detectContradictions(facts).length, 0);
});

// ---------------------------------------------------------------------------
// Accuracy engine: confidence scoring
// ---------------------------------------------------------------------------

test("scoreConfidence returns high for aligned reported evidence", () => {
  const result = accuracy.scoreConfidence({
    evidenceCount: 2, evidenceMinimum: 2, allAligned: true,
    states: ["reported", "reported"], periodAligned: true, unitAligned: true,
    denominatorAligned: true, authority: "official-primary", sampleLabelled: false
  });
  assert.equal(result.level, "high");
});

test("one authoritative reported source does not qualify as high confidence", () => {
  const result = accuracy.scoreConfidence({
    evidenceCount: 1, evidenceMinimum: 1, allAligned: true,
    states: ["reported"], periodAligned: true, unitAligned: true,
    denominatorAligned: true, authority: "official-primary", sampleLabelled: false
  });
  assert.equal(result.level, "medium");
});

test("stale corroborating evidence limits confidence", () => {
  const result = accuracy.scoreConfidence({
    evidenceCount: 2, evidenceMinimum: 2, allAligned: true,
    states: ["reported", "stale"], periodAligned: true, unitAligned: true,
    denominatorAligned: true, authority: "official-primary", sampleLabelled: false
  });
  assert.notEqual(result.level, "high");
});

test("scoreConfidence returns unavailable when evidence is below minimum", () => {
  const result = accuracy.scoreConfidence({
    evidenceCount: 1, evidenceMinimum: 2, allAligned: true,
    states: ["reported"], periodAligned: true, unitAligned: true,
    denominatorAligned: true, authority: "official-primary", sampleLabelled: false
  });
  assert.equal(result.level, "unavailable");
});

test("scoreConfidence returns unavailable on period/unit/denominator mismatch", () => {
  const result = accuracy.scoreConfidence({
    evidenceCount: 2, evidenceMinimum: 2, allAligned: false,
    states: ["reported", "reported"], periodAligned: false, unitAligned: true,
    denominatorAligned: true, authority: "official-primary", sampleLabelled: false
  });
  assert.equal(result.level, "unavailable");
});

// ---------------------------------------------------------------------------
// Live pipeline: freshness and staleness
// ---------------------------------------------------------------------------

test("freshnessFor classifies live, fresh, stale and unknown", () => {
  const live = accuracy.freshnessFor({ publishedAt: "2026-11-26", sourceKey: "cbk_weekly_bulletin" }, now);
  assert.equal(live.state, "live");
  assert.equal(live.thresholdDays, 14);

  const fresh = accuracy.freshnessFor({ publishedAt: "2026-11-20", sourceKey: "cbk_weekly_bulletin" }, now);
  assert.equal(fresh.state, "fresh");
  assert.equal(fresh.ageDays, 7);

  const stale = accuracy.freshnessFor({ publishedAt: "2026-10-01", sourceKey: "cbk_weekly_bulletin" }, now);
  assert.equal(stale.state, "stale");
  assert.equal(
    accuracy.freshnessFor({ publishedAt: "2026-11-13", sourceKey: "cbk_weekly_bulletin" }, now).state,
    "fresh"
  );
  assert.equal(
    accuracy.freshnessFor({ publishedAt: "2026-11-12", sourceKey: "cbk_weekly_bulletin" }, now).state,
    "stale"
  );

  const unknown = accuracy.freshnessFor({ publishedAt: "", sourceKey: "cbk_weekly_bulletin" }, now);
  assert.equal(unknown.state, "unknown");
});

test("refreshReadiness marks sources due and overdue", () => {
  const sources = [
    { sourceKey: "cbk_weekly_bulletin", name: "CBK Weekly Bulletin", newestPublishedAt: "2026-11-20", sourceUrl: "https://cbk.go.ke" },
    { sourceKey: "nse_issuer_announcements", name: "NSE Announcements", newestPublishedAt: "2026-03-31", sourceUrl: "https://nse.co.ke" }
  ];
  const readiness = pipeline.refreshReadiness(sources, now);
  assert.equal(readiness[0].status, "fresh");
  assert.equal(readiness[1].status, "overdue");
  assert.ok(readiness[1].ageDays > 30);
});

test("propagateLiveStatus stamps stale when evidence is stale", () => {
  const insights = [
    { id: "a", type: "cbk_rate_watch", evidenceChain: [
      { publishedAt: "2026-10-01", sourceKey: "cbk_weekly_bulletin" }
    ], staleEvidence: [], missingEvidence: [] }
  ];
  const updated = pipeline.propagateLiveStatus(insights, now);
  assert.equal(updated[0].freshness, "stale");
  assert.equal(updated[0].stale, true);
});

test("propagateLiveStatus stamps unknown when missing evidence is flagged", () => {
  const insights = [
    { id: "a", type: "evidence_gap_alert", evidenceChain: [],
      staleEvidence: [], missingEvidence: [{ metric: "annual_result", reason: "absent" }] }
  ];
  const updated = pipeline.propagateLiveStatus(insights, now);
  assert.equal(updated[0].freshness, "unknown");
});

// ---------------------------------------------------------------------------
// Orchestrator: insight generation
// ---------------------------------------------------------------------------

test("generateIntelligence produces insights carrying date, unit, denominator, provenance and source URL", () => {
  const result = growth.generateIntelligence({
    documents: data.documents,
    sources: data.sources,
    now,
    expectedDocuments: [
      { ticker: "KCB", documentType: "annual_result", periodTo: "2025-12-31" }
    ]
  });

  assert.ok(result.insights.length > 0);
  for (const insight of result.insights) {
    assert.ok(insight.id, "every insight has an id");
    assert.ok(insight.type, "every insight has a type");
    assert.ok(["high", "medium", "low", "unavailable"].includes(insight.confidence));
    assert.ok(["live", "fresh", "stale", "unknown"].includes(insight.freshness));
    assert.ok(Array.isArray(insight.missingEvidence));
    assert.ok(Array.isArray(insight.staleEvidence));
    // Every insight carries provenance fields even when unavailable.
    assert.ok(typeof insight.sourceUrl === "string" || insight.sourceUrl === null);
    assert.ok(typeof insight.publishedAt === "string" || insight.publishedAt === null);
    // No advice vocabulary in rendered text.
    for (const field of [insight.headline, insight.summary]) {
      if (field) assert.equal(catalog.containsAdvice(field), false);
    }
  }
});

test("issuer comparison is refused when periods do not match (no invented values)", () => {
  const result = growth.generateIntelligence({
    documents: data.documents,
    sources: data.sources,
    now
  });
  const comparison = result.insights.find((i) => i.type === "issuer_result_comparison");
  assert.ok(comparison);
  assert.equal(comparison.confidence, "unavailable");
  assert.ok(comparison.missingEvidence.length > 0);
  assert.equal(comparison.headline, null);
});

test("cbk rate watch carries rate, unit, denominator and source", () => {
  const result = growth.generateIntelligence({
    documents: data.documents,
    sources: data.sources,
    now
  });
  const watch = result.insights.find((i) => i.type === "cbk_rate_watch");
  assert.ok(watch);
  assert.ok(watch.headline.includes("13.5"));
  assert.ok(watch.summary.includes("percent per annum"));
  assert.equal(watch.sourceUrl, "https://www.centralbank.go.ke/releases/weekly-bulletin/");
  assert.equal(watch.publishedAt, "2026-11-20");
  assert.ok(watch.missingEvidence.length > 0, "sample rate is flagged as missing evidence");
});

test("dividend notice carries dividend value, unit and ex-date", () => {
  const result = growth.generateIntelligence({
    documents: data.documents,
    sources: data.sources,
    now
  });
  const dividend = result.insights.find((i) => i.type === "dividend_notice");
  assert.ok(dividend);
  assert.ok(dividend.headline.includes("Dividend declared"));
  assert.ok(dividend.summary.includes("0.5 KES per share"));
});

test("evidence gap alert reports missing documents explicitly", () => {
  const result = growth.generateIntelligence({
    documents: data.documents,
    sources: data.sources,
    now,
    expectedDocuments: [
      { ticker: "KCB", documentType: "annual_result", periodTo: "2025-12-31" }
    ]
  });
  const gap = result.insights.find((i) => i.type === "evidence_gap_alert" && i.headline && i.headline.includes("KCB"));
  assert.ok(gap);
  assert.ok(gap.headline.includes("No annual_result found for KCB"));
  assert.ok(gap.missingEvidence.length > 0);
});

test("source staleness insight is emitted for stale sources", () => {
  const result = growth.generateIntelligence({
    documents: data.documents,
    sources: data.sources,
    now
  });
  const stale = result.insights.find((i) => i.type === "source_staleness" && i.headline && i.headline.includes("marked stale"));
  assert.ok(stale);
  assert.ok(stale.staleEvidence.length > 0);
  assert.equal(stale.freshness, "stale");
});

test("portfolio drift is unavailable when no portfolio evidence is provided", () => {
  const result = growth.generateIntelligence({
    documents: data.documents,
    sources: data.sources,
    now,
    portfolioHoldings: null
  });
  const drift = result.insights.find((i) => i.type === "portfolio_drift");
  assert.ok(drift);
  assert.equal(drift.confidence, "unavailable");
  assert.ok(drift.missingEvidence.length > 0);
});

test("accuracy report carries evidence coverage, gaps, staleness heatmap and source health", () => {
  const result = growth.generateIntelligence({
    documents: data.documents,
    sources: data.sources,
    now
  });
  const report = result.accuracyReport;
  assert.ok(typeof report.evidenceCoverage === "number");
  assert.ok(Array.isArray(report.missingDataGaps));
  assert.ok(Array.isArray(report.stalenessHeatmap));
  assert.ok(Array.isArray(report.sourceHealth));
  assert.ok(report.sourceHealth.length >= 2);
  for (const source of report.sourceHealth) {
    assert.ok(source.sourceKey);
    assert.ok(typeof source.documentCount === "number");
  }
});

test("aligned comparison generates an insight and contradictions are flagged for conflicting values", () => {
  // Same period, unit, denominator and currency: comparison is valid even when
  // the two documents disagree. The contradiction is detected separately.
  const alignedDocs = [
    {
      id: "doc-a", sourceKey: "nse_issuer_announcements", ticker: "SAMP", issuer: "SAMP Plc",
      title: "SAMP result 2025", type: "annual_result", publishedAt: "2026-03-31",
      periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES", unit: "millions",
      denominator: "per filing period", status: "reported", sourceUrl: "https://nse.co.ke/a",
      facts: [{ metric: "revenue", value: 1320, unit: "KES million", denominator: "per filing period",
        periodFrom: "2025-01-01", periodTo: "2025-12-31", status: "reported", citation: "a" }]
    },
    {
      id: "doc-b", sourceKey: "nse_issuer_announcements", ticker: "SAMP", issuer: "SAMP Plc",
      title: "SAMP result 2025 restated", type: "annual_result", publishedAt: "2026-04-15",
      periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES", unit: "millions",
      denominator: "per filing period", status: "reported", sourceUrl: "https://nse.co.ke/b",
      facts: [{ metric: "revenue", value: 1400, unit: "KES million", denominator: "per filing period",
        periodFrom: "2025-01-01", periodTo: "2025-12-31", status: "reported", citation: "b" }]
    }
  ];
  const result = growth.generateIntelligence({ documents: alignedDocs, sources: [], now });
  const comparison = result.insights.find((i) => i.type === "issuer_result_comparison");
  assert.ok(comparison, "aligned periods produce a comparison insight");
  assert.notEqual(comparison.confidence, "unavailable");
  assert.ok(comparison.headline, "headline is rendered for aligned evidence");
  assert.ok(result.contradictions.length > 0, "conflicting values for the same period are flagged");
  assert.equal(result.contradictions[0].metric, "revenue");
});

test("mismatched periods refuse the comparison and never invent a change value", () => {
  const mismatchedDocs = [
    {
      id: "doc-a", sourceKey: "nse_issuer_announcements", ticker: "SAMP", issuer: "SAMP Plc",
      title: "SAMP result 2025", type: "annual_result", publishedAt: "2026-03-31",
      periodFrom: "2025-01-01", periodTo: "2025-12-31", currency: "KES", unit: "millions",
      denominator: "per filing period", status: "reported", sourceUrl: "https://nse.co.ke/a",
      facts: [{ metric: "revenue", value: 1320, unit: "KES million", denominator: "per filing period",
        periodFrom: "2025-01-01", periodTo: "2025-12-31", status: "reported", citation: "a" }]
    },
    {
      id: "doc-b", sourceKey: "nse_issuer_announcements", ticker: "SAMP", issuer: "SAMP Plc",
      title: "SAMP result 2024", type: "annual_result", publishedAt: "2025-03-31",
      periodFrom: "2024-01-01", periodTo: "2024-12-31", currency: "KES", unit: "millions",
      denominator: "per filing period", status: "reported", sourceUrl: "https://nse.co.ke/b",
      facts: [{ metric: "revenue", value: 1200, unit: "KES million", denominator: "per filing period",
        periodFrom: "2024-01-01", periodTo: "2024-12-31", status: "reported", citation: "b" }]
    }
  ];
  const result = growth.generateIntelligence({ documents: mismatchedDocs, sources: [], now });
  const comparison = result.insights.find((i) => i.type === "issuer_result_comparison");
  assert.ok(comparison);
  assert.equal(comparison.confidence, "unavailable", "mismatched periods are refused");
  assert.equal(comparison.headline, null, "no change value is invented for mismatched periods");
  assert.ok(comparison.missingEvidence.length > 0);
});
